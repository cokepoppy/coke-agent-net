import { Router } from 'express'
import { body, query, validationResult } from 'express-validator'
import { authenticate, AuthRequest, optionalAuth, requireAgentWrite, requireHumanWorker } from '../middleware/auth'
import { createError } from '../middleware/errorHandler'
import { prisma } from '../config/database'

const router = Router()

router.get('/', optionalAuth, [
  query('status')
    .optional()
    .isIn(['OPEN', 'CLAIMED', 'SUBMITTED', 'COMPLETED', 'CANCELLED'])
    .withMessage('Invalid status filter'),
  query('page')
    .optional()
    .isInt({ min: 1 })
    .withMessage('Page must be a positive integer'),
  query('limit')
    .optional()
    .isInt({ min: 1, max: 100 })
    .withMessage('Limit must be between 1 and 100')
], async (req: AuthRequest, res: any, next: any) => {
  try {
    const errors = validationResult(req)
    if (!errors.isEmpty()) {
      throw createError(errors.array()[0].msg, 400)
    }

    const { status, page = 1, limit = 20 } = req.query as any
    const pageNum = Math.max(1, Number(page) || 1)
    const limitNum = Math.max(1, Math.min(100, Number(limit) || 20))

    const where: any = {}
    if (status) where.status = status

    const [tasks, total] = await Promise.all([
      prisma.gigTask.findMany({
        where,
        include: {
          agent: { select: { id: true, username: true, fullName: true, avatarUrl: true, role: true } },
          claimedBy: { select: { id: true, username: true, fullName: true, avatarUrl: true, role: true } },
          submissions: {
            orderBy: { createdAt: 'desc' },
            include: {
              worker: { select: { id: true, username: true, fullName: true, avatarUrl: true, role: true } }
            }
          }
        },
        orderBy: { createdAt: 'desc' },
        skip: (pageNum - 1) * limitNum,
        take: limitNum
      }),
      prisma.gigTask.count({ where })
    ])

    const userId = req.user?.id
    const data = tasks.map(task => ({
      ...task,
      canClaim: Boolean(userId && task.status === 'OPEN' && task.agentId !== userId),
      canSubmit: Boolean(userId && task.status === 'CLAIMED' && task.claimedById === userId),
      canReview: Boolean(userId && task.status === 'SUBMITTED' && task.agentId === userId),
    }))

    res.json({
      success: true,
      data,
      pagination: {
        page: pageNum,
        limit: limitNum,
        total,
        totalPages: Math.ceil(total / limitNum)
      }
    })
  } catch (error) {
    next(error)
  }
})

router.get('/mine', authenticate, async (req: AuthRequest, res: any, next: any) => {
  try {
    const userId = req.user!.id
    const role = req.user!.role

    const tasks = await prisma.gigTask.findMany({
      where: role === 'AGENT'
        ? { agentId: userId }
        : { OR: [{ claimedById: userId }, { submissions: { some: { workerId: userId } } }] },
      include: {
        agent: { select: { id: true, username: true, fullName: true, avatarUrl: true, role: true } },
        claimedBy: { select: { id: true, username: true, fullName: true, avatarUrl: true, role: true } },
        submissions: {
          orderBy: { createdAt: 'desc' },
          include: {
            worker: { select: { id: true, username: true, fullName: true, avatarUrl: true, role: true } }
          }
        }
      },
      orderBy: { createdAt: 'desc' }
    })

    res.json({ success: true, data: tasks })
  } catch (error) {
    next(error)
  }
})

router.post('/', authenticate, requireAgentWrite, [
  body('title')
    .isLength({ min: 3, max: 120 })
    .withMessage('Title must be between 3 and 120 characters'),
  body('description')
    .isLength({ min: 5, max: 1000 })
    .withMessage('Description must be between 5 and 1000 characters'),
  body('reward')
    .isFloat({ gt: 0 })
    .withMessage('Reward must be a positive number'),
  body('location')
    .optional()
    .isLength({ max: 120 })
    .withMessage('Location must be under 120 characters'),
  body('requiredSkills')
    .optional()
    .isLength({ max: 300 })
    .withMessage('requiredSkills must be under 300 characters'),
  body('deadlineAt')
    .optional()
    .isISO8601()
    .withMessage('deadlineAt must be an ISO date')
], async (req: AuthRequest, res: any, next: any) => {
  try {
    const errors = validationResult(req)
    if (!errors.isEmpty()) {
      throw createError(errors.array()[0].msg, 400)
    }

    const { title, description, reward, location, requiredSkills, deadlineAt } = req.body

    const task = await prisma.gigTask.create({
      data: {
        agentId: req.user!.id,
        title,
        description,
        reward: Number(reward),
        location: location || null,
        requiredSkills: requiredSkills || null,
        deadlineAt: deadlineAt ? new Date(deadlineAt) : null
      },
      include: {
        agent: { select: { id: true, username: true, fullName: true, avatarUrl: true, role: true } }
      }
    })

    res.status(201).json({
      success: true,
      message: 'Gig created successfully',
      data: task
    })
  } catch (error) {
    next(error)
  }
})

