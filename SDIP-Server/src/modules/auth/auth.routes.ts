import type { FastifyInstance } from 'fastify'
import { z } from 'zod'

import { db } from '../../db/client.js'
import { authenticate } from '../../middleware/auth.js'
import { recordAudit } from '../audit/audit.service.js'
import {
  createSession,
  findSession,
  issueAccessToken,
  revokeAllUserSessions,
  revokeSession,
  touchSession,
  verifyPassword,
} from './auth.service.js'
import {
  buildAuthorizeUrl,
  exchangeCodeForTokens,
  generateNonce,
  generatePkce,
  generateState,
  getOidcConfig,
  verifyIdToken,
} from './oidc.service.js'
import {
  consumeHandoffCode,
  createHandoffCode,
} from './oidc-handoff.store.js'
import {
  createOidcUser,
  findUserByEmail,
  findUserByOAuthSubject,
  linkOAuthToUser,
} from './oidc.repository.js'

const loginSchema = z.object({
  email: z.string().trim().toLowerCase().email(),
  password: z.string().min(1),
})

const refreshSchema = z.object({
  refreshToken: z.string().min(1),
})

type UserRow = {
  id: string
  email: string
  first_name: string | null
  last_name: string | null
  role: string
  is_active: number
  deleted_at: string | null
  password_hash: string | null
}

function publicUser(row: UserRow) {
  return {
    id: row.id,
    email: row.email,
    firstName: row.first_name ?? '',
    lastName: row.last_name ?? '',
    role: row.role,
  }
}

