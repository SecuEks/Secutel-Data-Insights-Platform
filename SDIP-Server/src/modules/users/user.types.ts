export const USER_ROLES = [
  'SUPER_ADMIN',
  'ADMIN',
  'SENIOR_SUPPORT',
  'SERVICE_DESK',
  'AGENT',
] as const

export type UserRole = (typeof USER_ROLES)[number]

export interface User {
  id: string
  email: string
  firstName: string
  lastName: string
  role: string
  permissions_override: string | null
  isActive: boolean
  createdAt: string
  updatedAt: string
  lastLoginAt?: string | null
  deletedAt: string | null
  deletionReason: string | null
}

export interface CreateUserInput {
  email: string
  firstName: string
  lastName: string
  role: UserRole
  permissions_override?: string | undefined
}

export interface UpdateUserRoleInput {
  role: string
  permissions_override?: string | undefined
  firstName?: string | undefined
  lastName?: string | undefined
}