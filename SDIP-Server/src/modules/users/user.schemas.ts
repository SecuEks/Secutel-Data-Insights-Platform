import { z } from 'zod'
import { USER_ROLES } from './user.types.js'
const emailSchema = z
  .string()
  .trim()
  .toLowerCase()
  .email()
  .refine(
    (email) => email.endsWith('@secutel.co.za'),
    'Only @secutel.co.za email addresses are allowed',
  )

export const createUserSchema = z.object({
  email: emailSchema,
  firstName: z.string().trim().max(100).default(''),
  lastName: z.string().trim().max(100).default(''),
  role: z.enum(USER_ROLES),
  permissions_override: z.string().optional(),
})

export const updateUserRoleSchema = z.object({
  role: z.enum(USER_ROLES),
  permissions_override: z.string().optional(),
  firstName: z.string().trim().max(100).optional(),
  lastName: z.string().trim().max(100).optional(),
})

export const deleteUserSchema = z.object({
  reason: z.string().trim().min(1).max(500),
})