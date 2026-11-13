import type { FastifyInstance } from 'fastify'

import { authenticate } from '../../middleware/auth.js'
import { auditService } from './audit.service.js'
import { PERMISSIONS } from '../../config/permissions.js'
import { requirePermission } from '../../middleware/rbac.js'


export async function auditRoutes(app: FastifyInstance) {
  app.get(
    '/api/audit',
    { preHandler: [authenticate, requirePermission(PERMISSIONS.VIEW_AUDIT)] },
    async (request, reply) => {
      try {
        const query = request.query as {
          userId?: string
          action?: string
          entityType?: string
          from?: string
          to?: string
          limit?: string
        }

                const filters: {
          userId?: string
          action?: string
          entityType?: string
          from?: string
          to?: string
          limit: number
        } = { limit: query.limit ? Number(query.limit) : 100 }

        if (query.userId) filters.userId = query.userId
        if (query.action) filters.action = query.action
        if (query.entityType) filters.entityType = query.entityType
        if (query.from) filters.from = query.from
        if (query.to) filters.to = query.to

        const logs = await auditService.list(filters)

        return reply.send({ data: logs })
      } catch (error) {
        request.log.error({ error }, 'Failed to list audit logs')
        const message =
          error instanceof Error
            ? error.message
            : 'Failed to list audit logs'
        return reply.code(500).send({ error: message })
      }
    },
  )

  app.get(
    '/api/audit/actions',
    { preHandler: [authenticate, requirePermission(PERMISSIONS.VIEW_AUDIT)] },
    async (_request, reply) => {
      try {
        const actions = await auditService.distinctActions()
        return reply.send({ data: actions })
      } catch (error) {
        const message =
          error instanceof Error
            ? error.message
            : 'Failed to list audit actions'
        return reply.code(500).send({ error: message })
      }
    },
  )
}