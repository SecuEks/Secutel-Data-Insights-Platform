import type {
  CreateUserInput,
  UpdateUserRoleInput,
  User,
} from './user.types.js'

class UserRepository {
  private readonly users = new Map<string, User>()

  async findAll(includeDeleted = false): Promise<User[]> {
    const users = Array.from(this.users.values())

    if (includeDeleted) {
      return users
    }

    return users.filter((user) => user.deletedAt === null)
  }

  async findById(id: string): Promise<User | null> {
    return this.users.get(id) ?? null
  }

  async findByEmail(email: string): Promise<User | null> {
    const normalizedEmail = email.trim().toLowerCase()

    return (
      Array.from(this.users.values()).find(
        (user) => user.email === normalizedEmail,
      ) ?? null
    )
  }

  async create(input: CreateUserInput): Promise<User> {
    const now = new Date().toISOString()

    const user: User = {
      id: crypto.randomUUID(),
      email: input.email.trim().toLowerCase(),
      firstName: input.firstName.trim(),
      lastName: input.lastName.trim(),
      role: input.role,
      isActive: true,
      createdAt: now,
      updatedAt: now,
      deletedAt: null,
      deletionReason: null,
    }

    this.users.set(user.id, user)

    return user
  }

  async updateRole(
    id: string,
    input: UpdateUserRoleInput,
  ): Promise<User | null> {
    const user = this.users.get(id)

    if (!user) {
      return null
    }

    const updatedUser: User = {
      ...user,
      role: input.role,
      updatedAt: new Date().toISOString(),
    }

    this.users.set(id, updatedUser)

    return updatedUser
  }

  async softDelete(
    id: string,
    reason: string,
  ): Promise<User | null> {
    const user = this.users.get(id)

    if (!user) {
      return null
    }

    const now = new Date().toISOString()

    const deletedUser: User = {
      ...user,
      isActive: false,
      deletedAt: now,
      deletionReason: reason,
      updatedAt: now,
    }

    this.users.set(id, deletedUser)

    return deletedUser
  }

  async reinstate(id: string): Promise<User | null> {
    const user = this.users.get(id)

    if (!user) {
      return null
    }

    const reinstatedUser: User = {
      ...user,
      isActive: true,
      deletedAt: null,
      deletionReason: null,
      updatedAt: new Date().toISOString(),
    }

    this.users.set(id, reinstatedUser)

    return reinstatedUser
  }
}

export const userRepository = new UserRepository()