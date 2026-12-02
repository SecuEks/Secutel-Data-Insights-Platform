import { ensureSchema } from './schema.js'
import { ensureSeed } from './seed.js'

/**
 * Idempotent database bootstrap.
 *
 * Called once at server startup before any route is registered.
 * Safe to call on:
 *   - a fresh database (creates tables + environment-appropriate seed data)
 *   - an existing database (runs migrations, backfills, mappings)
 *
 * Never destructive: no DROP, no DELETE, no UPDATE that clobbers
 * user-authored data.
 */
export async function bootstrapDatabase() {
  console.log('[bootstrap] Ensuring schema...')
  await ensureSchema()
  console.log('[bootstrap] Ensuring seed data...')
  await ensureSeed()
  console.log('[bootstrap] Database ready.')
}