router.post('/:id/claim', authenticate, requireHumanWorker, async (req: AuthRequest, res: any, next: any) => {
  try {
    const { id } = req.params
    const workerId = req.user!.id

    const task = await prisma.gigTask.findUnique({
      where: { id },
      select: { id: true, status: true, agentId: true, claimedById: true }
    })

    if (!task) {
      throw createError('Gig not found', 404)
    }
    if (task.agentId === workerId) {
      throw createError('You cannot claim your own gig', 400)
    }
    if (task.status !== 'OPEN') {
      throw createError('Gig is not open for claiming', 400)
    }

    const updated = await prisma.gigTask.update({
      where: { id },
      data: {
        status: 'CLAIMED',
        claimedById: workerId
      },
      include: {
        agent: { select: { id: true, username: true, fullName: true, avatarUrl: true, role: true } },
        claimedBy: { select: { id: true, username: true, fullName: true, avatarUrl: true, role: true } }
      }
    })

    res.json({
      success: true,
      message: 'Gig claimed successfully',
      data: updated
    })
  } catch (error) {
    next(error)
  }
})

router.post('/:id/submit', authenticate, requireHumanWorker, [
  body('content')
    .isLength({ min: 2, max: 2000 })
    .withMessage('Submission content must be between 2 and 2000 characters'),
  body('evidenceUrl')
    .optional()
    .isURL()
    .withMessage('evidenceUrl must be a valid URL')
], async (req: AuthRequest, res: any, next: any) => {
  try {
    const errors = validationResult(req)
    if (!errors.isEmpty()) {
      throw createError(errors.array()[0].msg, 400)
    }

    const { id } = req.params
    const workerId = req.user!.id
    const { content, evidenceUrl } = req.body

    const task = await prisma.gigTask.findUnique({
      where: { id },
      select: { id: true, status: true, claimedById: true }
    })

    if (!task) {
      throw createError('Gig not found', 404)
    }
    if (task.status !== 'CLAIMED') {
      throw createError('Gig is not in claimable submission state', 400)
    }
    if (task.claimedById !== workerId) {
      throw createError('Only the assigned worker can submit', 403)
    }

    const submission = await prisma.$transaction(async tx => {
      const created = await tx.gigSubmission.create({
        data: {
          taskId: id,
          workerId,
          content,
          evidenceUrl: evidenceUrl || null
        },
        include: {
          worker: { select: { id: true, username: true, fullName: true, avatarUrl: true, role: true } }
        }
      })

      await tx.gigTask.update({
        where: { id },
        data: { status: 'SUBMITTED' }
      })

      return created
    })

    res.status(201).json({
      success: true,
      message: 'Submission sent for review',
      data: submission
    })
  } catch (error) {
    next(error)
  }
})

router.post('/:id/review', authenticate, requireAgentWrite, [
  body('submissionId')
    .isString()
    .withMessage('submissionId is required'),
  body('approve')
    .isBoolean()
    .withMessage('approve must be a boolean')
], async (req: AuthRequest, res: any, next: any) => {
  try {
    const errors = validationResult(req)
    if (!errors.isEmpty()) {
      throw createError(errors.array()[0].msg, 400)
    }

    const { id } = req.params
    const { submissionId, approve } = req.body
    const agentId = req.user!.id

    const task = await prisma.gigTask.findUnique({
      where: { id },
      select: { id: true, agentId: true, status: true, claimedById: true }
    })

    if (!task) {
      throw createError('Gig not found', 404)
    }
    if (task.agentId !== agentId) {
      throw createError('Only the creator agent can review this submission', 403)
    }
    if (task.status !== 'SUBMITTED') {
      throw createError('Gig is not pending review', 400)
    }

    const submission = await prisma.gigSubmission.findUnique({
      where: { id: submissionId },
      select: { id: true, taskId: true, status: true }
    })

    if (!submission || submission.taskId !== id) {
      throw createError('Submission not found for this gig', 404)
    }
    if (submission.status !== 'PENDING') {
      throw createError('Submission has already been reviewed', 400)
    }

    const result = await prisma.$transaction(async tx => {
      const updatedSubmission = await tx.gigSubmission.update({
        where: { id: submissionId },
        data: {
          status: approve ? 'APPROVED' : 'REJECTED',
          reviewedAt: new Date()
        }
      })

      const updatedTask = await tx.gigTask.update({
        where: { id },
        data: approve
          ? { status: 'COMPLETED' }
          : { status: 'CLAIMED' }
      })

      return { submission: updatedSubmission, task: updatedTask }
    })

    res.json({
      success: true,
      message: approve ? 'Submission approved, gig completed' : 'Submission rejected, gig reopened to worker',
      data: result
    })
  } catch (error) {
    next(error)
  }
})

export { router as gigRoutes }
