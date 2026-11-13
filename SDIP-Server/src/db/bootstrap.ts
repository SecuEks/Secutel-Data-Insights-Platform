import { ensureSchema } from './schema.js'
import { ensureSeed } from './seed.js'

/**
 * Idempotent database bootstrap.
 *
 * Called once at server startup before any route is registered.
 * Safe to call on:
 *   - a fresh database (creates tables + seeds demo data)
 *   - an existing database (runs migrations, backfills, mappings)
 *
 * Never destructive: no DROP, no DELETE, no UPDATE that clobbers
 * user-authored data.
 */
export function bootstrapDatabase() {
  console.log('[bootstrap] Ensuring schema...')
  ensureSchema()
  console.log('[bootstrap] Ensuring seed data...')
  ensureSeed()
  console.log('[bootstrap] Database ready.')
}