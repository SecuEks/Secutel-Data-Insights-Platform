import type {
  CreateUserInput,
  UpdateUserRoleInput,
  User,
} from './user.types.js'
import { userRepository } from './user.repository.js'

export class UserService {
  constructor(private readonly repository: typeof userRepository) {}

  async listUsers(includeDeleted = false): Promise<User[]> {
    return this.repository.findAll(includeDeleted)
  }

  async getUser(id: string): Promise<User | null> {
    return this.repository.findById(id)
  }

  async createUser(input: CreateUserInput): Promise<User> {
    const existingUser = await this.repository.findByEmail(input.email)

    if (existingUser && existingUser.deletedAt === null) {
      throw new Error('A user with this email already exists')
    }

    return this.repository.create(input)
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
}