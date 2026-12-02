import type { FastifyInstance } from 'fastify'
import { z } from 'zod'

import { authenticate } from '../../middleware/auth.js'
import {
  addDataset,
  getDatasets,
} from './dataset.service.js'

const createDatasetSchema = z.object({
  name: z.string().trim().min(1).max(120),
  description: z.string().trim().max(1000).nullable().optional(),
  expectedColumns: z.array(z.string().trim().min(1).max(120)).max(100).optional(),
}).strict()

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

      const parsed = createDatasetSchema.safeParse(request.body)
      if (!parsed.success) {
        return reply.code(400).send({ error: 'Invalid dataset configuration', details: parsed.error.flatten() })
      }

      try {
        const dataset = await addDataset(
          parsed.data.name,
          parsed.data.description ?? null,
          user.sub,
          [...new Set(parsed.data.expectedColumns ?? [])],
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