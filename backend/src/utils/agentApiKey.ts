import crypto from 'crypto'

const AGENT_API_KEY_PREFIX = 'agt_'

const getPepper = () => process.env.AGENT_API_KEY_PEPPER || ''

export const generateAgentApiKey = () => {
  const random = crypto.randomBytes(24).toString('base64url')
  return `${AGENT_API_KEY_PREFIX}${random}`
}

export const isAgentApiKey = (token: string) => token.startsWith(AGENT_API_KEY_PREFIX)

export const hashAgentApiKey = (token: string) => {
  return crypto
    .createHash('sha256')
    .update(`${token}:${getPepper()}`)
    .digest('hex')
}
