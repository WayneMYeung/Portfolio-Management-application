import { NextRequest, NextResponse } from 'next/server'
import { getServerSession } from 'next-auth'
import { z } from 'zod'
import { authOptions } from '@/lib/auth'
import prisma from '@/lib/prisma'

const ImportRowSchema = z.object({
  assetName: z.string().min(1).max(200),
  ticker: z.string().max(20).nullable().optional(),
  assetType: z.enum([
    'STOCK',
    'ETF',
    'CASH',
    'FIXED_INCOME',
    'WEALTH_INSURANCE',
    'CRYPTO',
    'STRUCTURED',
    'TIME_DEPOSIT',
    'DERIVATIVE',
  ]),
  quantity: z.number().positive(),
  purchasePrice: z.number().positive(),
  currency: z.string().length(3),
  purchaseDate: z.string().datetime().or(z.string().regex(/^\d{4}-\d{2}-\d{2}$/)),
  notes: z.string().max(1000).nullable().optional(),
})

const ImportBodySchema = z.object({
  portfolioId: z.string().min(1),
  rows: z.array(ImportRowSchema).min(1).max(500),
})

export async function POST(req: NextRequest) {
  const session = await getServerSession(authOptions)
  if (!session?.user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const userId = (session.user as { id: string }).id
  const body = await req.json()
  const parsed = ImportBodySchema.safeParse(body)
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.flatten() }, { status: 400 })
  }

  const { portfolioId, rows } = parsed.data
  const portfolio = await prisma.portfolio.findFirst({
    where: { id: portfolioId, userId },
    select: { id: true },
  })
  if (!portfolio) return NextResponse.json({ error: 'Portfolio not found' }, { status: 404 })

  const created = await prisma.$transaction(async tx => {
    const holdings = []
    for (const row of rows) {
      const date = new Date(row.purchaseDate)
      const h = await tx.holding.create({
        data: {
          portfolioId,
          assetName: row.assetName,
          ticker: row.ticker ?? null,
          assetType: row.assetType,
          quantity: row.quantity,
          purchasePrice: row.purchasePrice,
          currency: row.currency.toUpperCase(),
          purchaseDate: date,
          notes: row.notes ?? null,
        },
      })

      await tx.transaction.create({
        data: {
          holdingId: h.id,
          type: 'BUY',
          quantity: row.quantity,
          price: row.purchasePrice,
          fees: 0,
          date,
          notes: 'Imported via CSV',
        },
      })

      holdings.push(h)
    }
    return holdings
  })

  return NextResponse.json({ data: { imported: created.length } }, { status: 201 })
}
