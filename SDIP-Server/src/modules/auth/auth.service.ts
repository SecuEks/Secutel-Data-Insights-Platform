import { randomBytes, randomUUID } from 'node:crypto'
import bcrypt from 'bcryptjs'
import jwt from 'jsonwebtoken'

import { db } from '../../db/client.js'
import type { JwtPayload } from './auth.types.js'

// ---------------------------------------------------------------------------
// Configuration
// ---------------------------------------------------------------------------

const ACCESS_TOKEN_TTL = '30m'
const REFRESH_TOKEN_DAYS = 14
const BCRYPT_ROUNDS = 10

// ---------------------------------------------------------------------------
// Password hashing
// ---------------------------------------------------------------------------

export async function hashPassword(password: string): Promise<string> {
  return bcrypt.hash(password, BCRYPT_ROUNDS)
}

export async function verifyPassword(
  password: string,
  hash: string,
): Promise<boolean> {
  return bcrypt.compare(password, hash)
}

// ---------------------------------------------------------------------------
// Access token (JWT, 30 min)
// ---------------------------------------------------------------------------

function getJwtSecret(): string {
  const secret = process.env.JWT_SECRET
  if (!secret) throw new Error('JWT_SECRET is not configured')
  return secret
}

export function issueAccessToken(payload: JwtPayload): string {
  return jwt.sign(
    {
      sub: payload.sub,
      email: payload.email,
      role: payload.role,
      firstName: payload.firstName,
      lastName: payload.lastName,
    },
    getJwtSecret(),
    { expiresIn: ACCESS_TOKEN_TTL },
  )
}

// ---------------------------------------------------------------------------
// Refresh token (opaque, 14 days)
// ---------------------------------------------------------------------------

export function generateRefreshToken(): string {
  return randomBytes(64).toString('hex')
}

export function computeRefreshExpiry(): Date {
  const now = new Date()
  return new Date(now.getTime() + REFRESH_TOKEN_DAYS * 24 * 60 * 60 * 1000)
}

// ---------------------------------------------------------------------------
// Session lifecycle
// ---------------------------------------------------------------------------

export type SessionRow = {
  id: string
  user_id: string
  refresh_token: string
  expires_at: string
  revoked_at: string | null
}

export async function createSession(
  userId: string,
  meta: { userAgent?: string | null; ip?: string | null },
): Promise<{ refreshToken: string; expiresAt: Date }> {
  const id = randomUUID()
  const refreshToken = generateRefreshToken()
  const now = new Date().toISOString()
  const expiresAt = computeRefreshExpiry()

  await db.prepare(`
    INSERT INTO user_sessions
      (id, user_id, refresh_token, user_agent, ip_address,
       created_at, last_used_at, expires_at)
    VALUES
      (@id, @userId, @refreshToken, @userAgent, @ip,
       @createdAt, @createdAt, @expiresAt)
  `).run({
    id,
    userId,
    refreshToken,
    userAgent: meta.userAgent ?? null,
    ip: meta.ip ?? null,
    createdAt: now,
    expiresAt: expiresAt.toISOString(),
  })

  return { refreshToken, expiresAt }
}

export async function findSession(
  refreshToken: string,
): Promise<SessionRow | null> {
  const row = await db
    .prepare(`
      SELECT id, user_id, refresh_token, expires_at, revoked_at
      FROM user_sessions
      WHERE refresh_token = ?
    `)
    .get(refreshToken) as SessionRow | undefined

  return row ?? null
}

export async function touchSession(id: string): Promise<void> {
  await db.prepare(
    `UPDATE user_sessions SET last_used_at = ? WHERE id = ?`,
  ).run(new Date().toISOString(), id)
}

export async function revokeSession(refreshToken: string): Promise<boolean> {
  const result = await db
    .prepare(`
      UPDATE user_sessions
      SET revoked_at = ?
      WHERE refresh_token = ? AND revoked_at IS NULL
    `)
    .run(new Date().toISOString(), refreshToken)

  return result.changes > 0
}

export async function revokeAllUserSessions(userId: string): Promise<number> {
  const result = await db
    .prepare(`
      UPDATE user_sessions
      SET revoked_at = ?
      WHERE user_id = ? AND revoked_at IS NULL
    `)
    .run(new Date().toISOString(), userId)

  return result.changes
}