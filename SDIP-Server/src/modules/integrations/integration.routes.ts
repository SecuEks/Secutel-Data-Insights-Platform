import type { FastifyInstance } from 'fastify'

import { authenticate } from '../../middleware/auth.js'

export async function ingestionRoutes(
  app: FastifyInstance,
) {
  app.post(
    '/api/data/analyze',
    {
      preHandler: [authenticate],
    },
    async (request, reply) => {
      request.log.info(
        'SDIP TEST: route handler started',
      )

      try {
        const parts = request.parts()

        request.log.info(
          'SDIP TEST: multipart iterator created',
        )

        let fileCount = 0

        for await (const part of parts) {
          request.log.info(
            {
              type: part.type,
            },
            'SDIP TEST: multipart part received',
          )

          if (part.type === 'file') {
            fileCount += 1

            request.log.info(
              {
                filename: part.filename,
              },
              'SDIP TEST: consuming file stream',
            )

            for await (const _chunk of part.file) {
              // Consume the stream.
            }

            request.log.info(
              {
                filename: part.filename,
              },
              'SDIP TEST: file stream consumed',
            )
          }
        }

        request.log.info(
          {
            fileCount,
          },
          'SDIP TEST: multipart completed',
        )

        return reply.send({
          data: {
            ok: true,
            fileCount,
          },
        })
      } catch (error) {
        request.log.error(
          {
            error,
          },
          'SDIP TEST: multipart failed',
        )

        return reply.code(400).send({
          error:
            error instanceof Error
              ? error.message
              : 'Multipart test failed',
        })
      }
    },
  )
}