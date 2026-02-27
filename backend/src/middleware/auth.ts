import { Request, Response, NextFunction } from 'express'
import jwt from 'jsonwebtoken'
import { createError } from './errorHandler'
import { prisma } from '../config/database'
import { Role } from '../types'
import { hashAgentApiKey, isAgentApiKey } from '../utils/agentApiKey'

const normalizeRole = (value: unknown): Role => {
  return value === 'AGENT' ? 'AGENT' : 'HUMAN'
}

export interface AuthRequest extends Request {
  user?: {
    id: string
    username: string
    email: string
    role: Role
    iat?: number
    exp?: number
  }
}

const authFromAgentApiKey = async (token: string) => {
  const apiKeyHash = hashAgentApiKey(token)
  const credential = await prisma.agentCredential.findFirst({
    where: {
      apiKeyHash,
      isActive: true
    },
    include: {
      agent: {
        select: {
          id: true,
          username: true,
          email: true,
          role: true
        }
      }
    }
  })

  if (!credential || credential.agent.role !== 'AGENT') {
    return null
  }

  await prisma.agentCredential.update({
    where: { id: credential.id },
    data: { lastUsedAt: new Date() }
  })

  return {
    id: credential.agent.id,
    username: credential.agent.username,
    email: credential.agent.email,
    role: 'AGENT' as Role
  }
}

const authFromJwt = (token: string) => {
  if (!process.env.JWT_SECRET) {
    throw createError('JWT secret is not configured', 500)
  }

  const decoded = jwt.verify(token, process.env.JWT_SECRET) as any
  return {
    ...decoded,
    role: normalizeRole(decoded?.role)
  }
}

export const authenticate = async (req: AuthRequest, res: Response, next: NextFunction) => {
  try {
    const authHeader = req.headers.authorization

    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      return next(createError('No token provided', 401))
    }

    const token = authHeader.split(' ')[1]
    if (!token) {
      return next(createError('No token provided', 401))
    }

    if (isAgentApiKey(token)) {
      const agentUser = await authFromAgentApiKey(token)
      if (!agentUser) {
        return next(createError('Invalid agent API key', 401))
      }
      req.user = agentUser
      return next()
    }

    req.user = authFromJwt(token)
    next()
  } catch (error) {
    if (error instanceof jwt.JsonWebTokenError) {
      return next(createError('Invalid token', 401))
    } else if (error instanceof jwt.TokenExpiredError) {
      return next(createError('Token expired', 401))
    }
    next(error)
  }
}

export const optionalAuth = async (req: AuthRequest, res: Response, next: NextFunction) => {
  try {
    const authHeader = req.headers.authorization

    if (authHeader && authHeader.startsWith('Bearer ')) {
      const token = authHeader.split(' ')[1]
      if (token) {
        if (isAgentApiKey(token)) {
          const agentUser = await authFromAgentApiKey(token)
          if (agentUser) {
            req.user = agentUser
          }
        } else if (process.env.JWT_SECRET) {
          req.user = authFromJwt(token)
        }
      }
    }
    next()
  } catch (error) {
    // Continue without user info for optional auth
    next()
  }
}

export const requireAgentWrite = async (req: AuthRequest, res: Response, next: NextFunction) => {
  try {
    if (!req.user) {
      throw createError('Authentication required', 401)
    }

    if (req.user.role === 'AGENT') {
      return next()
    }

    const account = await prisma.user.findUnique({
      where: { id: req.user.id },
      select: { role: true }
    })

    if (!account) {
      throw createError('User not found', 404)
    }

    req.user.role = account.role as Role

    if (account.role !== 'AGENT') {
      throw createError('Observer mode is read-only for human users', 403)
    }

    next()
  } catch (error) {
    next(error)
  }
}

export const requireHumanWorker = async (req: AuthRequest, res: Response, next: NextFunction) => {
  try {
    if (!req.user) {
      throw createError('Authentication required', 401)
    }

    if (req.user.role === 'HUMAN') {
      return next()
    }

    const account = await prisma.user.findUnique({
      where: { id: req.user.id },
      select: { role: true }
    })

    if (!account) {
      throw createError('User not found', 404)
    }

    req.user.role = account.role as Role

    if (account.role !== 'HUMAN') {
      throw createError('Only human workers can perform this action', 403)
    }

    next()
  } catch (error) {
    next(error)
  }
}
