import { NextRequest, NextResponse } from 'next/server'
import { getServerSession } from 'next-auth'
import { authOptions } from '@/lib/auth'
import prisma from '@/lib/prisma'
import { toCsv } from '@/lib/csv'
import { computeTaxYearBreakdown } from '@/lib/transactions'
import { getFxRates } from '@/lib/fx-rates'
import { convertCurrency } from '@/lib/currency'
import type { Currency } from '@/types'

export async function GET(req: NextRequest) {
  const session = await getServerSession(authOptions)
  if (!session?.user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const userId = (session.user as { id: string }).id
  const { searchParams } = new URL(req.url)
  const rawType = searchParams.get('type')
  const type =
    rawType === 'transactions'
      ? 'transactions'
      : rawType === 'tax-report'
      ? 'tax-report'
      : 'holdings'
  const portfolioId = searchParams.get('portfolioId') || undefined
  const baseCurrency = ((searchParams.get('baseCurrency') || 'USD').toUpperCase() as Currency)
  const dateStamp = new Date().toISOString().split('T')[0]

  if (type === 'tax-report') {
    const holdings = await prisma.holding.findMany({
      where: {
        portfolio: { userId },
        ...(portfolioId && portfolioId !== 'all' ? { portfolioId } : {}),
      },
      include: {
        portfolio: { select: { name: true } },
        transactions: { orderBy: [{ date: 'asc' }, { createdAt: 'asc' }] },
      },
    })

    const fx = await getFxRates(baseCurrency)
    const rows: (string | number)[][] = []
    for (const h of holdings) {
      if (h.transactions.length === 0) continue
      const breakdown = computeTaxYearBreakdown(h.transactions, h.purchasePrice)
      for (const y of breakdown) {
        rows.push([
          y.year,
          h.portfolio.name,
          h.assetName,
          h.ticker ?? '',
          h.currency,
          y.sellCount,
          Number(y.sellProceeds.toFixed(2)),
          Number(y.sellCostBasis.toFixed(2)),
          Number(y.realizedGainLoss.toFixed(2)),
          Number(y.dividends.toFixed(2)),
          baseCurrency,
          Number(convertCurrency(y.realizedGainLoss, h.currency, baseCurrency, fx.rates).toFixed(2)),
          Number(convertCurrency(y.dividends, h.currency, baseCurrency, fx.rates).toFixed(2)),
        ])
      }
    }
    rows.sort((a, b) => Number(b[0]) - Number(a[0]))

    const csv = toCsv(
      [
        'taxYear',
        'portfolio',
        'assetName',
        'ticker',
        'holdingCurrency',
        'sellTrades',
        'sellProceeds',
        'sellCostBasis',
        'realizedGainLoss',
        'dividends',
        'reportCurrency',
        'realizedGainLossBase',
        'dividendsBase',
      ],
      rows
    )

    return new NextResponse(csv, {
      headers: {
        'Content-Type': 'text/csv; charset=utf-8',
        'Content-Disposition': `attachment; filename="wealthapp-tax-report-${dateStamp}.csv"`,
      },
    })
  }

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
