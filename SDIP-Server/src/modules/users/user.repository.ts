import { randomUUID } from 'node:crypto'
import { db } from '../../db/client.js'

import type {
  CreateUserInput,
  UpdateUserRoleInput,
  User,
} from './user.types.js'

// ---------------------------------------------------------------------------
// Row shape as it lives in SQLite
// ---------------------------------------------------------------------------

type UserRow = {
  id: string
  email: string
  first_name: string | null
  last_name: string | null
  name: string | null
  role: string
  permissions_override: string | null
  is_active: number
  deleted_at: string | null
  deletion_reason: string | null
  last_login_at: string | null
  created_at: string
  updated_at: string
}

const SELECT_COLUMNS = `
  id,
  email,
  first_name,
  last_name,
  name,
  role,
  permissions_override,
  is_active,
  deleted_at,
  deletion_reason,
  last_login_at,
  created_at,
  updated_at
`

// ---------------------------------------------------------------------------
// DB row → API object
// ---------------------------------------------------------------------------

function toUser(row: UserRow): User {
  return {
    id: row.id,
    email: row.email,
    firstName: row.first_name ?? '',
    lastName: row.last_name ?? '',
    role: row.role,
    permissions_override: row.permissions_override,
    isActive: row.is_active === 1,
    deletedAt: row.deleted_at,
    deletionReason: row.deletion_reason,
    lastLoginAt: row.last_login_at,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  } as User
}

// ---------------------------------------------------------------------------
// Repository
// ---------------------------------------------------------------------------

class UserRepository {
  async findAll(includeDeleted = false): Promise<User[]> {
    const sql = includeDeleted
      ? `SELECT ${SELECT_COLUMNS} FROM users ORDER BY created_at ASC`
      : `SELECT ${SELECT_COLUMNS} FROM users WHERE deleted_at IS NULL ORDER BY created_at ASC`

    const rows = await db.prepare(sql).all() as UserRow[]
    return rows.map(toUser)
  }

  async findById(id: string): Promise<User | null> {
    const row = await db
      .prepare(`SELECT ${SELECT_COLUMNS} FROM users WHERE id = ?`)
      .get(id) as UserRow | undefined

    return row ? toUser(row) : null
  }

  async findByEmail(email: string): Promise<User | null> {
    const normalized = email.trim().toLowerCase()

    const row = await db
      .prepare(
        `SELECT ${SELECT_COLUMNS} FROM users WHERE LOWER(email) = ?`,
      )
      .get(normalized) as UserRow | undefined

    return row ? toUser(row) : null
  }

// Update the CreateUserInput type if you haven't already to include:
// password_hash?: string
// must_change_password?: number

  async create(input: CreateUserInput & { password_hash?: string, must_change_password?: number }): Promise<User> {
    const id = randomUUID()
    const now = new Date().toISOString()
    const email = input.email.trim().toLowerCase()

    await db.prepare(`
      INSERT INTO users (
        id, email, first_name, last_name, role, permissions_override,
        password_hash, must_change_password, is_active, created_at, updated_at
      ) VALUES (
        @id, @email, @firstName, @lastName, @role, @permissions_override,
        @password_hash, @must_change_password, 1, @createdAt, @updatedAt
      )
    `).run({
      id,
      email,
      firstName: input.firstName?.trim() ?? '',
      lastName: input.lastName?.trim() ?? '',
      role: input.role,
      permissions_override: input.permissions_override || null,
      password_hash: input.password_hash || null,
      must_change_password: input.must_change_password || 0,
      createdAt: now,
      updatedAt: now,
    })

    const created = await this.findById(id)
    if (!created) throw new Error('Failed to create user')
    return created
  }

  async updateRole(
    id: string,
    input: UpdateUserRoleInput,
  ): Promise<User | null> {
    const now = new Date().toISOString()

    const sets = ['role = ?', 'updated_at = ?']
    const params: any[] = [input.role, now]

    if (input.firstName !== undefined) {
      sets.push('first_name = ?')
      params.push(input.firstName.trim())
    }

    if (input.lastName !== undefined) {
      sets.push('last_name = ?')
      params.push(input.lastName.trim())
    }

    if (input.permissions_override !== undefined) {
      sets.push('permissions_override = ?')
      params.push(input.permissions_override || null)
    }

    params.push(id)

    const result = await db
      .prepare(`UPDATE users SET ${sets.join(', ')} WHERE id = ?`)
      .run(...params)

    if (result.changes === 0) return null
    return this.findById(id)
  }

