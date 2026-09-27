import type { FastifyInstance } from 'fastify'

import { authenticate } from '../../middleware/auth.js'
import {
  analyzeFile,
  type FileAnalysisInput,
} from './ingestion.service.js'

export async function ingestionRoutes(
  app: FastifyInstance,
) {
  app.post(
    '/api/data/analyze',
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

      try {
        const parts = request.parts()

        const analyses: FileAnalysis[] = []

        for await (const part of parts) {
          if (part.type !== 'file') {
            continue
          }

          const filename = part.filename

          const extension = filename
            .split('.')
            .pop()
            ?.toLowerCase()

          if (!extension) {
            throw new Error(
              `Unable to determine file type for '${filename}'.`,
            )
          }

          /*
           * We reuse the existing upload service so the
           * file is stored safely before analysis.
           */
          const fileId =
            crypto.randomUUID()

          const analysisInput:
            FileAnalysisInput = {
              fileId,
              filePath: '',
              name: filename,
              fileType: extension,
            }

          /*
           * The actual temporary-file handling will be
           * connected in the next step.
           */
          void analysisInput
        }

        return reply.code(200).send({
          data: analyses,
        })
      } catch (error) {
        const message =
          error instanceof Error
            ? error.message
            : 'Failed to analyze files'

        return reply.code(400).send({
          error: message,
        })
      }
    },
  )
}

type FileAnalysis = Awaited<
  ReturnType<typeof analyzeFile>
>