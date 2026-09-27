import type { UserRole } from '../users/user.types.js'

export interface AuthenticatedUser {
  id: string
  email: string
  firstName: string
  lastName: string
  role: UserRole
}

export interface JwtPayload {
  sub: string
  email: string
  role: UserRole
  firstName: string
  lastName: string
}