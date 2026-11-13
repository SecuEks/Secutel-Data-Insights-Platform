import { createHash, randomBytes } from 'node:crypto'
import { createRemoteJWKSet, jwtVerify } from 'jose'

const MS_AUTHORITY = 'https://login.microsoftonline.com'
const MS_SCOPES = ['openid', 'profile', 'email', 'offline_access', 'User.Read']

export type OidcConfig = {
  clientId: string
  tenantId: string
  clientSecret: string
  redirectUri: string
  frontendUrl: string
}

/**
 * Returns the OIDC config if all required env vars are set, otherwise null.
 * Callers use this to decide whether to register the OIDC routes at all.
 */
export function getOidcConfig(): OidcConfig | null {
  const clientId = process.env.AZURE_CLIENT_ID?.trim()
  const tenantId = process.env.AZURE_TENANT_ID?.trim()
  const clientSecret = process.env.AZURE_CLIENT_SECRET?.trim()
  const redirectUri = process.env.AZURE_REDIRECT_URI?.trim()
  const frontendUrl =
    process.env.FRONTEND_URL?.trim() ?? 'http://localhost:5173'

  if (!clientId || !tenantId || !clientSecret || !redirectUri) return null

  return { clientId, tenantId, clientSecret, redirectUri, frontendUrl }
}

export function generateState(): string {
  return randomBytes(16).toString('hex')
}

export function generateNonce(): string {
  return randomBytes(16).toString('hex')
}

/** PKCE: verifier + S256 challenge, RFC 7636. */
export function generatePkce(): {
  codeVerifier: string
  codeChallenge: string
} {
  const codeVerifier = randomBytes(32).toString('base64url')
  const codeChallenge = createHash('sha256')
    .update(codeVerifier)
    .digest('base64url')
  return { codeVerifier, codeChallenge }
}

export function buildAuthorizeUrl(
  config: OidcConfig,
  params: { state: string; nonce: string; codeChallenge: string },
): string {
  const search = new URLSearchParams({
    client_id: config.clientId,
    response_type: 'code',
    redirect_uri: config.redirectUri,
    response_mode: 'query',
    scope: MS_SCOPES.join(' '),
    state: params.state,
    nonce: params.nonce,
    code_challenge: params.codeChallenge,
    code_challenge_method: 'S256',
  })
  return `${MS_AUTHORITY}/${config.tenantId}/oauth2/v2.0/authorize?${search.toString()}`
}

export type TokenResponse = {
  id_token: string
  access_token: string
  token_type: string
  expires_in: number
}

export async function exchangeCodeForTokens(
  config: OidcConfig,
  code: string,
  codeVerifier: string,
): Promise<TokenResponse> {
  const body = new URLSearchParams({
    client_id: config.clientId,
    client_secret: config.clientSecret,
    code,
    redirect_uri: config.redirectUri,
    grant_type: 'authorization_code',
    code_verifier: codeVerifier,
    scope: MS_SCOPES.join(' '),
  })

  const response = await fetch(
    `${MS_AUTHORITY}/${config.tenantId}/oauth2/v2.0/token`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body,
    },
  )

  if (!response.ok) {
    const text = await response.text().catch(() => '')
    throw new Error(`Token exchange failed: ${response.status} ${text}`)
  }

  return (await response.json()) as TokenResponse
}

// JWKS is cached per-tenant. jose refreshes it automatically when it sees
// an unknown `kid`, so this survives Microsoft key rotation.
let cachedJwks: ReturnType<typeof createRemoteJWKSet> | null = null
let cachedTenantId: string | null = null

function getJwks(tenantId: string) {
  if (cachedJwks && cachedTenantId === tenantId) return cachedJwks
  cachedJwks = createRemoteJWKSet(
    new URL(`${MS_AUTHORITY}/${tenantId}/discovery/v2.0/keys`),
  )
  cachedTenantId = tenantId
  return cachedJwks
}

export type OidcIdentity = {
  subject: string
  email: string
  firstName: string
  lastName: string
}

export async function verifyIdToken(
  config: OidcConfig,
  idToken: string,
  expectedNonce: string,
): Promise<OidcIdentity> {
  const { payload } = await jwtVerify(idToken, getJwks(config.tenantId), {
    issuer: `${MS_AUTHORITY}/${config.tenantId}/v2.0`,
    audience: config.clientId,
  })

  if (expectedNonce && payload.nonce !== expectedNonce) {
    throw new Error('ID token nonce mismatch — possible replay')
  }

  const email = String(
    payload.email ?? payload.preferred_username ?? '',
  )
    .trim()
    .toLowerCase()

  if (!email) throw new Error('ID token contains no email claim')

  const subject = String(payload.sub ?? '').trim()
  if (!subject) throw new Error('ID token contains no subject')

  return {
    subject,
    email,
    firstName: String(payload.given_name ?? '').trim(),
    lastName: String(payload.family_name ?? '').trim(),
  }
}