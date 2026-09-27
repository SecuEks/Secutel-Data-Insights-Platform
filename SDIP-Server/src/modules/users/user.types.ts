export const USER_ROLES = ['SUPER_ADMIN', 'ADMIN', 'AGENT'] as const

export type UserRole = (typeof USER_ROLES)[number]

export interface User {
  id: string
  email: string
  firstName: string
  lastName: string
  role: UserRole
  isActive: boolean
  createdAt: string
  updatedAt: string
  deletedAt: string | null
  deletionReason: string | null
}

export interface CreateUserInput {
  email: string
  firstName: string
  lastName: string
  role: UserRole
}

export interface UpdateUserRoleInput {
  role: UserRole
}