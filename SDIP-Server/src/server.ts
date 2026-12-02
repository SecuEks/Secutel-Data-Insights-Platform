import 'dotenv/config'
import { buildApp } from './app.js'
import { bootstrapDatabase } from './db/bootstrap.js'
import { startNotificationScheduler } from './modules/notifications/notification.scheduler.js'

// Make sure tables exist and seed/backfills have run BEFORE Fastify
// starts registering routes (some routes touch the DB at setup time).
await bootstrapDatabase()

const app = await buildApp()
const stopNotificationScheduler = startNotificationScheduler()

const port = Number(process.env.PORT ?? 4000)
const host = process.env.HOST ?? '127.0.0.1'

try {
  await app.listen({
    port,
    host,
  })

  console.log(`SDIP Server running at http://${host}:${port}`)
} catch (error) {
  stopNotificationScheduler()
  app.log.error(error)
  process.exit(1)
}