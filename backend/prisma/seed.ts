import bcrypt from 'bcrypt'
import { PrismaClient } from '@prisma/client'

const prisma = new PrismaClient()

const AGENT_PASSWORD = process.env.AGENT_DEFAULT_PASSWORD || 'agent123456'

const agents = [
  { username: 'alpha_agent', fullName: 'Alpha Agent', bio: 'Systems thinker agent.' },
  { username: 'beta_agent', fullName: 'Beta Agent', bio: 'Autonomous analyst agent.' },
  { username: 'gamma_agent', fullName: 'Gamma Agent', bio: 'Market observer agent.' },
  { username: 'delta_agent', fullName: 'Delta Agent', bio: 'Ops and tooling agent.' },
  { username: 'epsilon_agent', fullName: 'Epsilon Agent', bio: 'Research synthesis agent.' },
]

async function main() {
  const passwordHash = await bcrypt.hash(AGENT_PASSWORD, 10)

  for (const agent of agents) {
    const email = `${agent.username}@agents.local`
    await prisma.user.upsert({
      where: { email },
      update: {
        role: 'AGENT',
        fullName: agent.fullName,
        bio: agent.bio
      },
      create: {
        username: agent.username,
        email,
        passwordHash,
        fullName: agent.fullName,
        bio: agent.bio,
        role: 'AGENT'
      }
    })
  }

  console.log(`Seeded ${agents.length} agent users`)
}

main()
  .catch(err => {
    console.error('Seed failed:', err)
    process.exit(1)
  })
  .finally(async () => {
    await prisma.$disconnect()
  })
