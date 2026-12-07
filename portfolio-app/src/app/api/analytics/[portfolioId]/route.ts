import { NextRequest, NextResponse } from 'next/server'
import { getServerSession } from 'next-auth'
import { authOptions } from '@/lib/auth'
import prisma from '@/lib/prisma'
import { getFxRates } from '@/lib/fx-rates'
import { computePortfolioAnalytics, buildBenchmarkComparison } from '@/lib/analytics'
import { fetchMarketPrices, fetchHistoricalPrices } from '@/lib/market-data'
import type { Currency } from '@/types'

const RANGE_DAYS: Record<string, number> = {
  '1M': 30,
  '3M': 90,
  '6M': 180,
  '1Y': 365,
  ALL: 730,
}

export async function GET(
  req: NextRequest,
  { params }: { params: { portfolioId: string } }
) {
  const session = await getServerSession(authOptions)
  if (!session?.user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const userId = (session.user as any).id
  const { searchParams } = new URL(req.url)
  const rangeKey = (searchParams.get('range') ?? '1M').toUpperCase()
  const days = RANGE_DAYS[rangeKey] ?? 30
  const requestedBase = searchParams.get('baseCurrency') as Currency | null
  const rawBenchmark = searchParams.get('benchmark')?.trim().toUpperCase() ?? ''
  const benchmarkSymbol = /^[A-Z0-9^.=_-]{1,15}$/.test(rawBenchmark) ? rawBenchmark : null

  const startDate = new Date()
  startDate.setDate(startDate.getDate() - days)

  const isAll = params.portfolioId === 'all'

  let baseCurrency: Currency = requestedBase ?? 'USD'
  let holdings: any[] = []

  if (isAll) {
    const portfolios = await prisma.portfolio.findMany({
      where: { userId },
      include: {
        holdings: {
          where: { isActive: true },
          include: {
            transactions: { orderBy: [{ date: 'asc' }, { createdAt: 'asc' }] },
            priceHistory: {
              where: { date: { gte: startDate } },
              orderBy: { date: 'asc' },
            },
          },
        },
      },
      orderBy: { createdAt: 'asc' },
    })

    if (portfolios.length === 0) {
      return NextResponse.json({ error: 'Not found' }, { status: 404 })
    }

    if (!requestedBase) {
      baseCurrency = (portfolios[0].baseCurrency as Currency) || 'USD'
    }
    holdings = portfolios.flatMap(p => p.holdings)
  } else {
    const portfolio = await prisma.portfolio.findFirst({
      where: { id: params.portfolioId, userId },
      include: {
        holdings: {
          where: { isActive: true },
          include: {
            transactions: { orderBy: [{ date: 'asc' }, { createdAt: 'asc' }] },
            priceHistory: {
              where: { date: { gte: startDate } },
              orderBy: { date: 'asc' },
            },
          },
        },
      },
    })

    if (!portfolio) return NextResponse.json({ error: 'Not found' }, { status: 404 })
    baseCurrency = (portfolio.baseCurrency as Currency) || 'USD'
    holdings = portfolio.holdings
  }

  const tickerHoldings = holdings.filter(h => h.ticker && h.manualPrice == null)
  const tickers = Array.from(new Set(tickerHoldings.map(h => h.ticker as string)))

  // Build stored PriceHistory map first to avoid unnecessary Yahoo history fetches
  const historiesMap = new Map<string, { date: string; price: number }[]>()
  const staleThreshold = new Date()
  staleThreshold.setDate(staleThreshold.getDate() - 4)

  const tickersNeedingFetch: string[] = []
  for (const t of tickers) {
    const upper = t.toUpperCase()
    const matchingHolding = tickerHoldings.find(
      h => h.ticker?.toUpperCase() === upper && h.priceHistory?.length > 0
    )
    const stored = matchingHolding?.priceHistory ?? []
    const latestStoredDate = stored.length > 0 ? new Date(stored[stored.length - 1].date) : null
    if (stored.length >= 5 && latestStoredDate && latestStoredDate >= staleThreshold) {
      historiesMap.set(
        upper,
        stored.map((pt: { date: Date; price: number }) => ({
          date: new Date(pt.date).toISOString().split('T')[0],
          price: pt.price,
        }))
      )
    } else {
      tickersNeedingFetch.push(t)
    }
  }

  const [fxRates, marketDataMap, benchmarkSeries, ...fetchedHistories] = await Promise.all([
    getFxRates(baseCurrency),
    fetchMarketPrices(tickers),
    benchmarkSymbol ? fetchHistoricalPrices(benchmarkSymbol, days) : Promise.resolve([]),
    ...tickersNeedingFetch.map(t => fetchHistoricalPrices(t, days)),
  ])

  tickersNeedingFetch.forEach((ticker, i) => {
    historiesMap.set(ticker.toUpperCase(), fetchedHistories[i])
  })

  const analytics = computePortfolioAnalytics(
    holdings,
    fxRates.rates,
    baseCurrency,
    marketDataMap,
    historiesMap
  )

  if (benchmarkSymbol && benchmarkSeries.length > 0) {
    analytics.benchmarkSymbol = benchmarkSymbol
    analytics.benchmarkComparison = buildBenchmarkComparison(analytics.history, benchmarkSeries)
  }

  return NextResponse.json({ data: analytics })
}
