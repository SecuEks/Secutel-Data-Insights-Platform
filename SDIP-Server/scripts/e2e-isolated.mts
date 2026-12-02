import 'dotenv/config'
import { randomBytes, randomUUID } from 'node:crypto'
import { spawn, type ChildProcess } from 'node:child_process'
import { createServer } from 'node:net'
import { readFile, readdir, unlink } from 'node:fs/promises'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { Pool } from 'pg'
import { chromium } from 'playwright'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..')
const FRONTEND_DIR = path.join(ROOT, 'SDIP2.0')
const FRONTEND_URL = 'http://127.0.0.1:5174'
const API_URL = 'http://127.0.0.1:4001'
const ADMIN_EMAIL = 'xolile@secutel.co.za'
const ADMIN_ID = 'sdip-local-super-admin'
const FAMILY_ID = 'CUSTOM_E2E_FAMILY'
const FAMILY_NAME = 'E2E Family Report'
const UI_FAMILY_NAME = 'E2E UI Family Created'

type JsonObject = Record<string, any>
type ApiResult = {
  status: number
  body: any
  headers: Headers
}
type Route = { method: string; path: string }

let passed = 0
let failed = 0
let adminToken: string | null = null
let adminPool: Pool | undefined
let closeDatabase: (() => Promise<void>) | undefined
let app: Awaited<ReturnType<(typeof import('../src/app.js'))['buildApp']>> | undefined
let frontendProcess: ChildProcess | undefined
let frontendStartedBySuite = false
let testDatabaseName: string | undefined
let testDatabaseCreated = false
const uploadedPaths = new Set<string>()
const uploadedFileIds = new Set<string>()
let uploadedFileId: string | undefined
let uploadedDatasetId: string | undefined
let uploadedDatasetName: string | undefined

function check(name: string, condition: boolean, details = ''): void {
  if (condition) {
    passed++
    console.log(`  PASS ${name}`)
    return
  }
  failed++
  console.error(`  FAIL ${name}${details ? ` — ${details}` : ''}`)
}

function delay(milliseconds: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, milliseconds))
}

async function portIsAvailable(port: number): Promise<boolean> {
  const server = createServer()
  return new Promise((resolve) => {
    server.once('error', () => resolve(false))
    server.listen(port, '127.0.0.1', () => {
      server.close(() => resolve(true))
    })
  })
}

async function fetchFrontend(): Promise<{ ok: boolean; html: string } | null> {
  try {
    const response = await fetch(FRONTEND_URL)
    return { ok: response.ok, html: await response.text() }
  } catch {
    return null
  }
}

async function startFrontendIfNeeded(): Promise<void> {
  if (!(await portIsAvailable(5174))) {
    throw new Error('Port 5174 is already in use; stop that service before running isolated E2E tests.')
  }

  const viteEntry = path.join(FRONTEND_DIR, 'node_modules', 'vite', 'bin', 'vite.js')
  frontendProcess = spawn(
    process.execPath,
    [viteEntry, '--host', '127.0.0.1', '--port', '5174', '--strictPort'],
    {
      cwd: FRONTEND_DIR,
      env: {
        ...process.env,
        API_PROXY_TARGET: API_URL,
        VITE_API_BASE_URL: '',
        VITE_AUTH_MODE: 'password',
      },
      stdio: 'ignore',
    },
  )
  frontendStartedBySuite = true

  for (let attempt = 0; attempt < 60; attempt++) {
    if (frontendProcess.exitCode !== null) {
      throw new Error(`Vite exited with code ${frontendProcess.exitCode}.`)
    }
    const result = await fetchFrontend()
    if (result?.ok && result.html.includes('/@vite/client')) {
      check('Started Vite frontend for browser tests', true)
      return
    }
    await delay(500)
  }

  throw new Error('Vite did not become ready at http://127.0.0.1:5174.')
}

async function api(
  name: string,
  method: string,
  route: string,
  expectedStatus: number,
  body?: unknown,
  token: string | null = adminToken,
): Promise<ApiResult> {
  try {
    const headers = new Headers()
    if (token) headers.set('Authorization', `Bearer ${token}`)
    if (body !== undefined && !(body instanceof FormData)) {
      headers.set('Content-Type', 'application/json')
    }

    const response = await fetch(`${API_URL}${route}`, {
      method,
      headers,
      signal: AbortSignal.timeout(15_000),
      body: body === undefined
        ? undefined
        : body instanceof FormData
          ? body
          : JSON.stringify(body),
    })
    const text = await response.text()
    let responseBody: any = text
    try {
      responseBody = text ? JSON.parse(text) : null
    } catch {
      responseBody = text
    }
    check(
      `${method} ${route} -> ${expectedStatus}`,
      response.status === expectedStatus,
      `received ${response.status}`,
    )
    return { status: response.status, body: responseBody, headers: response.headers }
  } catch (error) {
    check(`${method} ${route} -> ${expectedStatus}`, false, String(error))
    return { status: 0, body: null, headers: new Headers() }
  }
}

async function walk(directory: string): Promise<string[]> {
  const entries = await readdir(directory, { withFileTypes: true })
  const files = await Promise.all(entries.map(async (entry) => {
    const fullPath = path.join(directory, entry.name)
    return entry.isDirectory() ? walk(fullPath) : [fullPath]
  }))
  return files.flat()
}

