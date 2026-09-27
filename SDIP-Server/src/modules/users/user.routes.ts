import type { FastifyInstance } from 'fastify'
import {
  PERMISSIONS,
} from '../../config/permissions.js'
import { authenticate } from '../../middleware/auth.js'
import { requirePermission } from '../../middleware/rbac.js'
import {
  createUserSchema,
  deleteUserSchema,
  updateUserRoleSchema,
} from './user.schemas.js'
import { userRepository } from './user.repository.js'
import { UserService } from './user.service.js'

export async function userRoutes(app: FastifyInstance) {
  const service = new UserService(userRepository)

  app.get(
    '/api/users',
    {
      preHandler: [
        authenticate,
        requirePermission(PERMISSIONS.MANAGE_USERS),
      ],
    },
    async (request) => {
      const query = request.query as {
        includeDeleted?: string
      }

      return {
        data: await service.listUsers(
          query.includeDeleted === 'true',
        ),
      }
    },
  )

  app.get(
    '/api/users/:id',
    {
      preHandler: [
        authenticate,
        requirePermission(PERMISSIONS.MANAGE_USERS),
      ],
    },
    async (request, reply) => {
      const { id } = request.params as { id: string }

      const user = await service.getUser(id)

      if (!user) {
        return reply.code(404).send({
          error: 'User not found',
        })
      }

      return {
        data: user,
      }
    },
  )

  app.post(
    '/api/users',
    {
      preHandler: [
        authenticate,
        requirePermission(PERMISSIONS.MANAGE_USERS),
      ],
    },
    async (request, reply) => {
      const result = createUserSchema.safeParse(request.body)

      if (!result.success) {
        return reply.code(400).send({
          error: 'Validation failed',
          details: result.error.flatten(),
        })
      }

      try {
        const user = await service.createUser(result.data)

        return reply.code(201).send({
          data: user,
        })
      } catch (error) {
        return reply.code(409).send({
          error:
            error instanceof Error
              ? error.message
              : 'Unable to create user',
        })
      }
    },
  )

  app.patch(
    '/api/users/:id/role',
    {
      preHandler: [
        authenticate,
        requirePermission(PERMISSIONS.MANAGE_USERS),
      ],
    },
    async (request, reply) => {
      const { id } = request.params as { id: string }

      const result = updateUserRoleSchema.safeParse(request.body)

      if (!result.success) {
        return reply.code(400).send({
          error: 'Validation failed',
          details: result.error.flatten(),
        })
      }

      try {
        const user = await service.updateUserRole(
          id,
          result.data,
        )

        return {
          data: user,
        }
      } catch (error) {
        return reply.code(400).send({
          error:
            error instanceof Error
              ? error.message
              : 'Unable to update role',
        })
      }
    },
  )

  app.delete(
    '/api/users/:id',
    {
      preHandler: [
        authenticate,
        requirePermission(PERMISSIONS.MANAGE_USERS),
      ],
    },
    async (request, reply) => {
      const { id } = request.params as { id: string }

      const result = deleteUserSchema.safeParse(request.body)

      if (!result.success) {
        return reply.code(400).send({
          error: 'A deletion reason is required',
          details: result.error.flatten(),
        })
      }

      try {
        const user = await service.deleteUser(
          id,
          result.data.reason,
        )

        return {
          data: user,
        }
      } catch (error) {
        return reply.code(400).send({
          error:
            error instanceof Error
              ? error.message
              : 'Unable to delete user',
        })
      }
    },
  )

  app.post(
    '/api/users/:id/reinstate',
    {
      preHandler: [
        authenticate,
        requirePermission(PERMISSIONS.MANAGE_USERS),
      ],
    },
    async (request, reply) => {
      const { id } = request.params as { id: string }

      try {
        const user = await service.reinstateUser(id)

        return {
          data: user,
        }
      } catch (error) {
        return reply.code(400).send({
          error:
            error instanceof Error
              ? error.message
              : 'Unable to reinstate user',
        })
      }
    },
  )
}