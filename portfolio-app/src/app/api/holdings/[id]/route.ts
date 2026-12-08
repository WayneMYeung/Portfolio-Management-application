// src/app/api/holdings/[id]/route.ts
import { NextRequest, NextResponse } from 'next/server'
import { getServerSession } from 'next-auth'
import { authOptions } from '@/lib/auth'
import prisma from '@/lib/prisma'
import { z } from 'zod'

const UpdateHoldingSchema = z.object({
  assetName: z.string().min(1).max(200).optional(),
  ticker: z.string().max(20).nullable().optional(),
  assetType: z
    .enum([
      'STOCK',
      'ETF',
      'CASH',
      'FIXED_INCOME',
      'WEALTH_INSURANCE',
      'CRYPTO',
      'STRUCTURED',
      'TIME_DEPOSIT',
      'DERIVATIVE',
    ])
    .optional(),
  quantity: z.number().positive().optional(),
  purchasePrice: z.number().positive().optional(),
  currency: z.string().length(3).optional(),
  purchaseDate: z.string().optional(),
  currentPrice: z.number().positive().nullable().optional(),
  manualPrice: z.number().positive().nullable().optional(),
  maturityDate: z.string().datetime().or(z.string().regex(/^\d{4}-\d{2}-\d{2}$/)).nullable().optional(),
  expectedApr: z.number().min(0).max(1000).nullable().optional(),
  targetBuyPrice: z.number().positive().nullable().optional(),
  targetSellPrice: z.number().positive().nullable().optional(),
  entity: z.string().max(80).nullable().optional(),
  domicile: z.string().max(80).nullable().optional(),
  riskLevel: z.number().int().min(1).max(5).nullable().optional(),
  notes: z.string().max(1000).nullable().optional(),
  strategyBucketId: z.string().max(100).nullable().optional(),
  isActive: z.boolean().optional(),
})

async function getHolding(id: string, userId: string) {
  return prisma.holding.findFirst({
    where: { id, portfolio: { userId } },
  })
}

export async function GET(req: NextRequest, { params }: { params: { id: string } }) {
  const session = await getServerSession(authOptions)
  if (!session?.user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const holding = await getHolding(params.id, (session.user as any).id)
  if (!holding) return NextResponse.json({ error: 'Not found' }, { status: 404 })

  return NextResponse.json({ data: holding })
}

export async function PATCH(req: NextRequest, { params }: { params: { id: string } }) {
  const session = await getServerSession(authOptions)
  if (!session?.user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const userId = (session.user as any).id
  const existing = await getHolding(params.id, userId)
  if (!existing) return NextResponse.json({ error: 'Not found' }, { status: 404 })

  const body = await req.json()
  const parsed = UpdateHoldingSchema.safeParse(body)
  if (!parsed.success) return NextResponse.json({ error: parsed.error.flatten() }, { status: 400 })

  const updated = await prisma.holding.update({
    where: { id: params.id },
    data: {
      ...parsed.data,
      ...(parsed.data.purchaseDate ? { purchaseDate: new Date(parsed.data.purchaseDate) } : {}),
      ...(parsed.data.maturityDate !== undefined
        ? { maturityDate: parsed.data.maturityDate ? new Date(parsed.data.maturityDate) : null }
        : {}),
    },
  })

  return NextResponse.json({ data: updated })
}

export async function DELETE(req: NextRequest, { params }: { params: { id: string } }) {
  const session = await getServerSession(authOptions)
  if (!session?.user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const userId = (session.user as any).id
  const existing = await getHolding(params.id, userId)
  if (!existing) return NextResponse.json({ error: 'Not found' }, { status: 404 })

  // Soft delete
  await prisma.holding.update({ where: { id: params.id }, data: { isActive: false } })

  return NextResponse.json({ message: 'Deleted' })
}
