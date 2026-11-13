import { randomUUID } from 'node:crypto'
import type { FastifyInstance } from 'fastify'
import { z } from 'zod'

import { db } from '../../db/client.js'
import { authenticate } from '../../middleware/auth.js'
import { requirePermission } from '../../middleware/rbac.js'
import { PERMISSIONS } from '../../config/permissions.js'

const sourceTypes = ['rest_api', 'database', 'oauth', 'file_share', 'webhook'] as const
const authTypes = ['api_key', 'oauth2', 'basic', 'bearer', 'none'] as const

const createSourceSchema = z.object({
  name: z.string().trim().min(1).max(120),
  type: z.enum(sourceTypes),
  auth_type: z.enum(authTypes),
  endpoint: z.string().trim().max(2048).optional().default(''),
  description: z.string().trim().max(1000).optional().default(''),
})

function isValidEndpoint(value: string): boolean {
  if (!value) return true
  try {
    const url = new URL(value)
    return (
      ['http:', 'https:'].includes(url.protocol) &&
      Boolean(url.hostname) &&
      !url.username &&
      !url.password
    )
  } catch {
    return false
  }
}

function ensureIntegrationTable() {
  db.exec(`
    CREATE TABLE IF NOT EXISTS integration_sources (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      type TEXT NOT NULL,
      auth_type TEXT NOT NULL,
      endpoint TEXT NOT NULL DEFAULT '',
      description TEXT NOT NULL DEFAULT '',
      created_by TEXT NOT NULL,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      last_checked_at TEXT,
      endpoint_valid INTEGER,
      FOREIGN KEY (created_by) REFERENCES users(id)
    )
  `)
}

export async function integrationRoutes(app: FastifyInstance) {
  ensureIntegrationTable()
  const settingsAccess = [
    authenticate,
    requirePermission(PERMISSIONS.MANAGE_SETTINGS),
  ]

  app.get('/api/integrations', { preHandler: settingsAccess }, async () => ({
    data: db.prepare(`
      SELECT id, name, type, auth_type, endpoint, description,
             created_at, updated_at, last_checked_at, endpoint_valid
      FROM integration_sources
      ORDER BY created_at DESC
    `).all(),
  }))

  app.post('/api/integrations', { preHandler: settingsAccess }, async (request, reply) => {
    const parsed = createSourceSchema.safeParse(request.body)
    if (!parsed.success) {
      return reply.code(400).send({
        error: 'Validation failed',
        details: parsed.error.flatten(),
      })
    }

    const input = parsed.data
    if (!isValidEndpoint(input.endpoint)) {
      return reply.code(400).send({
        error: 'Endpoint must be a valid HTTP(S) URL without embedded credentials',
      })
    }

    const id = randomUUID()
    const now = new Date().toISOString()
    db.prepare(`
      INSERT INTO integration_sources
        (id, name, type, auth_type, endpoint, description, created_by, created_at, updated_at)
      VALUES
        (@id, @name, @type, @auth_type, @endpoint, @description, @created_by, @created_at, @updated_at)
    `).run({
      id,
      ...input,
      created_by: request.user.sub,
      created_at: now,
      updated_at: now,
    })

    return reply.code(201).send({
      data: db.prepare(`
        SELECT id, name, type, auth_type, endpoint, description,
               created_at, updated_at, last_checked_at, endpoint_valid
        FROM integration_sources
        WHERE id = ?
      `).get(id),
    })
  })

  app.post(
    '/api/integrations/:id/check',
    { preHandler: settingsAccess },
    async (request, reply) => {
      const { id } = request.params as { id: string }
      const source = db.prepare(
        'SELECT id, endpoint FROM integration_sources WHERE id = ?',
      ).get(id) as { id: string; endpoint: string } | undefined
      if (!source) return reply.code(404).send({ error: 'Data source not found' })

      const valid = Boolean(source.endpoint) && isValidEndpoint(source.endpoint)
      const checkedAt = new Date().toISOString()
      db.prepare(`
        UPDATE integration_sources
        SET endpoint_valid = ?, last_checked_at = ?, updated_at = ?
        WHERE id = ?
      `).run(valid ? 1 : 0, checkedAt, checkedAt, id)

      return {
        data: {
          valid,
          checkedAt,
          message: valid
            ? 'Endpoint format is valid. Network connectivity was not tested.'
            : 'Endpoint must be a valid HTTP(S) URL without embedded credentials.',
        },
      }
    },
  )

  app.delete(
    '/api/integrations/:id',
    { preHandler: settingsAccess },
    async (request, reply) => {
      const { id } = request.params as { id: string }
      const result = db.prepare(
        'DELETE FROM integration_sources WHERE id = ?',
      ).run(id)
      if (result.changes === 0) {
        return reply.code(404).send({ error: 'Data source not found' })
      }
      return reply.code(204).send()
    },
  )

}
