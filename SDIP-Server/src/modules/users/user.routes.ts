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
import { db } from '../../db/client.js'
import { recordAudit } from '../audit/audit.service.js'
import {
  changeMyPassword,
  getMyProfile,
  readAvatarForUser,
  removeMyAvatar,
  setMyAvatar,
  updateMyProfile,
} from './user.profile.service.js'

function canAssignRole(actorRole: string, targetRole: string): boolean {
  const actor = actorRole.toUpperCase()
  const target = targetRole.toUpperCase()
  if (actor === 'SUPER_ADMIN') return true
  if (actor === 'ADMIN') {
    return ['SENIOR_SUPPORT', 'SERVICE_DESK', 'AGENT'].includes(target)
  }
  return false
}

function validatePermissionOverrides(
  actorRole: string,
  rawOverrides: string | undefined,
): string | null {
  if (!rawOverrides) return null

  let overrides: unknown
  try {
    overrides = JSON.parse(rawOverrides)
  } catch {
    return 'Permission overrides must be valid JSON'
  }

  if (!overrides || typeof overrides !== 'object' || Array.isArray(overrides)) {
    return 'Permission overrides must be a JSON object'
  }

  const knownPermissions = new Set(Object.values(PERMISSIONS))
  const entries = Object.entries(overrides)
  if (entries.some(([permission, value]) =>
    !knownPermissions.has(permission as (typeof PERMISSIONS)[keyof typeof PERMISSIONS]) ||
    typeof value !== 'boolean',
  )) {
    return 'Permission overrides contain an unknown permission or invalid value'
  }

  const privilegedPermissions = [
    PERMISSIONS.MANAGE_USERS,
    PERMISSIONS.MANAGE_SETTINGS,
  ]
  if (
    actorRole.toUpperCase() !== 'SUPER_ADMIN' &&
    entries.some(([permission, allowed]) =>
      allowed === true && privilegedPermissions.includes(
        permission as (typeof privilegedPermissions)[number],
      ),
    )
  ) {
    return 'Only a super admin can grant user or settings management permissions'
  }

  return null
}

