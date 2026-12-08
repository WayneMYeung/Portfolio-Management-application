// src/app/api/holdings/route.ts
import { NextRequest, NextResponse } from 'next/server'
import { getServerSession } from 'next-auth'
import { authOptions } from '@/lib/auth'
import prisma from '@/lib/prisma'
import { z } from 'zod'
import { backfillPriceHistory, fetchMarketPrice } from '@/lib/market-data'

const ASSET_TYPE_ENUM = z.enum([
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

const HoldingSchema = z.object({
  portfolioId: z.string().min(1),
  assetName: z.string().min(1).max(200),
  ticker: z.string().max(20).nullable().optional(),
  assetType: ASSET_TYPE_ENUM,
  quantity: z.number().positive(),
  purchasePrice: z.number().positive(),
  currency: z.string().length(3),
  purchaseDate: z.string().datetime().or(z.string().regex(/^\d{4}-\d{2}-\d{2}$/)),
  manualPrice: z.number().positive().nullable().optional(),
  maturityDate: z.string().datetime().or(z.string().regex(/^\d{4}-\d{2}-\d{2}$/)).nullable().optional(),
  expectedApr: z.number().min(0).max(1000).nullable().optional(),
  targetBuyPrice: z.number().positive().nullable().optional(),
  targetSellPrice: z.number().positive().nullable().optional(),
  entity: z.string().max(80).nullable().optional(),
  domicile: z.string().max(80).nullable().optional(),
  riskLevel: z.number().int().min(1).max(5).nullable().optional(),
  notes: z.string().max(1000).nullable().optional(),
})

export async function GET(req: NextRequest) {
  const session = await getServerSession(authOptions)
  if (!session?.user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const { searchParams } = new URL(req.url)
  const portfolioId = searchParams.get('portfolioId')

  const userId = (session.user as any).id

  if (portfolioId) {
    const portfolio = await prisma.portfolio.findFirst({ where: { id: portfolioId, userId } })
    if (!portfolio) return NextResponse.json({ error: 'Not found' }, { status: 404 })
  }

  const holdings = await prisma.holding.findMany({
    where: {
      isActive: true,
      portfolio: { userId },
      ...(portfolioId ? { portfolioId } : {}),
    },
    orderBy: { createdAt: 'desc' },
  })

  return NextResponse.json({ data: holdings })
}

export async function POST(req: NextRequest) {
  const session = await getServerSession(authOptions)
  if (!session?.user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const userId = (session.user as any).id
  const body = await req.json()
  const parsed = HoldingSchema.safeParse(body)

  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.flatten() }, { status: 400 })
  }

  const portfolio = await prisma.portfolio.findFirst({
    where: { id: parsed.data.portfolioId, userId },
  })
  if (!portfolio) return NextResponse.json({ error: 'Portfolio not found' }, { status: 404 })

  const purchaseDate = new Date(parsed.data.purchaseDate)

  // Immediately fetch live quote when ticker is provided and no manual override is set
  let initialCurrentPrice: number | null =
    parsed.data.assetType === 'CASH' && parsed.data.purchasePrice === 1 ? 1 : null
  if (parsed.data.ticker && parsed.data.manualPrice == null) {
    const quote = await fetchMarketPrice(parsed.data.ticker).catch(() => null)
    if (quote?.price) {
      initialCurrentPrice = quote.price
    }
  }

  const holding = await prisma.$transaction(async tx => {
    const h = await tx.holding.create({
      data: {
        ...parsed.data,
        purchaseDate,
        ticker: parsed.data.ticker ?? null,
        currentPrice: initialCurrentPrice,
        manualPrice: parsed.data.manualPrice ?? null,
        maturityDate: parsed.data.maturityDate ? new Date(parsed.data.maturityDate) : null,
        expectedApr: parsed.data.expectedApr ?? null,
        targetBuyPrice: parsed.data.targetBuyPrice ?? null,
        targetSellPrice: parsed.data.targetSellPrice ?? null,
        entity: parsed.data.entity ?? null,
        domicile: parsed.data.domicile ?? null,
        riskLevel: parsed.data.riskLevel ?? null,
        notes: parsed.data.notes ?? null,
      },
    })

    await tx.transaction.create({
      data: {
        holdingId: h.id,
        type: 'BUY',
        quantity: parsed.data.quantity,
        price: parsed.data.purchasePrice,
        date: purchaseDate,
        notes: 'Initial position',
      },
    })

    return h
  })

  // Trigger historical backfill in background (back to purchaseDate)
  if (holding.ticker) {
    backfillPriceHistory(holding.ticker, holding.id, purchaseDate).catch(console.error)
  }

  return NextResponse.json({ data: holding }, { status: 201 })
}
