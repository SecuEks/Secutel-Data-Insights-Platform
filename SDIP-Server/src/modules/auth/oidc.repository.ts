import { randomUUID } from 'node:crypto'
import { db } from '../../db/client.js'

export type OidcUserRow = {
  id: string
  email: string
  first_name: string | null
  last_name: string | null
  role: string
  password_hash: string | null
  is_active: number
  deleted_at: string | null
}

export async function findUserByEmail(
  email: string,
): Promise<OidcUserRow | undefined> {
  return await db
    .prepare(`
      SELECT id, email, first_name, last_name, role, password_hash, is_active, deleted_at
      FROM users
      WHERE LOWER(email) = LOWER(?)
    `)
    .get(email) as OidcUserRow | undefined
}

export async function findUserByOAuthSubject(
  provider: string,
  subject: string,
): Promise<OidcUserRow | undefined> {
  return await db
    .prepare(`
      SELECT id, email, first_name, last_name, role, password_hash, is_active, deleted_at
      FROM users
      WHERE oauth_provider = ? AND oauth_subject = ?
    `)
    .get(provider, subject) as OidcUserRow | undefined
}

export async function linkOAuthToUser(
  userId: string,
  provider: string,
  subject: string,
): Promise<void> {
  await db.prepare(`
    UPDATE users
    SET oauth_provider = ?, oauth_subject = ?, updated_at = ?
    WHERE id = ?
  `).run(provider, subject, new Date().toISOString(), userId)
}

export async function createOidcUser(params: {
  email: string
  firstName: string
  lastName: string
  provider: string
  subject: string
}): Promise<OidcUserRow> {
  const id = randomUUID()
  const now = new Date().toISOString()

  await db.prepare(`
    INSERT INTO users (
      id, email, first_name, last_name, role, is_active,
      password_hash, oauth_provider, oauth_subject,
      must_change_password, created_at, updated_at
    ) VALUES (
      @id, @email, @first, @last, 'AGENT', 1,
      NULL, @provider, @subject,
      0, @now, @now
    )
  `).run({
    id,
    email: params.email.toLowerCase(),
    first: params.firstName || null,
    last: params.lastName || null,
    provider: params.provider,
    subject: params.subject,
    now,
  })

  const created = await findUserByEmail(params.email)
  if (!created) throw new Error('Failed to create OIDC user')
  return created
}