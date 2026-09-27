import jwt from 'jsonwebtoken'
import type { JwtPayload } from './auth.types.js'
import type { User } from '../users/user.types.js'

export class AuthService {
  createAccessToken(user: User): string {
    const secret = process.env.JWT_SECRET

    if (!secret) {
      throw new Error('JWT_SECRET is not configured')
    }

    const payload: JwtPayload = {
      sub: user.id,
      email: user.email,
      role: user.role,
      firstName: user.firstName,
      lastName: user.lastName,
    }

    const options: jwt.SignOptions = {
      expiresIn: '8h',
    }

    return jwt.sign(payload, secret, options)
  }
}