  // async updateRole(
  //   id: string,
  //   input: UpdateUserRoleInput,
  // ): Promise<User | null> {
  //   const now = new Date().toISOString()

  //   const result = db
  //     .prepare(
  //       `UPDATE users SET role = ?, updated_at = ? WHERE id = ?`,
  //     )
  //     .run(input.role, now, id)

  //   if (result.changes === 0) return null
  //   return this.findById(id)
  // }

  async softDelete(
    id: string,
    reason: string,
  ): Promise<User | null> {
    const now = new Date().toISOString()

    const result = await db
      .prepare(`
        UPDATE users
        SET is_active = 0,
            deleted_at = ?,
            deletion_reason = ?,
            updated_at = ?
        WHERE id = ?
      `)
      .run(now, reason, now, id)

    if (result.changes === 0) return null
    return this.findById(id)
  }

  async reinstate(id: string): Promise<User | null> {
    const now = new Date().toISOString()

    const result = await db
      .prepare(`
        UPDATE users
        SET is_active = 1,
            deleted_at = NULL,
            deletion_reason = NULL,
            updated_at = ?
        WHERE id = ?
      `)
      .run(now, id)

    if (result.changes === 0) return null
    return this.findById(id)
  }

  async recordLogin(id: string): Promise<void> {
    const now = new Date().toISOString()

    await db.prepare(
      `UPDATE users SET last_login_at = ? WHERE id = ?`,
    ).run(now, id)
  }
    async findByIdWithPassword(id: string): Promise<
    (User & { passwordHash: string | null; mustChangePassword: boolean }) | null
  > {
    const row = await db
      .prepare(`
        SELECT ${SELECT_COLUMNS}, password_hash, must_change_password
        FROM users
        WHERE id = ?
      `)
      .get(id) as (UserRow & {
        password_hash: string | null
        must_change_password: number
      }) | undefined

    if (!row) return null

    return {
      ...toUser(row),
      passwordHash: row.password_hash,
      mustChangePassword: row.must_change_password === 1,
    }
  }

  async updateProfile(
    id: string,
    input: { firstName?: string; lastName?: string },
  ): Promise<User | null> {
    const now = new Date().toISOString()

    // Build a partial SET clause — only touch the fields we were given.
    const sets: string[] = ['updated_at = @updatedAt']
    const params: Record<string, unknown> = { id, updatedAt: now }

    if (typeof input.firstName === 'string') {
      sets.push('first_name = @firstName')
      params.firstName = input.firstName.trim()
    }
    if (typeof input.lastName === 'string') {
      sets.push('last_name = @lastName')
      params.lastName = input.lastName.trim()
    }

    const result = await db
      .prepare(`UPDATE users SET ${sets.join(', ')} WHERE id = @id`)
      .run(params)

    if (result.changes === 0) return null
    return this.findById(id)
  }

    async adminResetPassword(id: string, hash: string): Promise<boolean> {
    const now = new Date().toISOString()
    const result = await db
      .prepare(`
        UPDATE users
        SET password_hash = ?,
            must_change_password = 1,
            updated_at = ?
        WHERE id = ?
      `)
      .run(hash, now, id)

    return result.changes > 0
  }

  async updatePasswordHash(id: string, hash: string): Promise<boolean> {
    const now = new Date().toISOString()

    const result = await db
      .prepare(`
        UPDATE users
        SET password_hash = ?,
            must_change_password = 0,
            updated_at = ?
        WHERE id = ?
      `)
      .run(hash, now, id)

    return result.changes > 0
  }

  async updateAvatarPath(id: string, path: string | null): Promise<User | null> {
    const now = new Date().toISOString()

    const result = await db
      .prepare(`UPDATE users SET avatar_path = ?, updated_at = ? WHERE id = ?`)
      .run(path, now, id)

    if (result.changes === 0) return null
    return this.findById(id)
  }

  async getAvatarPath(id: string): Promise<string | null> {
    const row = await db
      .prepare(`SELECT avatar_path FROM users WHERE id = ?`)
      .get(id) as { avatar_path: string | null } | undefined

    return row?.avatar_path ?? null
  }
}

export const userRepository = new UserRepository()