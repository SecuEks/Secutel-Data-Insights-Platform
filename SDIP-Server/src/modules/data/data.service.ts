// import { randomUUID } from 'node:crypto'
// import { createWriteStream } from 'node:fs'
// import { mkdir } from 'node:fs/promises'
// import path from 'node:path'
// import { pipeline } from 'node:stream/promises'
// import type { MultipartFile } from '@fastify/multipart'

// import { createDataFile } from './data.repository.js'

// const UPLOAD_DIRECTORY = path.resolve(
//   process.cwd(),
//   'data',
//   'uploads',
// )

// const ALLOWED_EXTENSIONS = new Set([
//   '.csv',
//   '.xlsx',
//   '.xls',
//   '.json',
// ])

// const MAX_FILE_SIZE = 25 * 1024 * 1024

// function getExtension(filename: string) {
//   return path.extname(filename).toLowerCase()
// }

// function sanitizeFilename(filename: string) {
//   return path
//     .basename(filename)
//     .replace(/[^a-zA-Z0-9._-]/g, '_')
// }

// export async function saveUploadedFile(
//   file: MultipartFile,
//   uploadedBy: string,
//   datasetId?: string | null,
//   overrideFilename?: string,
// ) {
//   const originalFilename = file.filename
//   const extension = getExtension(originalFilename)

//   if (!ALLOWED_EXTENSIONS.has(extension)) {
//     throw new Error(
//       `Unsupported file type. Allowed types: ${Array.from(
//         ALLOWED_EXTENSIONS,
//       ).join(', ')}`,
//     )
//   }

//   // const now = new Date()
  
//   await mkdir(UPLOAD_DIRECTORY, { recursive: true })
  
//   const id = randomUUID()
  
//   const safeFilename = sanitizeFilename(originalFilename)
  
//   const storedFilename = `${id}-${safeFilename}`
  
//   const storedPath = path.join(
//     UPLOAD_DIRECTORY,
//     storedFilename,
//   )
  
//   await pipeline(
//     file.file,
//     createWriteStream(storedPath),
//   )

//   const fileSize = file.file.bytesRead

//   if (fileSize > MAX_FILE_SIZE) {
//     throw new Error(
//       'File exceeds the maximum allowed size of 25 MB.',
//     )
//   }
  
//   const now = new Date().toISOString()
//   const visibleAt = new Date(now.getTime() + 30 * 60 * 1000).toISOString() // 30 mins from now
  
//   const dataFile = createDataFile({
//     id,
//     datasetId: datasetId ?? null,
//     filename: originalFilename,
//     fileType: extension.slice(1),
//     fileSize,
//     uploadedBy,
//     source: 'LOCAL_UPLOAD',
//     storagePath: storedPath,
//     uploadedAt: now,
//     visibleAt,
//   })

//   // return {
//   //   file: dataFile,
//   //   storage: {
//   //     filename: storedFilename,
//   //     path: storedPath,
//   //   },
//   // }

//   return { file: dataFile, storage: { filename: storedFilename, path: storedPath } }
// }

import { randomUUID } from 'node:crypto'
import { writeFile } from 'node:fs/promises'
import { mkdir } from 'node:fs/promises'
import path from 'node:path'

import { createDataFile } from './data.repository.js'
import {
  ALLOWED_UPLOAD_EXTENSIONS,
  FILE_VISIBILITY_DELAY_MINUTES,
  MAX_UPLOAD_FILE_SIZE_BYTES,
} from './upload-policy.js'

const UPLOAD_DIRECTORY = path.resolve(process.cwd(), 'data', 'uploads')
const ALLOWED_EXTENSIONS = new Set<string>(ALLOWED_UPLOAD_EXTENSIONS)

function getExtension(filename: string) {
  return path.extname(filename).toLowerCase()
}

function sanitizeFilename(filename: string) {
  return path.basename(filename).replace(/[^a-zA-Z0-9._-]/g, '_')
}

export async function saveUploadedFileBuffer(
  buffer: Buffer,
  originalFilename: string,
  uploadedById: string,
  datasetId: string,
  overrideFilename?: string,
) {
  // Use the frontend's auto-renamed filename if provided
  const finalFilename = overrideFilename || originalFilename
  const extension = getExtension(finalFilename)

  if (!ALLOWED_EXTENSIONS.has(extension)) {
    throw new Error(`Unsupported file type. Allowed: ${Array.from(ALLOWED_EXTENSIONS).join(', ')}`)
  }

  if (buffer.length > MAX_UPLOAD_FILE_SIZE_BYTES) {
    throw new Error('File exceeds the maximum allowed size of 25 MB.')
  }

  await mkdir(UPLOAD_DIRECTORY, { recursive: true })

  const id = randomUUID()
  const safeFilename = sanitizeFilename(finalFilename)
  const storedFilename = `${id}-${safeFilename}`
  const storedPath = path.join(UPLOAD_DIRECTORY, storedFilename)

  await writeFile(storedPath, buffer)

  const now = new Date()
  const visibleAt = new Date(now.getTime() + FILE_VISIBILITY_DELAY_MINUTES * 60 * 1000).toISOString()

  const dataFile = await createDataFile({
    id,
    datasetId,
    filename: finalFilename,
    fileType: extension.slice(1),
    fileSize: buffer.length,
    uploadedById,
    source: 'LOCAL_UPLOAD',
    storagePath: storedPath,
    uploadedAt: now.toISOString(),
    visibleAt,
  })

  return {
    file: dataFile,
    storage: { filename: storedFilename, path: storedPath },
  }
}