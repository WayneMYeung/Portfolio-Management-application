import { NextRequest, NextResponse } from 'next/server'
import { getServerSession } from 'next-auth'
import { z } from 'zod'
import { authOptions } from '@/lib/auth'
import prisma from '@/lib/prisma'
import { OversellError } from '@/lib/transactions'
import { syncHoldingFromTransactions } from '@/lib/holding-transactions'

const ImportTxRowSchema = z
  .object({
    date: z.string().datetime().or(z.string().regex(/^\d{4}-\d{2}-\d{2}$/)),
    assetName: z.string().min(1).max(200),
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
      .default('STOCK'),
    type: z.enum(['BUY', 'SELL', 'DIVIDEND']),
    quantity: z.number().nonnegative().default(0),
    price: z.number().nonnegative(),
    fees: z.number().nonnegative().default(0),
    currency: z.string().length(3).default('USD'),
    notes: z.string().max(1000).nullable().optional(),
  })
  .refine(r => r.type === 'DIVIDEND' || r.quantity > 0, {
    message: 'Quantity must be positive for BUY and SELL',
    path: ['quantity'],
  })

const ImportTxBodySchema = z.object({
  portfolioId: z.string().min(1),
  rows: z.array(ImportTxRowSchema).min(1).max(1000),
})

export async function POST(req: NextRequest) {
  const session = await getServerSession(authOptions)
  if (!session?.user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const userId = (session.user as { id: string }).id
  const body = await req.json()
  const parsed = ImportTxBodySchema.safeParse(body)
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.flatten() }, { status: 400 })
  }

  const { portfolioId, rows } = parsed.data
  const portfolio = await prisma.portfolio.findFirst({
    where: { id: portfolioId, userId },
    include: { holdings: { where: { isActive: true } } },
  })
  if (!portfolio) return NextResponse.json({ error: 'Portfolio not found' }, { status: 404 })

  try {
    const result = await prisma.$transaction(async tx => {
      const byKey = new Map<string, { id: string; purchasePrice: number }>()
      for (const h of portfolio.holdings) {
        if (h.ticker) byKey.set(`T:${h.ticker.toUpperCase()}`, { id: h.id, purchasePrice: h.purchasePrice })
        byKey.set(`N:${h.assetName.toLowerCase()}`, { id: h.id, purchasePrice: h.purchasePrice })
      }

      const touchedHoldings = new Map<string, number>()
      let createdHoldings = 0

      // Sort chronologically so BUY creates holding before SELL/DIVIDEND
      const sortedRows = [...rows].sort(
        (a, b) => new Date(a.date).getTime() - new Date(b.date).getTime()
      )

      for (const row of sortedRows) {
        const tickerUpper = row.ticker?.toUpperCase() || null
        let existing =
          (tickerUpper ? byKey.get(`T:${tickerUpper}`) : undefined) ??
          byKey.get(`N:${row.assetName.toLowerCase()}`)

        if (!existing) {
          const created = await tx.holding.create({
            data: {
              portfolioId,
              assetName: row.assetName,
              ticker: tickerUpper,
              assetType: row.assetType,
              quantity: Math.max(row.quantity, 0),
              purchasePrice: row.price > 0 ? row.price : 1,
              currency: row.currency.toUpperCase(),
              purchaseDate: new Date(row.date),
              notes: 'Created from transaction CSV import',
            },
          })
          existing = { id: created.id, purchasePrice: created.purchasePrice }
          if (tickerUpper) byKey.set(`T:${tickerUpper}`, existing)
          byKey.set(`N:${row.assetName.toLowerCase()}`, existing)
          createdHoldings++
        }

        await tx.transaction.create({
          data: {
            holdingId: existing.id,
            type: row.type,
            quantity: row.quantity,
            price: row.price,
            fees: row.fees,
            date: new Date(row.date),
            notes: row.notes ?? 'Imported via CSV',
          },
        })

        touchedHoldings.set(existing.id, existing.purchasePrice)
      }

      for (const [holdingId, fallbackPrice] of touchedHoldings.entries()) {
        await syncHoldingFromTransactions(tx, holdingId, fallbackPrice)
      }

      return { importedTransactions: rows.length, createdHoldings, updatedHoldings: touchedHoldings.size }
    })

    return NextResponse.json({ data: result }, { status: 201 })
  } catch (err) {
    if (err instanceof OversellError) {
      return NextResponse.json({ error: err.message }, { status: 400 })
    }
    throw err
  }
}
