// prisma/seed.ts - Creates initial admin user (+ optional JSON list of extra family logins)
import { PrismaClient } from '@prisma/client'
import bcrypt from 'bcryptjs'

const prisma = new PrismaClient()

type SeedUserSpec = {
  email: string
  password: string
  name: string
  role?: 'user' | 'admin'
}

function parseSeedUsersJson(): SeedUserSpec[] {
  const raw = process.env.SEED_USERS_JSON?.trim()
  if (!raw) return []
  try {
    const parsed = JSON.parse(raw) as unknown
    if (!Array.isArray(parsed)) {
      console.warn('⚠️  SEED_USERS_JSON must be a JSON array — ignoring')
      return []
    }
    return parsed.filter(
      (row): row is SeedUserSpec =>
        typeof row === 'object' &&
        row !== null &&
        typeof (row as SeedUserSpec).email === 'string' &&
        typeof (row as SeedUserSpec).password === 'string' &&
        typeof (row as SeedUserSpec).name === 'string'
    )
  } catch {
    console.warn('⚠️  SEED_USERS_JSON is invalid JSON — ignoring')
    return []
  }
}

async function main() {
  const hashedPassword = await bcrypt.hash(process.env.SEED_PASSWORD || 'admin123', 12)

  const user = await prisma.user.upsert({
    where: { email: process.env.SEED_EMAIL || 'admin@family.local' },
    update: {
      password: hashedPassword,
      name: process.env.SEED_NAME || 'Admin',
    },
    create: {
      email: process.env.SEED_EMAIL || 'admin@family.local',
      password: hashedPassword,
      name: process.env.SEED_NAME || 'Admin',
      role: 'admin',
    },
  })

  console.log('✅ Seeded user:', user.email)

  const extras = parseSeedUsersJson()
  for (const spec of extras) {
    if (spec.email === user.email) continue
    const hash = await bcrypt.hash(spec.password, 12)
    const u = await prisma.user.upsert({
      where: { email: spec.email },
      update: { password: hash, name: spec.name, role: spec.role ?? 'user' },
      create: {
        email: spec.email,
        password: hash,
        name: spec.name,
        role: spec.role ?? 'user',
      },
    })
    console.log('✅ Seeded extra user:', u.email)
  }

  // Create a sample portfolio
  const portfolio = await prisma.portfolio.upsert({
    where: { id: 'sample-portfolio' },
    update: {},
    create: {
      id: 'sample-portfolio',
      name: 'Main Portfolio',
      ownerName: user.name,
      baseCurrency: 'USD',
      description: 'Primary investment portfolio',
      userId: user.id,
    },
  })

  console.log('✅ Seeded portfolio:', portfolio.name)
}

main()
  .catch(console.error)
  .finally(() => prisma.$disconnect())
