import { randomUUID } from 'node:crypto'
import { open, unlink } from 'node:fs/promises'
import { extname, join } from 'node:path'
import { tmpdir } from 'node:os'
import type { FastifyInstance } from 'fastify'

import { authenticate } from '../../middleware/auth.js'
import { ALLOWED_UPLOAD_EXTENSIONS } from '../data/upload-policy.js'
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
        const analyses: FileAnalysis[] = []

        for await (const part of request.parts()) {
          if (part.type !== 'file') {
            continue
          }

          const filename = part.filename
          const extension = extname(filename).toLowerCase()
          if (!ALLOWED_UPLOAD_EXTENSIONS.includes(
            extension as (typeof ALLOWED_UPLOAD_EXTENSIONS)[number],
          )) {
            throw new Error(
              `Unsupported file type for '${filename}'.`,
            )
          }

          const fileId = randomUUID()
          const filePath = join(tmpdir(), `sdip-analysis-${fileId}${extension}`)
          const analysisInput: FileAnalysisInput = {
            fileId,
            filePath,
            name: filename,
            fileType: extension.slice(1),
          }

          const buffer = await part.toBuffer()
          let ownsTemporaryFile = false
          try {
            const temporaryFile = await open(filePath, 'wx')
            ownsTemporaryFile = true
            try {
              await temporaryFile.writeFile(buffer)
            } finally {
              await temporaryFile.close()
            }
            analyses.push(await analyzeFile(analysisInput))
          } finally {
            if (ownsTemporaryFile) {
              try {
                await unlink(filePath)
              } catch (cleanupError) {
                if (
                  !(cleanupError instanceof Error) ||
                  !('code' in cleanupError) ||
                  cleanupError.code !== 'ENOENT'
                ) {
                  throw cleanupError
                }
              }
            }
          }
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