export async function userRoutes(app: FastifyInstance) {
  const service = new UserService(userRepository)

  /* ------------------------------------------------------------------ */
  /* Self-service — /api/users/me/*                                      */
  /* ------------------------------------------------------------------ */

  app.get(
    '/api/users/me',
    { preHandler: [authenticate] },
    async (request, reply) => {
      const profile = await getMyProfile(request.user.sub)
      if (!profile) {
        return reply.code(404).send({ error: 'User not found' })
      }
      return { data: profile }
    },
  )

  app.patch(
    '/api/users/me',
    { preHandler: [authenticate] },
    async (request, reply) => {
      const body = request.body as {
        firstName?: string
        lastName?: string
      } | null

      const input: { firstName?: string; lastName?: string } = {}
      if (typeof body?.firstName === 'string') {
        const trimmed = body.firstName.trim()
        if (trimmed.length > 80) {
          return reply
            .code(400)
            .send({ error: 'First name is too long (max 80 characters)' })
        }
        input.firstName = trimmed
      }
      if (typeof body?.lastName === 'string') {
        const trimmed = body.lastName.trim()
        if (trimmed.length > 80) {
          return reply
            .code(400)
            .send({ error: 'Last name is too long (max 80 characters)' })
        }
        input.lastName = trimmed
      }

      if (Object.keys(input).length === 0) {
        return reply
          .code(400)
          .send({ error: 'Provide firstName and/or lastName' })
      }

      const updated = await updateMyProfile(request.user.sub, input)
      if (!updated) {
        return reply.code(404).send({ error: 'User not found' })
      }

      await recordAudit({
        userId: request.user.sub,
        action: 'user.profile.update',
        entityType: 'user',
        entityId: request.user.sub,
        details: { fields: Object.keys(input) },
      })

      return { data: updated }
    },
  )

  app.post(
    '/api/users/me/password',
    { preHandler: [authenticate] },
    async (request, reply) => {
      const body = request.body as {
        currentPassword?: string
        newPassword?: string
      } | null

      const currentPassword = body?.currentPassword
      const newPassword = body?.newPassword

      if (
        typeof currentPassword !== 'string' ||
        typeof newPassword !== 'string'
      ) {
        return reply.code(400).send({
          error: 'currentPassword and newPassword are required',
        })
      }
      if (newPassword.length < 8 || newPassword.length > 128) {
        return reply
          .code(400)
          .send({ error: 'New password must be 8–128 characters' })
      }

      const result = await changeMyPassword(request.user.sub, {
        currentPassword,
        newPassword,
      })

      if (!result.ok) {
        const messages: Record<string, string> = {
          user_not_found: 'User not found',
          no_password_set:
            'This account has no password set. Ask a super admin to reset it.',
          invalid_current_password: 'Current password is incorrect',
          same_password: 'New password must be different from current',
          update_failed: 'Could not update password',
        }
        const status =
          result.reason === 'invalid_current_password' ? 401 : 400

        return reply
          .code(status)
          .send({ error: messages[result.reason] ?? 'Could not update password' })
      }

      await recordAudit({
        userId: request.user.sub,
        action: 'user.password.change',
        entityType: 'user',
        entityId: request.user.sub,
        details: {},
      })

      return { data: { ok: true } }
    },
  )

  app.post(
    '/api/users/me/avatar',
    { preHandler: [authenticate] },
    async (request, reply) => {
      const part = await request.file()
      if (!part) {
        return reply.code(400).send({ error: 'No file uploaded' })
      }

      let buffer: Buffer
      try {
        buffer = await part.toBuffer()
      } catch (err) {
        return reply.code(400).send({
          error:
            err instanceof Error
              ? err.message
              : 'Could not read uploaded file',
        })
      }

      const result = await setMyAvatar(
        request.user.sub,
        buffer,
        part.mimetype,
      )

      if (!result.ok) {
        const messages: Record<string, string> = {
          not_an_image: 'File must be an image (JPEG, PNG, or WebP)',
          too_large: 'Image is too large (max 5 MB)',
          invalid_image: 'Could not process this image',
        }
        return reply
          .code(400)
          .send({ error: messages[result.reason] ?? 'Upload failed' })
      }

      await recordAudit({
        userId: request.user.sub,
        action: 'user.avatar.update',
        entityType: 'user',
        entityId: request.user.sub,
        details: {},
      })

      return { data: { ok: true, avatarUrl: `/api/users/${request.user.sub}/avatar` } }
    },
  )

  app.delete(
    '/api/users/me/avatar',
    { preHandler: [authenticate] },
    async (request) => {
      await removeMyAvatar(request.user.sub)

      await recordAudit({
        userId: request.user.sub,
        action: 'user.avatar.remove',
        entityType: 'user',
        entityId: request.user.sub,
        details: {},
      })

      return { data: { ok: true } }
    },
  )

  /* Serve any user's avatar. */
  app.get(
    '/api/users/:id/avatar',
    { preHandler: [authenticate] },
    async (request, reply) => {
      const { id } = request.params as { id: string }

      const avatar = await readAvatarForUser(id)
      if (!avatar) {
        return reply.code(404).send({ error: 'No avatar for this user' })
      }

      return reply
        .header('Content-Type', 'image/jpeg')
        .header('Cache-Control', 'private, max-age=300')
        .send(avatar.buffer)
    },
  )

  /* ------------------------------------------------------------------ */
  /* Admin-only CRUD — /api/users/*                                      */
  /* ------------------------------------------------------------------ */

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

      const actor = await db
        .prepare('SELECT role FROM users WHERE id = ?')
        .get(request.user.sub) as { role: string } | undefined
      if (!actor || !canAssignRole(actor.role, result.data.role)) {
        return reply.code(403).send({ error: 'You cannot assign this role' })
      }
      const overrideError = validatePermissionOverrides(
        actor.role,
        result.data.permissions_override,
      )
      if (overrideError) return reply.code(400).send({ error: overrideError })

      try {
        const { user, temporaryPassword } = await service.createUser(result.data)

        await recordAudit({
          userId: request.user?.sub ?? null,
          action: 'user.create',
          entityType: 'user',
          entityId: user.id,
          details: {
            email: user.email,
            role: user.role,
          },
        })

        return reply.code(201).send({
          data: { user, temporaryPassword },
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

      const actor = await db
        .prepare('SELECT role FROM users WHERE id = ?')
        .get(request.user.sub) as { role: string } | undefined
      if (!actor || !canAssignRole(actor.role, result.data.role)) {
        return reply.code(403).send({ error: 'You cannot assign this role' })
      }
      const overrideError = validatePermissionOverrides(
        actor.role,
        result.data.permissions_override,
      )
      if (overrideError) return reply.code(400).send({ error: overrideError })

      try {
        const user = await service.updateUserRole(
          id,
          result.data,
        )

        await recordAudit({
          userId: request.user?.sub ?? null,
          action: 'user.role_change',
          entityType: 'user',
          entityId: user.id,
          details: {
            email: user.email,
            newRole: user.role,
          },
        })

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

        await recordAudit({
          userId: request.user?.sub ?? null,
          action: 'user.delete',
          entityType: 'user',
          entityId: user.id,
          details: {
            email: user.email,
            role: user.role,
            reason: result.data.reason,
          },
        })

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

        await recordAudit({
          userId: request.user?.sub ?? null,
          action: 'user.reinstate',
          entityType: 'user',
          entityId: user.id,
          details: {
            email: user.email,
            role: user.role,
          },
        })
        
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

  /* ------------------------------------------------------------------ */
  /* NEW: Admin Reset Password                                          */
  /* ------------------------------------------------------------------ */
  app.post(
    '/api/users/:id/reset-password',
    {
      preHandler: [
        authenticate,
        requirePermission(PERMISSIONS.MANAGE_USERS),
      ],
    },
    async (request, reply) => {
      const { id } = request.params as { id: string }

      try {
        const temporaryPassword = await service.resetUserPassword(id)

        await recordAudit({
          userId: request.user?.sub ?? null,
          action: 'user.password_reset',
          entityType: 'user',
          entityId: id,
          details: { method: 'admin_reset' },
        })

        return { data: { ok: true, temporaryPassword } }
      } catch (error) {
        return reply.code(400).send({
          error: error instanceof Error ? error.message : 'Reset failed',
        })
      }
    },
  )
}