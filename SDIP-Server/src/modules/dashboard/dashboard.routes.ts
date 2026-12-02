import type { FastifyInstance } from 'fastify'

import { authenticate } from '../../middleware/auth.js'
import { requirePermission } from '../../middleware/rbac.js'
import { PERMISSIONS } from '../../config/permissions.js'
import { getDashboardData } from './dashboard.service.js'
import { getInactivePrioritySites } from './report-trends.service.js'
import type { DashboardFilters } from './dashboard.types.js'

export async function dashboardRoutes(app: FastifyInstance) {
  app.get(
    '/api/dashboard/inactive-priority-sites',
    {
      preHandler: [authenticate, requirePermission(PERMISSIONS.VIEW_REPORTS)],
    },
    async () => ({ data: await getInactivePrioritySites() }),
  )

  app.post(
    '/api/dashboard',
    {
      preHandler: [authenticate],
    },
    async (request) => {
      const body =
        request.body && typeof request.body === 'object'
          ? (request.body as DashboardFilters)
          : {}

      const data = await getDashboardData(body)

      return { data }
    },
  )
}