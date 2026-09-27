import Fastify from 'fastify'
import cors from '@fastify/cors'
import multipart from '@fastify/multipart'
import { authRoutes } from './modules/auth/auth.routes.js'
import { userRoutes } from './modules/users/user.routes.js'
import { dashboardRoutes } from './modules/dashboard/dashboard.routes.js'
import { dataRoutes } from './modules/data/data.routes.js'
import { datasetRoutes } from './modules/datasets/dataset.routes.js'
import { ingestionRoutes } from './modules/data-ingestion/ingestion.routes.js'
import { reportRoutes } from './modules/reports/report.routes.js'


export async function buildApp() {
  const app = Fastify({
    logger: true,
  })

  await app.register(cors, {
    origin: process.env.CORS_ORIGIN ?? 'http://localhost:5173',
  })

  await app.register(multipart, {
    limits: {
      fileSize: 25 * 1024 * 1024,
      files: 20,
    },
  })

  app.get('/api/health', async () => {
    return {
      status: 'ok',
      service: 'sdip-server',
      timestamp: new Date().toISOString(),
    }
  })

  await app.register(authRoutes)
  await app.register(userRoutes)
  await app.register(dashboardRoutes)
  await app.register(dataRoutes)
  await app.register(datasetRoutes)
  await app.register(ingestionRoutes)
  await app.register(reportRoutes)

  return app
}
