import type { FastifyReply, FastifyRequest } from 'fastify'
import jwt from 'jsonwebtoken'
import type { JwtPayload } from '../modules/auth/auth.types.js'
import type { UserRole } from '../modules/users/user.types.js'

declare module 'fastify' {
  interface FastifyRequest {
    user: JwtPayload
  }
}

/**
 * LOCAL DEVELOPMENT AUTH ONLY
 *
 * This allows us to run and test SDIP locally without requiring
 * OAuth/OIDC, MFA, PostgreSQL, or a persistent user store.
 *
 * DO NOT enable this mode in production.
 */
const DEV_AUTH_TOKEN = 'sdip-local-dev-token'

const DEV_USER: JwtPayload = {
  sub: 'sdip-local-super-admin',
  email: 'xolile@secutel.co.za',
  role: 'SUPER_ADMIN' as UserRole,
  firstName: 'Xolile',
  lastName: 'Nxiweni',
}

function getJwtSecret(): string {
  const secret = process.env.JWT_SECRET

  if (!secret) {
    throw new Error('JWT_SECRET is not configured')
  }

  return secret
}

export async function authenticate(
  request: FastifyRequest,
  reply: FastifyReply,
) {
  const authHeader = request.headers.authorization

  if (!authHeader?.startsWith('Bearer ')) {
    return reply.code(401).send({
      error: 'Authentication required',
    })
  }

  const token = authHeader.substring('Bearer '.length)

  // ------------------------------------------------------------
  // LOCAL DEVELOPMENT BYPASS
  // ------------------------------------------------------------
  if (
    process.env.NODE_ENV !== 'production' &&
    token === DEV_AUTH_TOKEN
  ) {
    request.user = DEV_USER
    return
  }

  // ------------------------------------------------------------
  // NORMAL JWT AUTHENTICATION
  // ------------------------------------------------------------
  try {
    const payload = jwt.verify(
      token,
      getJwtSecret(),
    ) as jwt.JwtPayload

    if (
      typeof payload.sub !== 'string' ||
      typeof payload.email !== 'string' ||
      typeof payload.role !== 'string'
    ) {
      return reply.code(401).send({
        error: 'Invalid authentication token',
      })
    }

    request.user = {
      sub: payload.sub,
      email: payload.email,
      role: payload.role as UserRole,
      firstName: String(payload.firstName ?? ''),
      lastName: String(payload.lastName ?? ''),
    }
  } catch {
    return reply.code(401).send({
      error: 'Invalid or expired authentication token',
    })
  }
}