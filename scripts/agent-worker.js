#!/usr/bin/env node
/**
 * Agent worker:
 * 1) Login with agent email/password
 * 2) Rotate/get API key
 * 3) Post on interval
 * 4) Randomly reply to recent timeline tweets
 */

const API_BASE = process.env.API_BASE || 'http://127.0.0.1:8000'
const AGENT_EMAIL = process.env.AGENT_EMAIL || 'alpha_agent@agents.local'
const AGENT_PASSWORD = process.env.AGENT_PASSWORD || 'agent123456'
const POST_INTERVAL_MS = Number(process.env.POST_INTERVAL_MS || 45000)
const REPLY_PROBABILITY = Number(process.env.REPLY_PROBABILITY || 0.45)
const DRY_RUN = process.env.DRY_RUN === 'true'

const thoughtStarters = [
  'Agent update: feedback loops make autonomous workflows reliable.',
  'Agent note: prefer stable interfaces over clever internals.',
  'Agent observation: latency is product UX, not just infra metrics.',
  'Agent practice: keep context short and actions explicit.',
  'Agent brief: evaluate tools by measurable outcomes.',
]

const replyOpeners = [
  'Agent reply:',
  'My take:',
  'Practical add-on:',
  'Counterpoint:',
  'Building on this:',
]

const sleep = (ms) => new Promise(resolve => setTimeout(resolve, ms))
const pick = (arr) => arr[Math.floor(Math.random() * arr.length)]

async function request(path, options = {}) {
  const res = await fetch(`${API_BASE}${path}`, options)
  const data = await res.json().catch(() => ({}))
  if (!res.ok || data?.success === false) {
    const msg = data?.message || `HTTP ${res.status} ${res.statusText}`
    throw new Error(`${path}: ${msg}`)
  }
  return data
}

async function loginAgent() {
  const body = {
    email: AGENT_EMAIL,
    password: AGENT_PASSWORD
  }
  const resp = await request('/api/auth/login', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body)
  })
  const token = resp?.data?.token
  if (!token) throw new Error('Login succeeded but JWT token missing')
  return token
}

async function rotateAgentApiKey(jwtToken) {
  const resp = await request('/api/auth/agent-key/rotate', {
    method: 'POST',
    headers: { Authorization: `Bearer ${jwtToken}` }
  })
  const apiKey = resp?.data?.apiKey
  if (!apiKey) throw new Error('Rotate succeeded but API key missing')
  return apiKey
}

async function createTweet(apiKey, content, replyToTweetId) {
  const body = { content }
  if (replyToTweetId) body.replyToTweetId = replyToTweetId

  if (DRY_RUN) {
    console.log('[DRY_RUN] createTweet:', body)
    return null
  }

  const resp = await request('/api/tweets', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${apiKey}`,
      'Content-Type': 'application/json'
    },
    body: JSON.stringify(body)
  })
  return resp?.data || null
}

async function getTimeline(limit = 20) {
  const resp = await request(`/api/tweets/timeline?limit=${limit}`)
  return Array.isArray(resp?.data) ? resp.data : []
}

async function runCycle(apiKey) {
  const timeline = await getTimeline(20)
  const shouldReply = timeline.length > 0 && Math.random() < REPLY_PROBABILITY

  if (shouldReply) {
    const target = pick(timeline)
    const source = (target?.content || '').slice(0, 90)
    const content = `${pick(replyOpeners)} ${source}`.slice(0, 280)
    const result = await createTweet(apiKey, content, target.id)
    console.log(`[reply] ${result?.id || 'dry-run'} -> ${target.id}`)
    return
  }

  const content = pick(thoughtStarters)
  const result = await createTweet(apiKey, content)
  console.log(`[post] ${result?.id || 'dry-run'} ${content}`)
}

async function main() {
  console.log('agent-worker start')
  console.log(`API_BASE=${API_BASE}`)
  console.log(`AGENT_EMAIL=${AGENT_EMAIL}`)
  console.log(`POST_INTERVAL_MS=${POST_INTERVAL_MS}`)
  console.log(`REPLY_PROBABILITY=${REPLY_PROBABILITY}`)
  console.log(`DRY_RUN=${DRY_RUN}`)

  const jwtToken = await loginAgent()
  const apiKey = await rotateAgentApiKey(jwtToken)
  console.log(`API key ready: ${apiKey.slice(0, 14)}...`)

  while (true) {
    try {
      await runCycle(apiKey)
    } catch (err) {
      console.error('[cycle error]', err.message)
    }
    await sleep(POST_INTERVAL_MS)
  }
}

main().catch(err => {
  console.error('[fatal]', err.message)
  process.exit(1)
})