function normalizedPath(value: string): string {
  const apiIndex = value.indexOf('/api/')
  const pathOnly = (apiIndex >= 0 ? value.slice(apiIndex) : value).split(/[?#]/, 1)[0]
  return pathOnly.replace(/\$\{[^}]+\}/g, ':param').replace(/\/+$/, '') || '/'
}

function routeMatches(route: string, candidate: string): boolean {
  const routeParts = normalizedPath(route).split('/')
  const candidateParts = normalizedPath(candidate).split('/')
  return routeParts.length === candidateParts.length &&
    routeParts.every((part, index) =>
      part.startsWith(':') || part === candidateParts[index],
    )
}

async function verifyFrontendApiPaths(): Promise<void> {
  const backendFiles = (await walk(path.join(ROOT, 'SDIP-Server', 'src')))
    .filter((file) => file.endsWith('.ts') && (file.endsWith('.routes.ts') || file.endsWith('app.ts')))
  const frontendFiles = (await walk(path.join(FRONTEND_DIR, 'src')))
    .filter((file) => /\.(js|jsx|ts|tsx)$/.test(file))

  const registeredRoutes: Route[] = []
  const routePattern = /app\.(get|post|put|patch|delete)\s*\(\s*(['"`])(\/api\/[^'"`]+)\2/g
  for (const file of backendFiles) {
    const source = await readFile(file, 'utf8')
    for (const match of source.matchAll(routePattern)) {
      registeredRoutes.push({ method: match[1].toUpperCase(), path: match[3] })
    }
  }

  const frontendPaths = new Set<string>()
  const apiStringPattern = /(['"`])([^'"`]*\/api\/[^'"`]*)\1/g
  for (const file of frontendFiles) {
    const source = await readFile(file, 'utf8')
    for (const match of source.matchAll(apiStringPattern)) {
      const candidate = normalizedPath(match[2])
      if (/^\/api\/(?:auth|users|datasets|data|dashboard|reports|notifications|settings|integrations|audit|health)(?:\/|$)/.test(candidate)) {
        frontendPaths.add(candidate)
      }
    }
  }

  const unmatched = [...frontendPaths].filter((candidate) =>
    !registeredRoutes.some((route) => routeMatches(route.path, candidate)),
  )
  const optionalOidc = unmatched.filter((route) => route.startsWith('/api/auth/oidc/'))
  const requiredUnmatched = unmatched.filter((route) => !route.startsWith('/api/auth/oidc/'))

  check(
    `Frontend API references match backend routes (${frontendPaths.size} paths)`,
    requiredUnmatched.length === 0,
    requiredUnmatched.join(', '),
  )
  if (optionalOidc.length) {
    console.log(`  INFO Optional OIDC references not registered without OIDC configuration: ${optionalOidc.join(', ')}`)
  }

  const activeRoutes = registeredRoutes.filter((route) =>
    app?.hasRoute({ method: route.method, url: route.path }),
  )
  const optionalOidcRoutes = registeredRoutes.filter((route) =>
    route.path.startsWith('/api/auth/oidc/') &&
    !app?.hasRoute({ method: route.method, url: route.path }),
  )
  const missingRoutes = registeredRoutes.filter((route) =>
    !app?.hasRoute({ method: route.method, url: route.path }) &&
    !route.path.startsWith('/api/auth/oidc/'),
  )
  check(
    `Backend route manifest is registered (${activeRoutes.length} active; ${optionalOidcRoutes.length} optional OIDC routes omitted)`,
    missingRoutes.length === 0,
    missingRoutes.map(({ method, path: routePath }) => `${method} ${routePath}`).join(', '),
  )
}

async function runApiChecks(seedPassword: string): Promise<void> {
  console.log('\nAPI endpoint checks')
  await api('Health check', 'GET', '/api/health', 200, undefined, null)

  await api(
    'Invalid login input',
    'POST',
    '/api/auth/login',
    400,
    { email: 'not-an-email' },
    null,
  )
  await api(
    'Wrong password is rejected',
    'POST',
    '/api/auth/login',
    401,
    { email: ADMIN_EMAIL, password: 'DefinitelyWrong123!' },
    null,
  )
  const initialLogin = await api(
    'Admin login',
    'POST',
    '/api/auth/login',
    200,
    { email: ADMIN_EMAIL, password: seedPassword },
    null,
  )
  adminToken = initialLogin.body?.data?.accessToken ?? null
  const refreshToken = initialLogin.body?.data?.refreshToken
  check('Login returns access and refresh tokens', Boolean(adminToken && refreshToken))

  await api('Authenticated identity', 'GET', '/api/auth/me', 200)
  await api('Anonymous identity is denied', 'GET', '/api/auth/me', 401, undefined, null)
  const refresh = await api(
    'Refresh access token',
    'POST',
    '/api/auth/refresh',
    200,
    { refreshToken },
    null,
  )
  check('Refresh returns an access token', Boolean(refresh.body?.data?.accessToken))
  await api(
    'Invalid refresh token is denied',
    'POST',
    '/api/auth/refresh',
    401,
    { refreshToken: 'invalid-test-token' },
    null,
  )
  await api(
    'Logout revokes refresh token',
    'POST',
    '/api/auth/logout',
    200,
    { refreshToken },
    null,
  )
  await api(
    'Revoked refresh token is denied',
    'POST',
    '/api/auth/refresh',
    401,
    { refreshToken },
    null,
  )

  if (!adminToken) {
    check('Authenticated API suite has a working login', false)
    return
  }

  await api('Profile read', 'GET', '/api/users/me', 200)
  await api('Profile update', 'PATCH', '/api/users/me', 200, {
    firstName: 'E2E',
    lastName: 'Administrator',
  })
  const nextPassword = randomBytes(18).toString('hex')
  await api('Password change', 'POST', '/api/users/me/password', 200, {
    currentPassword: seedPassword,
    newPassword: nextPassword,
  })
  await api('Reject same password', 'POST', '/api/users/me/password', 400, {
    currentPassword: nextPassword,
    newPassword: nextPassword,
  })
  await api('Restore isolated seed password', 'POST', '/api/users/me/password', 200, {
    currentPassword: nextPassword,
    newPassword: seedPassword,
  })

  const avatarForm = new FormData()
  const avatarBytes = Buffer.from(
    'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
    'base64',
  )
  avatarForm.append('file', new Blob([avatarBytes], { type: 'image/png' }), 'e2e-avatar.png')
  await api('Avatar upload', 'POST', '/api/users/me/avatar', 200, avatarForm)
  await api('Avatar read', 'GET', `/api/users/${ADMIN_ID}/avatar`, 200)
  await api('Avatar remove', 'DELETE', '/api/users/me/avatar', 200)

  const createdUser = await api('Create user', 'POST', '/api/users', 201, {
    email: `e2e-${randomUUID()}@secutel.co.za`,
    firstName: 'Isolated',
    lastName: 'User',
    role: 'SERVICE_DESK',
  })
  const userId = createdUser.body?.data?.user?.id
  if (userId) {
    await api('Read user', 'GET', `/api/users/${userId}`, 200)
    await api('Change user role', 'PATCH', `/api/users/${userId}/role`, 200, { role: 'AGENT' })
    await api('Reset user password', 'POST', `/api/users/${userId}/reset-password`, 200, {})
    await api('Delete user', 'DELETE', `/api/users/${userId}`, 200, {
      reason: 'Isolated end-to-end test',
    })
    await api('List deleted users', 'GET', '/api/users?includeDeleted=true', 200)
    await api('Reinstate user', 'POST', `/api/users/${userId}/reinstate`, 200)
  } else {
    check('Create user response includes user.id', false)
  }
  await api('List users', 'GET', '/api/users', 200)
  await api('Logout everywhere', 'POST', '/api/auth/logout-everywhere', 200)

  uploadedDatasetName = `E2E Dataset ${Date.now()}`
  const dataset = await api('Create dataset', 'POST', '/api/datasets', 201, {
    name: uploadedDatasetName,
    description: 'Created only in the isolated E2E database',
    expectedColumns: ['Region', 'Amount', 'Status'],
  })
  await api('List datasets', 'GET', '/api/datasets', 200)

  const datasetId = dataset.body?.data?.id
  uploadedDatasetId = datasetId
  let fileId: string | undefined
  if (datasetId) {
    const plannedSources = await api('Read configured columns before upload', 'GET', '/api/settings/business-rule-sources', 200)
    check('Expected columns are available for pre-upload rules', plannedSources.body?.data?.some((source: JsonObject) =>
      source.datasetId === datasetId &&
      ['Region', 'Amount', 'Status'].every((column) => source.columns?.includes(column)),
    ))

    const filename = `e2e-family-${Date.now()}.csv`
    const form = new FormData()
    form.append('dataset_id', datasetId)
    form.append(
      'file',
      new Blob([
        'Region,Amount,Status\nNorth,10,Active\nNorth,5,Inactive\nSouth,20,Active\nSouth,7,Active\nDiscarded,99,Active\n',
      ], { type: 'text/csv' }),
      filename,
    )
    const upload = await api('Upload and process CSV', 'POST', '/api/data/upload', 201, form)
    fileId = upload.body?.data?.id
    uploadedFileId = fileId
    if (fileId) uploadedFileIds.add(fileId)
    if (typeof upload.body?.storage?.path === 'string') {
      uploadedPaths.add(upload.body.storage.path)
    }
    await api('List uploaded files', 'GET', '/api/data/files', 200)
    await api('Filter files by dataset', 'GET', `/api/data/files?datasetId=${datasetId}`, 200)

    const mismatchDataset = await api('Create dataset with required upload headers', 'POST', '/api/datasets', 201, {
      name: `E2E Header Validation ${Date.now()}`,
      expectedColumns: ['RequiredColumn'],
    })
    const mismatchForm = new FormData()
    mismatchForm.append('dataset_id', mismatchDataset.body?.data?.id)
    mismatchForm.append('file', new Blob(['WrongColumn\nvalue\n'], { type: 'text/csv' }), 'e2e-missing-column.csv')
    const mismatchUpload = await api('Reject upload missing configured columns', 'POST', '/api/data/upload', 201, mismatchForm)
    const mismatchFileId = mismatchUpload.body?.data?.id
    if (mismatchFileId) uploadedFileIds.add(mismatchFileId)
    if (typeof mismatchUpload.body?.storage?.path === 'string') uploadedPaths.add(mismatchUpload.body.storage.path)
    check(
      'Upload with missing configured columns is marked failed',
      mismatchUpload.body?.data?.status === 'FAILED' &&
        mismatchUpload.body?.ingest?.warnings?.some((warning: string) => warning.includes('RequiredColumn')),
    )

    const analysisForm = new FormData()
    analysisForm.append(
      'file',
      new Blob(['Region,Amount\nNorth,1\n'], { type: 'text/csv' }),
      'e2e-analysis.csv',
    )
    const analysis = await api('Multipart analysis endpoint', 'POST', '/api/data/analyze', 200, analysisForm)
    check('Analysis endpoint returns an array', Array.isArray(analysis.body?.data))
    check(
      'Analysis endpoint returns headers and row count',
      analysis.body?.data?.[0]?.row_count === 1 &&
        analysis.body.data[0].headers.includes('Region') &&
        analysis.body.data[0].headers.includes('Amount'),
    )

    const family = {
      id: FAMILY_ID,
      name: FAMILY_NAME,
      datasetId,
      sheetName: null,
      groupBy: 'Region',
      aggregation: 'SUM',
      measure: 'Amount',
      rules: [
        { field: 'Status', operator: 'equals', value: 'Active', action: 'include' },
        { field: 'Region', operator: 'equals', value: 'Discarded', action: 'exclude' },
      ],
      visualisations: ['TABLE', 'BAR'],
      enabled: true,
    }

    await api('Read settings', 'GET', '/api/settings', 200)
    const sources = await api('Business rule sources', 'GET', '/api/settings/business-rule-sources', 200)
    const sourceColumns = sources.body?.data?.flatMap((source: JsonObject) => source.columns ?? []) ?? []
    check('Uploaded columns are available for rules', ['Region', 'Amount', 'Status'].every((column) => sourceColumns.includes(column)))
    await api('Save report family configuration', 'POST', '/api/settings/rules', 200, {
      reportFamilies: [family],
    })
    const reportOptions = await api(
      'Report options include configured family',
      'GET',
      `/api/reports/options?datasetId=${datasetId}`,
      200,
    )
    check(
      'Family is available in report options',
      reportOptions.body?.data?.reportTypes?.some((item: JsonObject) => item.id === FAMILY_ID),
    )

    await api('Invalid report family column is rejected', 'POST', '/api/settings/rules', 400, {
      reportFamilies: [{ ...family, groupBy: 'Missing column' }],
    })
    const mappings = await api('Read site mapping regions', 'GET', '/api/settings/site-mappings', 200)
    const region = mappings.body?.regions?.[0]
    if (typeof region === 'string') {
      await api('Save site mapping', 'PUT', '/api/settings/site-mappings', 200, {
        siteName: `E2E Site ${Date.now()}`,
        region,
        ownerName: 'E2E Owner',
      })
    } else {
      check('Site mapping response includes configured regions', false)
    }
    await api('System health and counts', 'GET', '/api/settings/system', 200)
    await api('Save business rule settings', 'POST', '/api/settings/rules', 200, {
      thresholds: { VV_MAINTENANCE: 5 },
    })

    const invalidSumFamily = {
      ...family,
      id: 'CUSTOM_E2E_INVALID_SUM',
      name: 'E2E Invalid SUM Family',
      measure: 'Status',
    }
    const saveInvalidSumFamily = await api(
      'Save family with non-numeric SUM measure',
      'POST',
      '/api/settings/rules',
      200,
      { reportFamilies: [family, invalidSumFamily] },
    )
    check('Invalid SUM family configuration is stored for dashboard regression coverage', saveInvalidSumFamily.status === 200)

    const dashboard = await api('Dashboard aggregates', 'POST', '/api/dashboard', 200, {})
    const invalidSumTrend = dashboard.body?.data?.reportTrends?.find(
      (series: JsonObject) => series.reportType === invalidSumFamily.id,
    )
    const validFamilyTrend = dashboard.body?.data?.reportTrends?.find(
      (series: JsonObject) => series.reportType === family.id,
    )
    check(
      'Dashboard isolates invalid report trends and returns a warning',
      dashboard.status === 200 &&
        invalidSumTrend?.warnings?.some((warning: string) => warning.includes('cannot sum non-numeric values in "Status"')),
    )
    check(
      'Dashboard still calculates valid report-family trends',
      dashboard.status === 200 &&
        validFamilyTrend &&
        !validFamilyTrend.warnings?.length,
    )
    await api('Dashboard filters', 'POST', '/api/dashboard', 200, { datasetIds: [datasetId] })
    await api('Inactive priority sites', 'GET', '/api/dashboard/inactive-priority-sites', 200)

    if (fileId) {
      const reportBody = {
        title: 'E2E Family Snapshot',
        report_type: FAMILY_ID,
        dataset_id: datasetId,
        file_id: fileId,
        cleaning_mode: 'RAW',
      }
      await api('Preview configured family', 'POST', '/api/reports/generate', 200, {
        ...reportBody,
        preview_only: true,
      })
      const generated = await api('Generate configured report', 'POST', '/api/reports/generate', 201, reportBody)
      const reportId = generated.body?.data?.report?.id
      if (reportId) {
        const result = generated.body?.data?.result
        const analysis = result?.analyses?.[0]
        const aggregateRows = Object.fromEntries(
          (analysis?.rows ?? []).map((row: JsonObject) => [row.dimension, row.value]),
        )
        check(
          'Configured rules and SUM produce expected grouped values',
          result?.sourceRecords === 3 &&
            analysis?.total === 37 &&
            aggregateRows.North === 10 &&
            aggregateRows.South === 27 &&
            !Object.prototype.hasOwnProperty.call(aggregateRows, 'Discarded'),
        )
        check(
          'Configured output visualisations are preserved',
          Array.isArray(analysis?.visualisations) &&
            ['TABLE', 'BAR'].every((item) => analysis.visualisations.includes(item)),
        )
        const model = await api('Rebuild saved report model', 'GET', `/api/reports/${reportId}/model`, 200)
        check('Saved report retains family snapshot', model.body?.data?.report?.report_family_config != null)
        await api('Export report PDF', 'GET', `/api/reports/${reportId}/export/pdf`, 200)
        await api('Export report XLSX', 'GET', `/api/reports/${reportId}/export/xlsx`, 200)
        await api('Export report CSV', 'GET', `/api/reports/${reportId}/export/csv`, 200)
        await api('Reject unsupported report format', 'GET', `/api/reports/${reportId}/export/invalid`, 400)
        const reports = await api('List reports', 'GET', '/api/reports?limit=20', 200)
        check('History displays configured family name', reports.body?.data?.some((item: JsonObject) =>
          item.id === reportId && item.report_type_name === FAMILY_NAME,
        ))

        await api('Notification list', 'GET', '/api/notifications?limit=10', 200)
        await api('Unread notification count', 'GET', '/api/notifications/unread-count', 200)
        const preferences = await api('Read notification preferences', 'GET', '/api/notifications/preferences', 200)
        const firstPreference = preferences.body?.data?.preferences?.[0]
        if (firstPreference?.eventType) {
          await api('Update notification preferences', 'PATCH', '/api/notifications/preferences', 200, {
            preferences: [{
              eventType: firstPreference.eventType,
              enabled: Boolean(firstPreference.enabled),
            }],
          })
        } else {
          check('Preferences contain an event type', false)
        }

        const reminders = await api('List reminders', 'GET', '/api/notifications/reminders', 200)
        void reminders
        const reminder = await api('Create weekly reminder', 'POST', '/api/notifications/reminders', 201, {
          title: 'E2E reminder',
          notes: 'Isolated test',
          repeatType: 'WEEKLY',
          weekday: 1,
          dueTime: '12:00',
        })
        const reminderId = reminder.body?.data?.id
        if (reminderId) {
          await api('Update reminder enabled state', 'PATCH', `/api/notifications/reminders/${reminderId}`, 200, {
            enabled: false,
          })
          await api('Delete reminder', 'DELETE', `/api/notifications/reminders/${reminderId}`, 200)
        } else {
          check('Reminder response includes id', false)
        }

        await delay(150)
        const notificationList = await api('Read notifications for actions', 'GET', '/api/notifications?limit=20', 200)
        const notification = notificationList.body?.data?.notifications?.[0]
        if (notification?.id) {
          await api('Mark one notification read', 'POST', `/api/notifications/${notification.id}/read`, 200)
          await api('Dismiss one notification', 'DELETE', `/api/notifications/${notification.id}`, 200)
        } else {
          await api('Unknown notification read is not found', 'POST', '/api/notifications/e2e-missing/read', 404)
          await api('Unknown notification dismiss is not found', 'DELETE', '/api/notifications/e2e-missing', 404)
        }
        await api('Mark all notifications read', 'POST', '/api/notifications/mark-all-read', 200)
        await api('Delete read notifications', 'DELETE', '/api/notifications/read', 200)

        await api('Audit log list', 'GET', '/api/audit?limit=20', 200)
        await api('Audit action list', 'GET', '/api/audit/actions', 200)
        await api('Delete saved report', 'DELETE', `/api/reports/${reportId}`, 204)
      } else {
        check('Generated report response includes report id', false)
      }
    } else {
      check('Upload response includes file id', false)
    }

    const integration = await api('Create integration source', 'POST', '/api/integrations', 201, {
      name: 'E2E Integration',
      type: 'rest_api',
      auth_type: 'none',
      endpoint: 'https://example.test',
      description: 'Isolated endpoint validation',
    })
    await api('List integration sources', 'GET', '/api/integrations', 200)
    const integrationId = integration.body?.data?.id
    if (integrationId) {
      await api('Check integration endpoint format', 'POST', `/api/integrations/${integrationId}/check`, 200)
      await api('Delete integration source', 'DELETE', `/api/integrations/${integrationId}`, 204)
    } else {
      check('Integration response includes id', false)
    }
    await api('Reject credentials embedded in integration URL', 'POST', '/api/integrations', 400, {
      name: 'Invalid E2E Integration',
      type: 'rest_api',
      auth_type: 'none',
      endpoint: 'https://user:password@example.test',
    })

  }
}

async function runBrowserChecks(seedPassword: string): Promise<void> {
  console.log('\nBrowser and UI checks')
  const browser = await chromium.launch({ headless: true })
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } })
  const serverErrors: string[] = []

  page.on('response', (response) => {
    if (response.url().includes('/api/') && response.status() >= 500) {
      serverErrors.push(`${response.status()} ${response.url()}`)
    }
  })

  try {
    await page.goto(`${FRONTEND_URL}/login`, { waitUntil: 'domcontentloaded' })
    check('Login page has email and password inputs', await page.locator('input[type="email"]').count() > 0 &&
      await page.locator('input[type="password"]').count() > 0)
    await page.locator('input[type="email"]').fill(ADMIN_EMAIL)
    await page.locator('input[type="password"]').fill(seedPassword)
    await page.locator('button[type="submit"]').click()
    await page.getByText('Operational Dashboard').waitFor({ timeout: 20000 })
    check('UI login reaches the dashboard', true)
    check(
      'Data Sources tab is removed from navigation',
      await page.getByRole('link', { name: 'Data Sources', exact: true }).count() === 0,
    )

    const preconfiguredDatasetName = `E2E Pre-upload Dataset ${Date.now()}`
    await page.goto(`${FRONTEND_URL}/settings`, { waitUntil: 'domcontentloaded' })
    await page.getByRole('button', { name: /Datasets/ }).click()
    await page.getByLabel('Dataset name').fill(preconfiguredDatasetName)
    await page.getByLabel('Description').fill('Configured before the first upload')
    await page.getByLabel('Expected column names').fill('Region\nAmount\nStatus')
    const createDatasetButton = page.getByRole('button', { name: 'Create dataset', exact: true })
    check('Settings dataset form accepts name and columns', await page.getByLabel('Dataset name').inputValue() === preconfiguredDatasetName &&
      await page.getByLabel('Expected column names').inputValue() === 'Region\nAmount\nStatus')
    check('Create dataset button is enabled after required fields are filled', await createDatasetButton.isEnabled())
    const [createDatasetResponse] = await Promise.all([
      page.waitForResponse(
        (response) => response.url().includes('/api/datasets') && response.request().method() === 'POST',
        { timeout: 10000 },
      ),
      createDatasetButton.click(),
    ])
    const createdDataset = await createDatasetResponse.json()
    const preconfiguredDatasetId = createdDataset?.data?.id
    check('Settings creates a dataset with expected columns before upload', createDatasetResponse.status() === 201 && Boolean(preconfiguredDatasetId))
    await page.getByText(preconfiguredDatasetName, { exact: true }).waitFor({ timeout: 10000 })

    await page.getByRole('button', { name: /Business Rules/ }).click()
    await page.getByRole('button', { name: 'Add rule' }).click()
    if (preconfiguredDatasetId) {
      await page.locator('select').nth(1).selectOption(preconfiguredDatasetId)
      await page.locator('input[placeholder="Match value"]').fill('Discarded')
      const businessRulesResponsePromise = page.waitForResponse((response) =>
        response.url().includes('/api/settings/rules') && response.request().method() === 'POST',
      )
      await page.getByRole('button', { name: 'Save rules' }).click()
      const businessRulesResponse = await businessRulesResponsePromise
      const preUploadSettings = await api('Read pre-upload business rules', 'GET', '/api/settings', 200)
      check(
        'Dataset-scoped business rule saves before upload',
        businessRulesResponse.status() === 200 &&
          preUploadSettings.body?.data?.customRules?.some((rule: JsonObject) =>
            rule.datasetId === preconfiguredDatasetId && rule.value === 'Discarded',
          ),
      )
    }

    const preconfiguredFamilyName = 'E2E Pre-upload Family'
    await page.getByRole('button', { name: /Report Families/ }).click()
    await page.getByRole('button', { name: 'Add report family' }).click()
    await page.getByLabel('Report family name').fill(preconfiguredFamilyName)
    await page.getByLabel('Source dataset').fill(preconfiguredDatasetName)
    await page.getByLabel('Worksheet').fill('Planned Worksheet')
    check('Worksheet accepts typed input before upload', await page.getByLabel('Worksheet').inputValue() === 'Planned Worksheet')
    await page.getByLabel('Worksheet').fill('')
    await page.getByLabel('Group rows by').fill('Region')
    const preconfiguredFamilyResponsePromise = page.waitForResponse((response) =>
      response.url().includes('/api/settings/rules') && response.request().method() === 'POST',
    )
    await page.getByRole('button', { name: 'Save report family' }).click()
    const preconfiguredFamilyResponse = await preconfiguredFamilyResponsePromise
    const preuploadSettings = await api('Read pre-upload report family', 'GET', '/api/settings', 200)
    const preconfiguredFamily = preuploadSettings.body?.data?.reportFamilies?.find(
      (family: JsonObject) => family.name === preconfiguredFamilyName,
    )
    check(
      'Report family saves against configured columns before upload',
      preconfiguredFamilyResponse.status() === 200 &&
        preconfiguredFamily?.datasetId === preconfiguredDatasetId &&
        preconfiguredFamily?.groupBy === 'Region',
    )

    await page.getByRole('button', { name: 'Cancel' }).click()
    await page.getByRole('button', { name: 'Add report family' }).click()
    const autoCreatedFamilyName = 'E2E Auto-created Dataset Family'
    const autoCreatedDatasetName = `E2E Auto-created Dataset ${Date.now()}`
    await page.getByLabel('Report family name').fill(autoCreatedFamilyName)
    await page.getByLabel('Source dataset').fill(autoCreatedDatasetName)
    await page.getByLabel('Worksheet').fill('Activity')
    await page.getByLabel('Group rows by').fill('Region')
    const autoDatasetResponsePromise = page.waitForResponse((response) =>
      response.url().includes('/api/datasets') && response.request().method() === 'POST',
    )
    const autoFamilyResponsePromise = page.waitForResponse((response) =>
      response.url().includes('/api/settings/rules') && response.request().method() === 'POST',
    )
    await page.getByRole('button', { name: 'Save report family' }).click()
    const [autoDatasetResponse, autoFamilyResponse] = await Promise.all([
      autoDatasetResponsePromise,
      autoFamilyResponsePromise,
    ])
    const autoDataset = await autoDatasetResponse.json()
    const autoSettings = await api('Read directly configured family', 'GET', '/api/settings', 200)
    const autoFamily = autoSettings.body?.data?.reportFamilies?.find(
      (family: JsonObject) => family.name === autoCreatedFamilyName,
    )
    check(
      'Typed report family creates its new dataset on save',
      autoDatasetResponse.status() === 201 &&
        autoFamilyResponse.status() === 200 &&
        autoDataset?.data?.name === autoCreatedDatasetName &&
        autoDataset?.data?.expectedColumns?.includes('Region') &&
        autoFamily?.datasetId === autoDataset?.data?.id &&
        autoFamily?.sheetName === 'Activity',
    )

    if (preconfiguredDatasetId) {
      await page.goto(`${FRONTEND_URL}/upload`, { waitUntil: 'domcontentloaded' })
      await page.locator('select').first().selectOption(preconfiguredDatasetId)
      await page.locator('input[type="file"]').setInputFiles({
        name: 'e2e-preconfigured.csv',
        mimeType: 'text/csv',
        buffer: Buffer.from('Region,Amount,Status\nNorth,10,Active\nSouth,20,Active\n'),
      })
      const preconfiguredUploadResponsePromise = page.waitForResponse((response) =>
        response.url().includes('/api/data/upload') && response.request().method() === 'POST',
      )
      await page.getByRole('button', { name: 'Upload', exact: true }).click()
      const preconfiguredUploadResponse = await preconfiguredUploadResponsePromise
      const preconfiguredUpload = await preconfiguredUploadResponse.json()
      const preconfiguredFileId = preconfiguredUpload?.data?.id
      if (preconfiguredFileId) uploadedFileIds.add(preconfiguredFileId)
      if (typeof preconfiguredUpload?.storage?.path === 'string') uploadedPaths.add(preconfiguredUpload.storage.path)
      check(
        'Configured dataset accepts a matching upload',
        preconfiguredUploadResponse.status() === 201 &&
          preconfiguredUpload?.data?.status === 'PROCESSED' &&
          preconfiguredUpload?.ingest?.processedRowCount === 2,
      )
      await page.getByText('Upload successful', { exact: true }).waitFor({ timeout: 10000 })

      const preconfiguredOptions = await api('Read report options after pre-upload setup', 'GET', `/api/reports/options?datasetId=${preconfiguredDatasetId}`, 200)
      check(
        'Pre-upload report family is available after its dataset is uploaded',
        preconfiguredOptions.body?.data?.reportTypes?.some((family: JsonObject) => family.id === preconfiguredFamily?.id),
      )
      if (preconfiguredFamily?.id && preconfiguredFileId) {
        await api('Preview report from pre-upload configuration', 'POST', '/api/reports/generate', 200, {
          title: 'E2E Pre-upload Configuration',
          report_type: preconfiguredFamily.id,
          dataset_id: preconfiguredDatasetId,
          file_id: preconfiguredFileId,
          cleaning_mode: 'RAW',
          preview_only: true,
        })
      } else {
        check('Pre-upload report and file IDs are present for preview', false)
      }
    } else {
      check('Configured dataset ID is available for upload', false)
    }

    await page.goto(`${FRONTEND_URL}/settings`, { waitUntil: 'domcontentloaded' })
    await page.getByRole('button', { name: /Report Families/ }).click()
    await page.getByText(FAMILY_NAME, { exact: true }).waitFor({ timeout: 10000 })
    check('Settings displays the configured report family', true)

    if (!uploadedDatasetName) throw new Error('The isolated browser test requires an uploaded dataset.')
    const familyNameInput = page.getByLabel('Report family name')
    check('Report family editor is closed until Add is clicked', await familyNameInput.count() === 0)
    await page.getByRole('button', { name: 'Add report family' }).click()
    await familyNameInput.waitFor({ state: 'visible' })
    check('Add report family opens the editor', await familyNameInput.isVisible())
    await familyNameInput.fill(UI_FAMILY_NAME)
    check('Settings report family name accepts typed input', await familyNameInput.inputValue() === UI_FAMILY_NAME)

    await page.getByLabel('Source dataset').fill(uploadedDatasetName)
    await page.getByLabel('Group rows by').fill('Region')

    const calculationSelect = page.getByRole('combobox', { name: 'Calculation' })
    await calculationSelect.click()
    await page.getByRole('option', { name: 'Sum a numeric column', exact: true }).click()
    await page.getByLabel('Numeric column to sum').fill('Amount')

    await page.getByRole('button', { name: 'Add rule' }).click()
    await page.getByLabel('Column', { exact: true }).fill('Status')
    const conditionSelect = page.getByRole('combobox', { name: 'Condition' })
    await conditionSelect.click()
    await page.getByRole('option', { name: 'Equals', exact: true }).click()
    await page.getByLabel('Value').fill('Active')
    const actionSelect = page.getByRole('combobox', { name: 'Action' })
    await actionSelect.click()
    await page.getByRole('option', { name: 'Include matching', exact: true }).click()
    await page.getByLabel('Pie chart').check()

    const familySavePromise = page.waitForResponse((response) =>
      response.url().includes('/api/settings/rules') &&
      response.request().method() === 'POST',
    )
    await page.getByRole('button', { name: 'Save report family' }).click()
    const familySaveResponse = await familySavePromise
    check('Settings form saves report family configuration', familySaveResponse.status() === 200)
    const savedFamilies = JSON.parse(familySaveResponse.request().postData() || '{}').reportFamilies
    const uiFamily = savedFamilies?.find((family: JsonObject) => family.name === UI_FAMILY_NAME)
    check('Settings form sends configured rules and outputs', Boolean(
      uiFamily &&
      uiFamily.datasetId === uploadedDatasetId &&
      uiFamily.groupBy === 'Region' &&
      uiFamily.aggregation === 'SUM' &&
      uiFamily.measure === 'Amount' &&
      uiFamily.rules?.[0]?.field === 'Status' &&
      uiFamily.rules?.[0]?.value === 'Active' &&
      uiFamily.visualisations?.includes('PIE'),
    ))
    await page.getByText(UI_FAMILY_NAME, { exact: true }).waitFor({ timeout: 5000 })
    check('New family appears in the configured family list', true)

    await page.goto(`${FRONTEND_URL}/reports`, { waitUntil: 'domcontentloaded' })
    await page.getByText('Report Builder', { exact: true }).waitFor({ timeout: 10000 })
    const typeSelect = page.locator('select').filter({
      has: page.locator(`option:has-text("${UI_FAMILY_NAME}")`),
    }).first()
    await typeSelect.waitFor({ timeout: 10000 })
    const uiFamilyId = uiFamily?.id
    check('Saved family is available in Report Builder', Boolean(uiFamilyId))
    if (uiFamilyId) await typeSelect.selectOption(uiFamilyId)
    const sourceSelect = page.locator('select').filter({
      has: page.locator(`option[value="${uploadedFileId}"]`),
    }).first()
    await sourceSelect.waitFor({ timeout: 10000 })
    if (uploadedFileId) await sourceSelect.selectOption(uploadedFileId)
    await page.getByPlaceholder('e.g. Config Errors Weekly').fill('E2E UI Preview')

    const previewResponse = page.waitForResponse((response) =>
      response.url().includes('/api/reports/generate') &&
      response.request().method() === 'POST',
    )
    await page.getByRole('button', { name: 'Preview', exact: true }).click()
    const response = await previewResponse
    check('Report Builder preview reaches the API', response.status() === 200, `received ${response.status()}`)
    check('Browser API requests have no server errors', serverErrors.length === 0, serverErrors.join('; '))
  } finally {
    await browser.close()
  }
}

async function main(): Promise<void> {
  const configuredDatabaseUrl = process.env.DATABASE_URL
  if (!configuredDatabaseUrl) {
    throw new Error('DATABASE_URL is required in SDIP-Server/.env.')
  }

  const configuredUrl = new URL(configuredDatabaseUrl)
  if (!['localhost', '127.0.0.1', '::1'].includes(configuredUrl.hostname)) {
    throw new Error('Isolated E2E tests require a local PostgreSQL DATABASE_URL.')
  }
  if (!(await portIsAvailable(4001))) {
    throw new Error('Port 4001 is already in use; stop that service before running isolated E2E tests.')
  }
  if (!(await portIsAvailable(5174))) {
    throw new Error('Port 5174 is already in use; stop that service before running isolated E2E tests.')
  }

  testDatabaseName = `sdip_e2e_${process.pid}_${randomUUID().replace(/-/g, '').slice(0, 12)}`
  const adminUrl = new URL(configuredDatabaseUrl)
  adminUrl.pathname = '/postgres'
  adminPool = new Pool({ connectionString: adminUrl.toString() })

  try {
    await adminPool.query(`CREATE DATABASE "${testDatabaseName}"`)
    testDatabaseCreated = true
    console.log(`Created isolated database ${testDatabaseName}.`)

    const testUrl = new URL(configuredDatabaseUrl)
    testUrl.pathname = `/${testDatabaseName}`
    process.env.DATABASE_URL = testUrl.toString()
    process.env.JWT_SECRET = randomBytes(48).toString('hex')
    const seedPassword = randomBytes(24).toString('hex')
    process.env.SEED_ADMIN_PASSWORD = seedPassword
    process.env.CORS_ORIGIN = 'http://127.0.0.1:5174,http://localhost:5174'
    process.env.HOST = '127.0.0.1'
    process.env.PORT = '4001'

    const { bootstrapDatabase } = await import('../src/db/bootstrap.js')
    const database = await import('../src/db/client.js')
    closeDatabase = database.closeDatabase
    const appModule = await import('../src/app.js')
    await bootstrapDatabase()
    await database.db.prepare(
      'UPDATE users SET must_change_password = 0 WHERE id = ?',
    ).run(ADMIN_ID)

    app = await appModule.buildApp()
    await app.listen({ host: '127.0.0.1', port: 4001 })
    await app.ready()
    await verifyFrontendApiPaths()
    await runApiChecks(seedPassword)
    await startFrontendIfNeeded()
    const proxyHealth = await fetch(`${FRONTEND_URL}/api/health`)
    check('Frontend proxy reaches isolated backend', proxyHealth.status === 200)
    await runBrowserChecks(seedPassword)
    for (const fileId of uploadedFileIds) {
      await api('Delete uploaded file', 'DELETE', `/api/data/files/${fileId}`, 204)
    }
  } finally {
    if (app) {
      try {
        await app.close()
      } catch (error) {
        check('Close isolated API server', false, String(error))
      }
    }
    if (closeDatabase) {
      try {
        await closeDatabase()
      } catch (error) {
        check('Close isolated database pool', false, String(error))
      }
    }
    for (const filePath of uploadedPaths) {
      try {
        await unlink(filePath)
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code !== 'ENOENT') {
          check(`Remove test upload ${path.basename(filePath)}`, false, String(error))
        }
      }
    }
    if (frontendStartedBySuite && frontendProcess && frontendProcess.exitCode === null) {
      frontendProcess.kill()
    }
    if (adminPool && testDatabaseName && testDatabaseCreated) {
      try {
        await adminPool.query(
          'SELECT pg_terminate_backend(pid) FROM pg_stat_activity WHERE datname = $1 AND pid <> pg_backend_pid()',
          [testDatabaseName],
        )
        await adminPool.query(`DROP DATABASE IF EXISTS "${testDatabaseName}"`)
        console.log(`Dropped isolated database ${testDatabaseName}.`)
      } catch (error) {
        check(`Drop isolated database ${testDatabaseName}`, false, String(error))
      }
    }
    if (adminPool) {
      try {
        await adminPool.end()
      } catch (error) {
        check('Close PostgreSQL admin connection', false, String(error))
      }
    }
  }

  console.log(`\nResult: ${passed} passed, ${failed} failed.`)
  if (failed > 0) process.exitCode = 1
}

main().catch((error: unknown) => {
  console.error('\nIsolated E2E suite failed:', error)
  process.exitCode = 1
})
