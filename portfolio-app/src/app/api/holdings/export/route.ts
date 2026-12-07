import { NextRequest, NextResponse } from 'next/server'
import { getServerSession } from 'next-auth'
import { authOptions } from '@/lib/auth'
import prisma from '@/lib/prisma'
import { toCsv } from '@/lib/csv'

export async function GET(req: NextRequest) {
  const session = await getServerSession(authOptions)
  if (!session?.user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const userId = (session.user as { id: string }).id
  const { searchParams } = new URL(req.url)
  const type = searchParams.get('type') === 'transactions' ? 'transactions' : 'holdings'
  const portfolioId = searchParams.get('portfolioId') || undefined
  const dateStamp = new Date().toISOString().split('T')[0]

  if (type === 'transactions') {
    const transactions = await prisma.transaction.findMany({
      where: {
        holding: {
          portfolio: { userId },
          ...(portfolioId ? { portfolioId } : {}),
        },
      },
      include: {
        holding: {
          select: {
            assetName: true,
            ticker: true,
            currency: true,
            portfolio: { select: { name: true } },
          },
        },
      },
      orderBy: [{ date: 'desc' }, { createdAt: 'desc' }],
    })

    const csv = toCsv(
      ['date', 'portfolio', 'assetName', 'ticker', 'type', 'quantity', 'price', 'fees', 'currency', 'notes'],
      transactions.map(t => [
        new Date(t.date).toISOString().split('T')[0],
        t.holding.portfolio.name,
        t.holding.assetName,
        t.holding.ticker ?? '',
        t.type,
        t.quantity,
        t.price,
        t.fees,
        t.holding.currency,
        t.notes ?? '',
      ])
    )

    return new NextResponse(csv, {
      headers: {
        'Content-Type': 'text/csv; charset=utf-8',
        'Content-Disposition': `attachment; filename="wealthapp-transactions-${dateStamp}.csv"`,
      },
    })
  }

  const holdings = await prisma.holding.findMany({
    where: {
      isActive: true,
      portfolio: { userId },
      ...(portfolioId ? { portfolioId } : {}),
    },
    include: { portfolio: { select: { name: true } } },
    orderBy: { createdAt: 'desc' },
  })

  const csv = toCsv(
    [
      'portfolio',
      'assetName',
      'ticker',
      'assetType',
      'quantity',
      'purchasePrice',
      'currentPrice',
      'manualPrice',
      'currency',
      'purchaseDate',
      'notes',
    ],
    holdings.map(h => [
      h.portfolio.name,
      h.assetName,
      h.ticker ?? '',
      h.assetType,
      h.quantity,
      h.purchasePrice,
      h.currentPrice ?? '',
      h.manualPrice ?? '',
      h.currency,
      new Date(h.purchaseDate).toISOString().split('T')[0],
      h.notes ?? '',
    ])
  )

  return new NextResponse(csv, {
    headers: {
      'Content-Type': 'text/csv; charset=utf-8',
      'Content-Disposition': `attachment; filename="wealthapp-holdings-${dateStamp}.csv"`,
    },
  })
}
