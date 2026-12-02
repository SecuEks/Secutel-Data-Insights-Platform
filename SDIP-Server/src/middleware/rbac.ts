import type { FastifyRequest, FastifyReply } from 'fastify'
import { userHasPermission, type Permission } from '../config/permissions.js'
import { db } from '../db/client.js'

export function requirePermission(permission: Permission) {
  return async (request: FastifyRequest, reply: FastifyReply) => {
    if (!request.user?.sub) {
      return reply.code(401).send({ error: 'Authentication required' })
    }

    // Fetch the user to get their current overrides from the DB
    const row = await db
      .prepare(`
        SELECT role, permissions_override, is_active, deleted_at
        FROM users
        WHERE id = ?
      `)
      .get(request.user.sub) as {
        role: string
        permissions_override: string | null
        is_active: number
        deleted_at: string | null
      } | undefined

    if (!row || row.is_active !== 1 || row.deleted_at !== null) {
      return reply.code(401).send({ error: 'User not found' })
    }

    const hasAccess = userHasPermission(row.role, row.permissions_override, permission)

    if (!hasAccess) {
      return reply.code(403).send({ 
        error: 'Forbidden', 
        detail: `You do not have the required permission: ${permission}` 
      })
    }
  }
}