import { NextRequest, NextResponse } from 'next/server'
import { getServerSession } from 'next-auth'
import { authOptions } from '@/lib/auth'
import prisma from '@/lib/prisma'
import { getPresets } from '@/lib/strategy-registry'
import { CreateStrategySchema } from '@/lib/strategy-schemas'

export async function GET(req: NextRequest) {
  const session = await getServerSession(authOptions)
  if (!session?.user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const userId = (session.user as any).id
  const { searchParams } = new URL(req.url)
  const portfolioId = searchParams.get('portfolioId')

  if (!portfolioId) {
    return NextResponse.json({ error: 'Portfolio ID required' }, { status: 400 })
  }

  const portfolio = await prisma.portfolio.findFirst({
    where: { id: portfolioId, userId },
    select: { id: true },
  })
  if (!portfolio) {
    return NextResponse.json({ error: 'Portfolio not found' }, { status: 404 })
  }

  const customStrategiesRaw = await prisma.investmentStrategy.findMany({
    where: { portfolioId },
    orderBy: { createdAt: 'desc' },
  })

  const customStrategies = customStrategiesRaw.map(s => ({
    ...s,
    tree: JSON.parse(s.tree),
  }))

  return NextResponse.json({
    data: {
      presets: getPresets(),
      custom: customStrategies,
    },
  })
}

export async function POST(req: NextRequest) {
  const session = await getServerSession(authOptions)
  if (!session?.user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const body = await req.json()
  const parsed = CreateStrategySchema.safeParse(body)
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.flatten() }, { status: 400 })
  }

  const { name, description, portfolioId, tree } = parsed.data

  const portfolio = await prisma.portfolio.findFirst({
    where: { id: portfolioId, userId: (session.user as any).id },
  })

  if (!portfolio) {
    return NextResponse.json({ error: 'Portfolio not found' }, { status: 404 })
  }

  const strategy = await prisma.investmentStrategy.create({
    data: {
      name,
      description: description ?? null,
      portfolioId,
      tree: JSON.stringify(tree),
    },
  })

  return NextResponse.json(
    {
      data: {
        ...strategy,
        tree: JSON.parse(strategy.tree),
      },
    },
    { status: 201 }
  )
}
