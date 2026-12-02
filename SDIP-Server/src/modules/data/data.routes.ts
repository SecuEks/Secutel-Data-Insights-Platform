import type { FastifyInstance } from 'fastify'
import { unlinkSync } from 'node:fs'

import { authenticate } from '../../middleware/auth.js'
import { requirePermission } from '../../middleware/rbac.js'
import { PERMISSIONS } from '../../config/permissions.js'
import { saveUploadedFileBuffer } from './data.service.js'
import { ingestUploadedFile } from './ingest.service.js'
import {
  deleteDataFileWithRecords,
  getDataFileById,
  getDataFileStoragePath,
  listVisibleDataFiles,
} from './data.repository.js'
import { recordAudit } from '../audit/audit.service.js'

export async function dataRoutes(app: FastifyInstance) {
  app.post(
    '/api/data/upload',
    { preHandler: [authenticate, requirePermission(PERMISSIONS.UPLOAD_DATA)] },
    async (request, reply) => {
      const user = request.user
      if (!user?.sub) return reply.code(401).send({ error: 'Unauthorized' })

      try {
        let datasetId: string | null = null
        let customFilename: string | null = null
        let fileBuffer: Buffer | null = null
        let fileMimetype: string | null = null
        let fileOriginalName: string | null = null

        // Buffer everything first — fields arrive in any order
        for await (const part of request.parts()) {
          if (part.type === 'file') {
            fileBuffer = await part.toBuffer()
            fileMimetype = part.mimetype
            fileOriginalName = part.filename
          } else if (part.fieldname === 'dataset_id' && typeof part.value === 'string') {
            datasetId = part.value
          } else if (part.fieldname === 'filename' && typeof part.value === 'string') {
            customFilename = part.value
          }
        }

        if (!fileBuffer || !fileOriginalName) {
          return reply.code(400).send({ error: 'No file was provided' })
        }
        if (!datasetId) {
          return reply.code(400).send({ error: 'dataset_id is required' })
        }

        const saveResult = await saveUploadedFileBuffer(
          fileBuffer,
          fileOriginalName,
          user.sub,
          datasetId,
          customFilename || undefined,
        )

        const uploadedFile = saveResult.file
        const storage = saveResult.storage

        let ingest: any = null
        try {
          ingest = await ingestUploadedFile({
            fileId: uploadedFile.id,
            datasetId: uploadedFile.dataset_id,
            filePath: storage.path,
            originalFilename: uploadedFile.filename,
          })
        } catch (ingestError) {
          ingest = {
            fileId: uploadedFile.id,
            datasetId: uploadedFile.dataset_id,
            sheets: [],
            selectedSheet: null,
            rawRowCount: 0,
            processedRowCount: 0,
            warnings: [
              ingestError instanceof Error
                ? `Ingest failed: ${ingestError.message}`
                : 'Ingest failed',
            ],
          }
        }

        const finalFile = await getDataFileById(uploadedFile.id) ?? uploadedFile

        await recordAudit({
          userId: user.sub,
          action: 'data.upload',
          entityType: 'data_file',
          entityId: finalFile.id,
          details: {
            filename: finalFile.filename,
            datasetId: finalFile.dataset_id,
            recordCount: finalFile.record_count,
            sheet: ingest?.selectedSheet ?? null,
          },
        })

        return reply.code(201).send({ data: finalFile, storage, ingest })
      } catch (error) {
        return reply.code(400).send({
          error: error instanceof Error ? error.message : 'Failed to upload',
        })
      }
    },
  )

  app.get(
    '/api/data/files',
    { preHandler: [authenticate] },
    async (request, reply) => {
      try {
        const { datasetId } = request.query as { datasetId?: string }
        const user = request.user
        const isAdmin = user.role === 'SUPER_ADMIN'

        let files = await listVisibleDataFiles(user.sub, isAdmin)
        if (datasetId) {
          files = files.filter((f: any) => f.dataset_id === datasetId)
        }
        return reply.send({ data: files })
      } catch (error) {
        return reply.code(500).send({
          error: error instanceof Error ? error.message : 'Failed to list files',
        })
      }
    },
  )

  app.delete(
    '/api/data/files/:fileId',
    { preHandler: [authenticate, requirePermission(PERMISSIONS.DELETE_DATA)] },
    async (request, reply) => {
      const { fileId } = request.params as { fileId: string }
      try {
        const storagePath = await getDataFileStoragePath(fileId)
        if (!storagePath) return reply.code(404).send({ error: 'File not found' })

        const fileInfo = await getDataFileById(fileId)
        const deleted = await deleteDataFileWithRecords(fileId)
        if (!deleted) return reply.code(404).send({ error: 'File not found' })

        try { unlinkSync(storagePath) } catch { /* non-fatal */ }

        await recordAudit({
          userId: request.user?.sub ?? null,
          action: 'data.delete',
          entityType: 'data_file',
          entityId: fileId,
          details: {
            filename: fileInfo?.filename ?? null,
            datasetId: fileInfo?.dataset_id ?? null,
            recordCount: fileInfo?.record_count ?? null,
          },
        })

        return reply.code(204).send()
      } catch (error) {
        return reply.code(500).send({
          error: error instanceof Error ? error.message : 'Failed to delete',
        })
      }
    },
  )
}