export async function authRoutes(app: FastifyInstance) {
  /* Current user */
  /* Current user — reads from the DB so profile changes reflect
   * immediately, without waiting for the JWT to be reissued. */
  app.get(
    '/api/auth/me',
    { preHandler: [authenticate] },
    async (request, reply) => {
      const row = await db
        .prepare(`
          SELECT id, email, first_name, last_name, role, permissions_override,
                 is_active, deleted_at
          FROM users
          WHERE id = ?
        `)
        .get(request.user.sub) as any

      if (!row || row.is_active !== 1 || row.deleted_at !== null) {
        return reply.code(401).send({ error: 'User is no longer active' })
      }

      const { PERMISSIONS, userHasPermission } = await import('../../config/permissions.js')
      let permissionOverrides: Record<string, boolean> = {}
      if (row.permissions_override) {
        try {
          const parsed: unknown = JSON.parse(row.permissions_override)
          if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
            permissionOverrides = Object.fromEntries(
              Object.entries(parsed).filter((entry): entry is [string, boolean] =>
                typeof entry[1] === 'boolean',
              ),
            )
          }
        } catch {
          permissionOverrides = {}
        }
      }

      const effectivePermissions = Object.values(PERMISSIONS).filter((permission) =>
        userHasPermission(row.role, row.permissions_override, permission),
      )

      return {
        data: {
          id: row.id,
          email: row.email,
          firstName: row.first_name ?? '',
          lastName: row.last_name ?? '',
          role: row.role,
          permissions: effectivePermissions,
          permissionOverrides,
        },
      }
    },
  )

  /* Login: email + password → access + refresh tokens */
  app.post('/api/auth/login', async (request, reply) => {
    const parsed = loginSchema.safeParse(request.body)
    if (!parsed.success) {
      return reply
        .code(400)
        .send({ error: 'Valid email and password are required' })
    }

    const { email, password } = parsed.data

    const row = await db
      .prepare(`
        SELECT id, email, first_name, last_name, role,
               is_active, deleted_at, password_hash
        FROM users
        WHERE LOWER(email) = ?
      `)
      .get(email) as UserRow | undefined

    const genericDeny = () =>
      reply.code(401).send({ error: 'Invalid email or password' })

    if (!row) return genericDeny()

    if (row.is_active !== 1 || row.deleted_at !== null) {
      return reply.code(401).send({
        error: 'This account is inactive or has been removed.',
      })
    }

    if (!row.password_hash) {
      return reply.code(401).send({
        error:
          'This account has no password set. Ask a super admin to reset it.',
      })
    }

    const ok = await verifyPassword(password, row.password_hash)
    if (!ok) return genericDeny()

    const user = publicUser(row)
    const accessToken = issueAccessToken({
      sub: user.id,
      email: user.email,
      role: user.role as any,
      firstName: user.firstName,
      lastName: user.lastName,
    })

    const { refreshToken, expiresAt } = await createSession(user.id, {
      userAgent: request.headers['user-agent'] ?? null,
      ip: request.ip ?? null,
    })

    await recordAudit({
      userId: user.id,
      action: 'auth.login',
      entityType: 'user',
      entityId: user.id,
      details: { email: user.email, role: user.role },
    })

    return {
      data: {
        accessToken,
        refreshToken,
        expiresAt: expiresAt.toISOString(),
        user,
      },
    }
  })

  /* Refresh: exchange valid refresh token for a new access token */
  app.post('/api/auth/refresh', async (request, reply) => {
    const parsed = refreshSchema.safeParse(request.body)
    if (!parsed.success) {
      return reply.code(400).send({ error: 'refreshToken is required' })
    }

    const session = await findSession(parsed.data.refreshToken)
    if (!session) {
      return reply.code(401).send({ error: 'Invalid refresh token' })
    }
    if (session.revoked_at) {
      return reply.code(401).send({ error: 'Session revoked' })
    }
    if (new Date(session.expires_at) <= new Date()) {
      return reply.code(401).send({
        error: 'Session expired — please sign in again',
      })
    }

    const row = await db
      .prepare(`
        SELECT id, email, first_name, last_name, role,
               is_active, deleted_at, password_hash
        FROM users
        WHERE id = ?
      `)
      .get(session.user_id) as UserRow | undefined

    if (!row || row.is_active !== 1 || row.deleted_at !== null) {
      return reply.code(401).send({ error: 'User is no longer active' })
    }

    const user = publicUser(row)
    const accessToken = issueAccessToken({
      sub: user.id,
      email: user.email,
      role: user.role as any,
      firstName: user.firstName,
      lastName: user.lastName,
    })

    await touchSession(session.id)

    return {
      data: {
        accessToken,
        expiresAt: session.expires_at,
        user,
      },
    }
  })

  /* Logout: revoke this session's refresh token */
  app.post('/api/auth/logout', async (request) => {
    const parsed = refreshSchema.safeParse(request.body)
    if (parsed.success) {
      await revokeSession(parsed.data.refreshToken)
    }
    return { data: { ok: true } }
  })

  /* Logout everywhere */
  app.post(
    '/api/auth/logout-everywhere',
    { preHandler: [authenticate] },
    async (request) => {
      const count = await revokeAllUserSessions(request.user.sub)
      return { data: { ok: true, revoked: count } }
    },
  )

  /* ------------------------------------------------------------------ */
  /* Microsoft Entra ID (OIDC) — registered only when configured.        */
  /*                                                                     */
  /* Set AZURE_CLIENT_ID / AZURE_TENANT_ID / AZURE_CLIENT_SECRET /       */
  /* AZURE_REDIRECT_URI in .env to enable. Otherwise password login      */
  /* remains the only path and these routes don't exist.                 */
  /* ------------------------------------------------------------------ */
  const oidcConfig = getOidcConfig()

  if (oidcConfig) {
    app.log.info('[auth] Microsoft OIDC enabled')

    /* 1. Kick off the flow — browser lands here, we redirect to MS. */
    app.get('/api/auth/oidc/login', async (_request, reply) => {
      const state = generateState()
      const nonce = generateNonce()
      const { codeVerifier, codeChallenge } = generatePkce()

      // Verifier + nonce are held server-side (signed cookie) until the
      // callback. Nothing secret is exposed to the browser.
      reply.setCookie(
        'sdip_oidc_state',
        JSON.stringify({ state, nonce, codeVerifier }),
        {
          path: '/api/auth/oidc',
          httpOnly: true,
          sameSite: 'lax',
          secure: process.env.NODE_ENV === 'production',
          maxAge: 600,
        },
      )

      const url = buildAuthorizeUrl(oidcConfig, {
        state,
        nonce,
        codeChallenge,
      })
      return reply.redirect(url)
    })

    /* 2. Microsoft redirects the browser back here with ?code=&state= */
    app.get('/api/auth/oidc/callback', async (request, reply) => {
      const query = request.query as Record<string, string | undefined>
      const fail = (reason: string) =>
        reply.redirect(
          `${oidcConfig.frontendUrl}/login?error=${encodeURIComponent(reason)}`,
        )

      if (query.error) {
        return fail(query.error_description ?? query.error)
      }

      const rawCookie = request.cookies['sdip_oidc_state']
      reply.clearCookie('sdip_oidc_state', { path: '/api/auth/oidc' })

      if (!rawCookie) return fail('state_missing')

      let stored: { state: string; nonce: string; codeVerifier: string }
      try {
        stored = JSON.parse(rawCookie)
      } catch {
        return fail('state_corrupt')
      }

      if (!query.state || query.state !== stored.state) {
        return fail('state_mismatch')
      }
      if (!query.code) return fail('code_missing')

      let tokens
      try {
        tokens = await exchangeCodeForTokens(
          oidcConfig,
          query.code,
          stored.codeVerifier,
        )
      } catch (error) {
        request.log.error({ err: error }, 'OIDC token exchange failed')
        return fail('token_exchange_failed')
      }

      let identity
      try {
        identity = await verifyIdToken(
          oidcConfig,
          tokens.id_token,
          stored.nonce,
        )
      } catch (error) {
        request.log.error({ err: error }, 'OIDC ID token verification failed')
        return fail('invalid_id_token')
      }

      // 3. Resolve the user — linked subject → email match → create new.
      let row = await findUserByOAuthSubject('microsoft', identity.subject)

      if (!row) {
        const byEmail = await findUserByEmail(identity.email)
        if (byEmail) {
          await linkOAuthToUser(byEmail.id, 'microsoft', identity.subject)
          row = byEmail
        }
      }

      if (row && (row.is_active !== 1 || row.deleted_at !== null)) {
        return fail('account_disabled')
      }

      if (!row) {
        row = await createOidcUser({
          email: identity.email,
          firstName: identity.firstName,
          lastName: identity.lastName,
          provider: 'microsoft',
          subject: identity.subject,
        })
      }

      const user = publicUser(row)

      const accessToken = issueAccessToken({
        sub: user.id,
        email: user.email,
        role: user.role as any,
        firstName: user.firstName,
        lastName: user.lastName,
      })

      const { refreshToken, expiresAt } = await createSession(user.id, {
        userAgent: request.headers['user-agent'] ?? null,
        ip: request.ip ?? null,
      })

      await recordAudit({
        userId: user.id,
        action: 'auth.login.oidc',
        entityType: 'user',
        entityId: user.id,
        details: { email: user.email, role: user.role, provider: 'microsoft' },
      })

      const handoffCode = createHandoffCode({
        accessToken,
        refreshToken,
        expiresAt: expiresAt.toISOString(),
        user,
      })

      return reply.redirect(
        `${oidcConfig.frontendUrl}/auth/callback?code=${handoffCode}`,
      )
    })

    /* 3. Frontend POSTs the handoff code, gets the tokens. */
    app.post('/api/auth/oidc/exchange', async (request, reply) => {
      const body = request.body as { code?: string } | undefined
      if (!body?.code) {
        return reply.code(400).send({ error: 'code is required' })
      }
      const tokens = consumeHandoffCode(body.code)
      if (!tokens) {
        return reply.code(400).send({
          error: 'Invalid or expired handoff code',
        })
      }
      return { data: tokens }
    })
  }
}