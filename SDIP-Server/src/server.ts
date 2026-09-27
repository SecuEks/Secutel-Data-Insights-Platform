import 'dotenv/config'
import { buildApp } from './app.js'

const app = await buildApp()

const port = Number(process.env.PORT ?? 4000)
const host = process.env.HOST ?? '127.0.0.1'

try {
  await app.listen({
    port,
    host,
  })

  console.log(`SDIP Server running at http://${host}:${port}`)
} catch (error) {
  app.log.error(error)
  process.exit(1)
}