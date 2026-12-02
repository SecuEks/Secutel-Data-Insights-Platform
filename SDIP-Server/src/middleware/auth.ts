// import type { FastifyReply, FastifyRequest } from 'fastify'
// import jwt from 'jsonwebtoken'

// import { db } from '../db/client.js'
// import type { JwtPayload } from '../modules/auth/auth.types.js'
// import type { UserRole } from '../modules/users/user.types.js'

// declare module 'fastify' {
//   interface FastifyRequest {
//     user: JwtPayload
//   }
// }

// // Legacy token — still accepted so the smoke test and existing
// // localStorage sessions keep working. Maps to the seeded super admin.
// const LEGACY_DEV_TOKEN = 'sdip-local-dev-token'
// const LEGACY_USER_ID = 'sdip-local-super-admin'

// // Per-user dev token: "sdip-local-dev-<userId>"
// const DEV_TOKEN_PREFIX = 'sdip-local-dev-'

// type UserRow = {
//   id: string
//   email: string
//   first_name: string | null
//   last_name: string | null
//   role: string
//   is_active: number
//   deleted_at: string | null
// }

// function userFromDb(id: string): JwtPayload | null {
//   const row = db
//     .prepare(`
//       SELECT id, email, first_name, last_name, role, is_active, deleted_at
//       FROM users
//       WHERE id = ?
//     `)
//     .get(id) as UserRow | undefined

//   if (!row) return null
//   if (row.is_active !== 1) return null
//   if (row.deleted_at !== null) return null

//   return {
//     sub: row.id,
//     email: row.email,
//     role: row.role as UserRole,
//     firstName: row.first_name ?? '',
//     lastName: row.last_name ?? '',
//   }
// }

// function getJwtSecret(): string {
//   const secret = process.env.JWT_SECRET
//   if (!secret) throw new Error('JWT_SECRET is not configured')
//   return secret
// }

// export async function authenticate(
//   request: FastifyRequest,
//   reply: FastifyReply,
// ) {
//   const authHeader = request.headers.authorization

//   if (!authHeader?.startsWith('Bearer ')) {
//     return reply.code(401).send({ error: 'Authentication required' })
//   }

//   const token = authHeader.substring('Bearer '.length)
//   const isDev = process.env.NODE_ENV !== 'production'

//   // ------------------------------------------------------------------
//   // LOCAL DEVELOPMENT — legacy single-user token
//   // ------------------------------------------------------------------
//   if (isDev && token === LEGACY_DEV_TOKEN) {
//     const user = userFromDb(LEGACY_USER_ID)
//     if (!user) {
//       return reply.code(401).send({
//         error: 'Development user not found. Run the seed script.',
//       })
//     }
//     request.user = user
//     return
//   }

//   // ------------------------------------------------------------------
//   // LOCAL DEVELOPMENT — per-user token
//   // ------------------------------------------------------------------
//   if (isDev && token.startsWith(DEV_TOKEN_PREFIX)) {
//     const userId = token.substring(DEV_TOKEN_PREFIX.length)
//     const user = userFromDb(userId)
//     if (!user) {
//       return reply.code(401).send({
//         error: 'Unknown, inactive, or removed user',
//       })
//     }
//     request.user = user
//     return
//   }

//   // ------------------------------------------------------------------
//   // NORMAL JWT AUTHENTICATION
//   // ------------------------------------------------------------------
//   try {
//     const payload = jwt.verify(token, getJwtSecret()) as jwt.JwtPayload

//     if (
//       typeof payload.sub !== 'string' ||
//       typeof payload.email !== 'string' ||
//       typeof payload.role !== 'string'
//     ) {
//       return reply.code(401).send({ error: 'Invalid authentication token' })
//     }

//     request.user = {
//       sub: payload.sub,
//       email: payload.email,
//       role: payload.role as UserRole,
//       firstName: String(payload.firstName ?? ''),
//       lastName: String(payload.lastName ?? ''),
//     }
//   } catch {
//     return reply.code(401).send({
//       error: 'Invalid or expired authentication token',
//     })
//   }
// }

import type { FastifyReply, FastifyRequest } from 'fastify'
import jwt from 'jsonwebtoken'

import type { JwtPayload } from '../modules/auth/auth.types.js'
import type { UserRole } from '../modules/users/user.types.js'
import { db } from '../db/client.js'

declare module 'fastify' {
  interface FastifyRequest {
    user: JwtPayload
  }
}

function getJwtSecret(): string {
  const secret = process.env.JWT_SECRET
  if (!secret) throw new Error('JWT_SECRET is not configured')
  return secret
}

export async function authenticate(
  request: FastifyRequest,
  reply: FastifyReply,
) {
  const authHeader = request.headers.authorization

  if (!authHeader?.startsWith('Bearer ')) {
    return reply.code(401).send({ error: 'Authentication required' })
  }

  const token = authHeader.substring('Bearer '.length)

  try {
    const payload = jwt.verify(token, getJwtSecret()) as jwt.JwtPayload

    if (
      typeof payload.sub !== 'string' ||
      typeof payload.email !== 'string' ||
      typeof payload.role !== 'string'
    ) {
      return reply.code(401).send({ error: 'Invalid authentication token' })
    }

    const user = await db.prepare(`
      SELECT id, email, first_name, last_name, role, is_active, deleted_at
      FROM users
      WHERE id = ?
    `).get(payload.sub) as {
      id: string
      email: string
      first_name: string | null
      last_name: string | null
      role: string
      is_active: number
      deleted_at: string | null
    } | undefined

    if (!user || user.is_active !== 1 || user.deleted_at !== null) {
      return reply.code(401).send({ error: 'Unknown, inactive, or removed user' })
    }

    request.user = {
      sub: user.id,
      email: user.email,
      role: user.role as UserRole,
      firstName: user.first_name ?? '',
      lastName: user.last_name ?? '',
    }
  } catch {
    return reply.code(401).send({
      error: 'Invalid or expired authentication token',
    })
  }
}