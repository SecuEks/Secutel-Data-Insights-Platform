import { processFile } from './process-file.service.js'

const FILE_ID =
  '27e279ee-6668-4d58-9ced-cd64bbd43401'

try {
  const result = await processFile(FILE_ID)

  console.log(
    JSON.stringify(
      result,
      null,
      2,
    ),
  )
} catch (error) {
  console.error(
    error instanceof Error
      ? error.message
      : error,
  )

  process.exitCode = 1
}