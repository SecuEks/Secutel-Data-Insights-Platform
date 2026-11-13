import { randomBytes } from 'node:crypto'

export type HandoffTokens = {
  accessToken: string
  refreshToken: string
  expiresAt: string
  user: {
    id: string
    email: string
    firstName: string
    lastName: string
    role: string
  }
}

const HANDOFF_TTL_MS = 60_000
const store = new Map<string, { tokens: HandoffTokens; expiresAt: number }>()

export function createHandoffCode(tokens: HandoffTokens): string {
  const code = randomBytes(32).toString('hex')
  store.set(code, { tokens, expiresAt: Date.now() + HANDOFF_TTL_MS })
  return code
}

/** Single-use: the entry is deleted whether or not it's expired. */
export function consumeHandoffCode(code: string): HandoffTokens | null {
  const entry = store.get(code)
  if (!entry) return null
  store.delete(code)
  if (entry.expiresAt < Date.now()) return null
  return entry.tokens
}

// Opportunistic sweep so the map doesn't leak if users abandon the flow.
setInterval(() => {
  const now = Date.now()
  for (const [code, entry] of store.entries()) {
    if (entry.expiresAt < now) store.delete(code)
  }
}, 30_000).unref()