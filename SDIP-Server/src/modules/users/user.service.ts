import { randomBytes } from 'node:crypto'
import type {
  CreateUserInput,
  UpdateUserRoleInput,
  User,
} from './user.types.js'
import { userRepository } from './user.repository.js'
import { hashPassword } from '../auth/auth.service.js'

export class UserService {
  constructor(private readonly repository: typeof userRepository) {}

  async listUsers(includeDeleted = false): Promise<User[]> {
    return this.repository.findAll(includeDeleted)
  }

  async getUser(id: string): Promise<User | null> {
    return this.repository.findById(id)
  }

  async createUser(
    input: CreateUserInput,
  ): Promise<{ user: User; temporaryPassword: string }> {
    const existingUser = await this.repository.findByEmail(input.email)

    if (existingUser && existingUser.deletedAt === null) {
      throw new Error('A user with this email already exists')
    }

    const temporaryPassword = randomBytes(18).toString('base64url')
    const passwordHash = await hashPassword(temporaryPassword)

    const user = await this.repository.create({
      ...input,
      password_hash: passwordHash,
      must_change_password: 1,
    })
    return { user, temporaryPassword }
  }

  async updateUserRole(
    id: string,
    input: UpdateUserRoleInput,
  ): Promise<User> {
    const user = await this.repository.findById(id)

    if (!user) {
      throw new Error('User not found')
    }

    if (user.deletedAt !== null) {
      throw new Error('Cannot change the role of a deleted user')
    }

    const updatedUser = await this.repository.updateRole(id, input)

    if (!updatedUser) {
      throw new Error('User not found')
    }

    return updatedUser
  }

  async deleteUser(id: string, reason: string): Promise<User> {
    const user = await this.repository.findById(id)

    if (!user) {
      throw new Error('User not found')
    }

    if (user.deletedAt !== null) {
      throw new Error('User is already deleted')
    }

    const deletedUser = await this.repository.softDelete(id, reason)

    if (!deletedUser) {
      throw new Error('User not found')
    }

    return deletedUser
  }

  async reinstateUser(id: string): Promise<User> {
    const user = await this.repository.findById(id)

    if (!user) {
      throw new Error('User not found')
    }

    if (user.deletedAt === null) {
      throw new Error('User is already active')
    }

    const reinstatedUser = await this.repository.reinstate(id)

    if (!reinstatedUser) {
      throw new Error('User not found')
    }

    return reinstatedUser
  }

  async resetUserPassword(id: string): Promise<string> {
    const user = await this.repository.findById(id)
    if (!user) throw new Error('User not found')

    const temporaryPassword = randomBytes(18).toString('base64url')
    const passwordHash = await hashPassword(temporaryPassword)

    const updated = await this.repository.adminResetPassword(id, passwordHash)
    if (!updated) throw new Error('Failed to reset password')
    return temporaryPassword
  }

}