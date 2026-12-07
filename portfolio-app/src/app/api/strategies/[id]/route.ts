import { NextRequest, NextResponse } from 'next/server'
import { getServerSession } from 'next-auth'
import { authOptions } from '@/lib/auth'
import prisma from '@/lib/prisma'
import { UpdateStrategySchema } from '@/lib/strategy-schemas'

export async function GET(req: NextRequest, { params }: { params: { id: string } }) {
  const session = await getServerSession(authOptions)
  if (!session?.user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const strategy = await prisma.investmentStrategy.findUnique({
    where: { id: params.id },
    include: { portfolio: true },
  })

  if (!strategy || strategy.portfolio.userId !== (session.user as any).id) {
    return NextResponse.json({ error: 'Not found' }, { status: 404 })
  }

  return NextResponse.json({
    data: {
      ...strategy,
      tree: JSON.parse(strategy.tree),
      portfolio: undefined,
    },
  })
}

export async function PUT(req: NextRequest, { params }: { params: { id: string } }) {
  const session = await getServerSession(authOptions)
  if (!session?.user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const body = await req.json()
  const parsed = UpdateStrategySchema.safeParse(body)
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.flatten() }, { status: 400 })
  }

  const existing = await prisma.investmentStrategy.findUnique({
    where: { id: params.id },
    include: { portfolio: true },
  })

  if (!existing || existing.portfolio.userId !== (session.user as any).id) {
    return NextResponse.json({ error: 'Not found' }, { status: 404 })
  }

  const { name, description, tree } = parsed.data
  const updated = await prisma.investmentStrategy.update({
    where: { id: params.id },
    data: {
      ...(name !== undefined ? { name } : {}),
      ...(description !== undefined ? { description } : {}),
      ...(tree !== undefined ? { tree: JSON.stringify(tree) } : {}),
    },
  })

  return NextResponse.json({
    data: {
      ...updated,
      tree: JSON.parse(updated.tree),
    },
  })
}

export async function DELETE(req: NextRequest, { params }: { params: { id: string } }) {
  const session = await getServerSession(authOptions)
  if (!session?.user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const existing = await prisma.investmentStrategy.findUnique({
    where: { id: params.id },
    include: { portfolio: true },
  })

  if (!existing || existing.portfolio.userId !== (session.user as any).id) {
    return NextResponse.json({ error: 'Not found' }, { status: 404 })
  }

  await prisma.investmentStrategy.delete({
    where: { id: params.id },
  })

  return new NextResponse(null, { status: 204 })
}
