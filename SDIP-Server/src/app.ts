import Fastify from 'fastify'
import cookie from '@fastify/cookie'
import cors from '@fastify/cors'
import multipart from '@fastify/multipart'
import { authRoutes } from './modules/auth/auth.routes.js'
import { userRoutes } from './modules/users/user.routes.js'
import { dashboardRoutes } from './modules/dashboard/dashboard.routes.js'
import { dataRoutes } from './modules/data/data.routes.js'
import { datasetRoutes } from './modules/datasets/dataset.routes.js'
import { ingestionRoutes } from './modules/data-ingestion/ingestion.routes.js'
import { reportRoutes } from './modules/reports/report.routes.js'
import { auditRoutes } from './modules/audit/audit.routes.js'
import { notificationRoutes } from './modules/notifications/notification.routes.js'
import { settingsRoutes } from './modules/settings/settings.routes.js';
import { integrationRoutes } from './modules/integrations/integration.routes.js'
import { MAX_MULTIPART_FILES, MAX_UPLOAD_FILE_SIZE_BYTES } from './modules/data/upload-policy.js';


export async function buildApp() {
  const app = Fastify({
    logger: true,
  })

  await app.register(cookie)
  
  const allowedOrigins = (process.env.CORS_ORIGIN || 'http://localhost:5173')
    .split(',')
    .map((origin) => origin.trim())
    .filter(Boolean)

  await app.register(cors, {
    origin: allowedOrigins,
    methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
    credentials: true,
  })

await app.register(multipart, {
    limits: {
      fileSize: MAX_UPLOAD_FILE_SIZE_BYTES,
      files: MAX_MULTIPART_FILES,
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
  await app.register(auditRoutes)
  await app.register(notificationRoutes)
  await app.register(settingsRoutes);
  await app.register(integrationRoutes)
  return app
}
