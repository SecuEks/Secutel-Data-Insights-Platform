import type { FastifyInstance } from 'fastify'

import { authenticate } from '../../middleware/auth.js'
import { saveUploadedFile } from './data.service.js'
import {
  getDataFileById,
  setDataFileDataset,
} from './data.repository.js'
import { ingestUploadedFile } from './ingest.service.js'

export async function dataRoutes(app: FastifyInstance) {
  app.post(
    '/api/data/upload',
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
        let datasetId: string | null = null
        let uploadedFile: Awaited<
          ReturnType<typeof saveUploadedFile>
        >['file'] | null = null
        let storage: Awaited<
          ReturnType<typeof saveUploadedFile>
        >['storage'] | null = null

        // -----------------------------------------------------------------
        // Consume every multipart part.
        //
        // Using request.parts() instead of request.file() removes the
        // field-order gotcha: dataset_id can arrive before OR after the
        // file, and we will still associate them correctly.
        // -----------------------------------------------------------------
        for await (const part of request.parts()) {
          if (part.type === 'file') {
            const result = await saveUploadedFile(
              part,
              user.sub,
              datasetId,
            )

            uploadedFile = result.file
            storage = result.storage

            // If dataset_id was already known by the time the file
            // stream finished, we are done. If not, we will backfill
            // it in the else-branch below.
            if (uploadedFile && datasetId) {
              // saveUploadedFile already wrote dataset_id — nothing
              // to do here.
            }
          } else if (
            part.fieldname === 'dataset_id' &&
            typeof part.value === 'string'
          ) {
            datasetId = part.value

            // Backfill the file row if the file was already saved
            // without a dataset_id.
            if (uploadedFile && !uploadedFile.dataset_id) {
              const updated = setDataFileDataset(
                uploadedFile.id,
                datasetId,
              )
              if (updated) {
                uploadedFile = updated
              }
            }
          }
        }

        if (!uploadedFile || !storage) {
          return reply.code(400).send({
            error: 'No file was provided',
          })
        }

        // -----------------------------------------------------------------
        // Auto-ingest: profile, extract, normalise and write the uploaded
        // workbook into processed_records so the dashboard and report
        // builder can query it immediately.
        // -----------------------------------------------------------------
        const resolvedDatasetId = uploadedFile.dataset_id

        let ingest: Awaited<
          ReturnType<typeof ingestUploadedFile>
        > | null = null

        if (!resolvedDatasetId) {
          ingest = {
            fileId: uploadedFile.id,
            datasetId: '',
            sheets: [],
            selectedSheet: null,
            rawRowCount: 0,
            processedRowCount: 0,
            warnings: [
              'No dataset_id was provided with the upload. The file was stored but not ingested. Re-upload with a dataset selected, or assign a dataset to this file later.',
            ],
          }
        } else {
          try {
            ingest = await ingestUploadedFile({
              fileId: uploadedFile.id,
              datasetId: resolvedDatasetId,
              filePath: storage.path,
              originalFilename: uploadedFile.filename,
            })
          } catch (ingestError) {
            ingest = {
              fileId: uploadedFile.id,
              datasetId: resolvedDatasetId,
              sheets: [],
              selectedSheet: null,
              rawRowCount: 0,
              processedRowCount: 0,
              warnings: [
                ingestError instanceof Error
                  ? `Ingest failed: ${ingestError.message}`
                  : 'Ingest failed with an unknown error',
              ],
            }
          }
        }

        // Re-read the row so the response reflects any status/record_count
        // changes made by ingest.
        const finalFile =
          getDataFileById(uploadedFile.id) ?? uploadedFile

        return reply.code(201).send({
          data: finalFile,
          storage,
          ingest,
        })
      } catch (error) {
        const message =
          error instanceof Error
            ? error.message
            : 'Failed to upload file'

        return reply.code(400).send({
          error: message,
        })
      }
    },
  )
}