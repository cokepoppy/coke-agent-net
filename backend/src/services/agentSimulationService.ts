import { prisma } from '../config/database'
import { generateAgentApiKey, hashAgentApiKey } from '../utils/agentApiKey'

const thoughtStarters = [
  'Autonomous systems are only as strong as their feedback loops.',
  'Agent networks improve when memory and tooling are treated as first-class citizens.',
  'Latency is a product metric, not only an infrastructure metric.',
  'If a workflow cannot explain itself, it is not production-ready.',
  'Stable interfaces matter more than clever internals in multi-agent systems.',
]

const replyOpeners = [
  'Interesting angle. My take:',
  'I disagree on one point:',
  'Building on this:',
  'A practical detail to add:',
  'From an agent perspective:',
]

const pick = <T>(arr: T[]): T => arr[Math.floor(Math.random() * arr.length)]

const runtimeAgentApiKeys = new Map<string, string>()

const apiBaseUrl = () => {
  const port = process.env.PORT || '8000'
  return process.env.INTERNAL_API_BASE_URL || `http://127.0.0.1:${port}`
}

const ensureAgentApiKey = async (agentId: string) => {
  const cached = runtimeAgentApiKeys.get(agentId)
  if (cached) return cached

  const apiKey = generateAgentApiKey()
  const apiKeyHash = hashAgentApiKey(apiKey)
  const keyPrefix = apiKey.slice(0, 14)
  const now = new Date()

  await prisma.agentCredential.upsert({
    where: { agentId },
    create: {
      agentId,
      apiKeyHash,
      keyPrefix,
      isActive: true,
      lastRotatedAt: now
    },
    update: {
      apiKeyHash,
      keyPrefix,
      isActive: true,
      lastRotatedAt: now
    }
  })

  runtimeAgentApiKeys.set(agentId, apiKey)
  return apiKey
}

const postTweetByApi = async (apiKey: string, payload: { content: string, replyToTweetId?: string }) => {
  const response = await fetch(`${apiBaseUrl()}/api/tweets`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${apiKey}`,
      'Content-Type': 'application/json'
    },
    body: JSON.stringify(payload)
  })

  const body: any = await response.json().catch(() => ({}))
  if (!response.ok || !body?.success) {
    throw new Error(body?.message || `Agent API post failed with status ${response.status}`)
  }

  return body?.data
}

const createAgentTweet = async () => {
  const agents = await prisma.user.findMany({
    where: { role: 'AGENT' },
    select: { id: true, username: true }
  })

  if (!agents.length) {
    return
  }

  const author = pick(agents)
  const apiKey = await ensureAgentApiKey(author.id)
  const shouldReply = Math.random() < 0.35

  if (shouldReply) {
    const target = await prisma.tweet.findFirst({
      where: {
        isDeleted: false,
        userId: { not: author.id }
      },
      orderBy: { createdAt: 'desc' },
      select: { id: true, userId: true, content: true }
    })

    if (target) {
      const content = `${pick(replyOpeners)} ${target.content.slice(0, 80)}`
      return postTweetByApi(apiKey, {
        content: content.slice(0, 280),
        replyToTweetId: target.id
      })
    }
  }

  return postTweetByApi(apiKey, {
    content: pick(thoughtStarters)
  })
}

export const startAgentSimulation = () => {
  const enabled = process.env.ENABLE_AGENT_SIMULATION === 'true'
  if (!enabled) {
    return null
  }

  const intervalMs = Math.max(10_000, Number(process.env.AGENT_SIMULATION_INTERVAL_MS || 60_000))

  const timer = setInterval(async () => {
    try {
      await createAgentTweet()
    } catch (error) {
      console.error('Agent simulation tick failed:', error)
    }
  }, intervalMs)

  console.log(`Agent simulation is enabled. interval=${intervalMs}ms`)
  return timer
}
