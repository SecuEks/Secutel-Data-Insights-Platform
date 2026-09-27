import type { FastifyInstance } from 'fastify'
import { z } from 'zod'
import jwt from 'jsonwebtoken'
import { authenticate } from '../../middleware/auth.js'

const loginSchema = z.object({
  email: z.string().trim().toLowerCase().email(),
})

const DEV_USER = {
  id: 'sdip-local-super-admin',
  email: 'xolile@secutel.co.za',
  firstName: 'Xolile',
  lastName: 'Nxiweni',
  role: 'SUPER_ADMIN' as const,
}

const DEV_AUTH_TOKEN = 'sdip-local-dev-token'

export async function authRoutes(app: FastifyInstance) {
  // ------------------------------------------------------------
  // CURRENT USER
  // ------------------------------------------------------------
  app.get(
    '/api/auth/me',
    {
      preHandler: authenticate,
    },
    async (_request, reply) => {
      if (process.env.NODE_ENV !== 'production') {
        return {
          data: DEV_USER,
        }
      }

      return reply.code(401).send({
        error: 'Authentication required',
      })
    },
  )

  // ------------------------------------------------------------
  // LOCAL DEVELOPMENT LOGIN
  // ------------------------------------------------------------
  //
  // This is intentionally temporary.
  //
  // Production authentication will eventually use:
  // Microsoft OAuth/OIDC + MFA/OTP + @secutel.co.za restriction.
  //
  // ------------------------------------------------------------
  app.post('/api/auth/dev-login', async (request, reply) => {
    if (process.env.NODE_ENV === 'production') {
      return reply.code(404).send({
        error: 'Not found',
      })
    }

    const result = loginSchema.safeParse(request.body)

    if (!result.success) {
      return reply.code(400).send({
        error: 'Valid email is required',
      })
    }

    if (result.data.email !== DEV_USER.email) {
      return reply.code(401).send({
        error: 'Development login is only available for the configured local user',
      })
    }

    return {
      data: {
        accessToken: DEV_AUTH_TOKEN,
        tokenType: 'Bearer',
        expiresIn: 'local-development',
        user: DEV_USER,
      },
    }
  })
}