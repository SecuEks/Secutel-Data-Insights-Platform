import type { FastifyReply, FastifyRequest } from 'fastify'
import {
  roleHasPermission,
  type Permission,
} from '../config/permissions.js'

export function requirePermission(permission: Permission) {
  return async (
    request: FastifyRequest,
    reply: FastifyReply,
  ) => {
    if (!request.user) {
      return reply.code(401).send({
        error: 'Authentication required',
      })
    }

    const allowed = roleHasPermission(
      request.user.role,
      permission,
    )

    if (!allowed) {
      return reply.code(403).send({
        error: 'Insufficient permissions',
        requiredPermission: permission,
      })
    }
  }
}

export function requireRole(
  ...roles: Array<'SUPER_ADMIN' | 'ADMIN' | 'AGENT'>
) {
  return async (
    request: FastifyRequest,
    reply: FastifyReply,
  ) => {
    if (!request.user) {
      return reply.code(401).send({
        error: 'Authentication required',
      })
    }

    if (!roles.includes(request.user.role)) {
      return reply.code(403).send({
        error: 'Insufficient role permissions',
      })
    }
  }
}