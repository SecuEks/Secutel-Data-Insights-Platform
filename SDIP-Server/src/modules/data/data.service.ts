import { randomUUID } from 'node:crypto'
import { createWriteStream } from 'node:fs'
import { mkdir } from 'node:fs/promises'
import path from 'node:path'
import { pipeline } from 'node:stream/promises'
import type { MultipartFile } from '@fastify/multipart'

import { createDataFile } from './data.repository.js'

const UPLOAD_DIRECTORY = path.resolve(
  process.cwd(),
  'data',
  'uploads',
)

const ALLOWED_EXTENSIONS = new Set([
  '.csv',
  '.xlsx',
  '.xls',
  '.json',
])

const MAX_FILE_SIZE = 25 * 1024 * 1024

function getExtension(filename: string) {
  return path.extname(filename).toLowerCase()
}

function sanitizeFilename(filename: string) {
  return path
    .basename(filename)
    .replace(/[^a-zA-Z0-9._-]/g, '_')
}

export async function saveUploadedFile(
  file: MultipartFile,
  uploadedBy: string,
  datasetId?: string | null,
) {
  const originalFilename = file.filename
  const extension = getExtension(originalFilename)

  if (!ALLOWED_EXTENSIONS.has(extension)) {
    throw new Error(
      `Unsupported file type. Allowed types: ${Array.from(
        ALLOWED_EXTENSIONS,
      ).join(', ')}`,
    )
  }

  await mkdir(UPLOAD_DIRECTORY, { recursive: true })

  const id = randomUUID()

  const safeFilename = sanitizeFilename(originalFilename)

  const storedFilename = `${id}-${safeFilename}`

  const storedPath = path.join(
    UPLOAD_DIRECTORY,
    storedFilename,
  )

  await pipeline(
    file.file,
    createWriteStream(storedPath),
  )

  const fileSize = file.file.bytesRead

  if (fileSize > MAX_FILE_SIZE) {
    throw new Error(
      'File exceeds the maximum allowed size of 25 MB.',
    )
  }

  const now = new Date().toISOString()

  const dataFile = createDataFile({
    id,
    datasetId: datasetId ?? null,
    filename: originalFilename,
    fileType: extension.slice(1),
    fileSize,
    uploadedBy,
    source: 'LOCAL_UPLOAD',
    storagePath: storedPath,
    uploadedAt: now,
  })

  return {
    file: dataFile,
    storage: {
      filename: storedFilename,
      path: storedPath,
    },
  }
}