import { mkdir, readFile, unlink, writeFile } from 'node:fs/promises'
import { existsSync } from 'node:fs'
import path from 'node:path'
import sharp from 'sharp'

import { hashPassword, verifyPassword } from '../auth/auth.service.js'
import { userRepository } from './user.repository.js'

const AVATAR_DIRECTORY = path.resolve(process.cwd(), 'data', 'avatars')
const AVATAR_SIZE = 256
const MAX_AVATAR_BYTES = 5 * 1024 * 1024

function avatarFilePath(userId: string): string {
  // Sanitize: user IDs are UUIDs, but be defensive.
  const safe = userId.replace(/[^a-zA-Z0-9_-]/g, '')
  return path.join(AVATAR_DIRECTORY, `${safe}.jpg`)
}

async function ensureAvatarDir(): Promise<void> {
  await mkdir(AVATAR_DIRECTORY, { recursive: true })
}

export async function getMyProfile(userId: string) {
  const user = await userRepository.findByIdWithPassword(userId)
  if (!user) return null

  const hasAvatar = (await userRepository.getAvatarPath(userId)) !== null

  return {
    id: user.id,
    email: user.email,
    firstName: user.firstName,
    lastName: user.lastName,
    role: user.role,
    mustChangePassword: user.mustChangePassword,
    hasAvatar,
    createdAt: user.createdAt,
    lastLoginAt: user.lastLoginAt,
  }
}

export async function updateMyProfile(
  userId: string,
  input: { firstName?: string; lastName?: string },
) {
  const updated = await userRepository.updateProfile(userId, input)
  if (!updated) return null

  return {
    id: updated.id,
    email: updated.email,
    firstName: updated.firstName,
    lastName: updated.lastName,
    role: updated.role,
  }
}

export async function changeMyPassword(
  userId: string,
  input: { currentPassword: string; newPassword: string },
): Promise<{ ok: true } | { ok: false; reason: string }> {
  const user = await userRepository.findByIdWithPassword(userId)
  if (!user) return { ok: false, reason: 'user_not_found' }

  if (!user.passwordHash) {
    return { ok: false, reason: 'no_password_set' }
  }

  const valid = await verifyPassword(input.currentPassword, user.passwordHash)
  if (!valid) return { ok: false, reason: 'invalid_current_password' }

  if (input.currentPassword === input.newPassword) {
    return { ok: false, reason: 'same_password' }
  }

  const hash = await hashPassword(input.newPassword)
  const updated = await userRepository.updatePasswordHash(userId, hash)
  if (!updated) return { ok: false, reason: 'update_failed' }

  return { ok: true }
}

export async function setMyAvatar(
  userId: string,
  buffer: Buffer,
  mimetype: string,
): Promise<{ ok: true; path: string } | { ok: false; reason: string }> {
  if (!mimetype.startsWith('image/')) {
    return { ok: false, reason: 'not_an_image' }
  }
  if (buffer.length > MAX_AVATAR_BYTES) {
    return { ok: false, reason: 'too_large' }
  }

  await ensureAvatarDir()

  let resized: Buffer
  try {
    resized = await sharp(buffer)
      .resize(AVATAR_SIZE, AVATAR_SIZE, { fit: 'cover', position: 'centre' })
      .jpeg({ quality: 85, mozjpeg: true })
      .toBuffer()
  } catch {
    return { ok: false, reason: 'invalid_image' }
  }

  const dest = avatarFilePath(userId)
  await writeFile(dest, resized)
  await userRepository.updateAvatarPath(userId, dest)

  return { ok: true, path: dest }
}

export async function removeMyAvatar(userId: string): Promise<void> {
  const current = await userRepository.getAvatarPath(userId)
  if (current && existsSync(current)) {
    try {
      await unlink(current)
    } catch {
      // best-effort — DB row still gets cleared below
    }
  }
  await userRepository.updateAvatarPath(userId, null)
}

export async function readAvatarForUser(
  userId: string,
): Promise<{ path: string; buffer: Buffer } | null> {
  const target = await userRepository.getAvatarPath(userId)
  if (!target) return null
  if (!existsSync(target)) return null

  try {
    const buffer = await readFile(target)
    return { path: target, buffer }
  } catch {
    return null
  }
}