import type { FastifyInstance } from 'fastify'

import { authenticate } from '../../middleware/auth.js'
import {
  addDataset,
  getDatasets,
} from './dataset.service.js'

export async function datasetRoutes(app: FastifyInstance) {
  app.get(
    '/api/datasets',
    {
      preHandler: [authenticate],
    },
    async () => {
      return {
        data: await getDatasets(),
      }
    },
  )

  app.post(
    '/api/datasets',
    {
      preHandler: [authenticate],
    },
    async (request, reply) => {
      const user = request.user

      if (!user?.sub) {
        return reply.code(401).send({
          error: 'Authenticated user is required',
        })
      }

      const body =
        request.body && typeof request.body === 'object'
          ? request.body as {
              name?: string
              description?: string
            }
          : {}

      try {
        const dataset = await addDataset(
          body.name ?? '',
          body.description ?? null,
          user.sub,
        )

        return reply.code(201).send({
          data: dataset,
        })
      } catch (error) {
        const message =
          error instanceof Error
            ? error.message
            : 'Failed to create dataset'

        return reply.code(400).send({
          error: message,
        })
      }
    },
  )
}