import type { FastifyInstance } from 'fastify'

import { authenticate } from '../../middleware/auth.js'
import { getDashboardData } from './dashboard.service.js'
import type { DashboardFilters } from './dashboard.types.js'

export async function dashboardRoutes(app: FastifyInstance) {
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

      const data = getDashboardData(body)

      return { data }
    },
  )
}