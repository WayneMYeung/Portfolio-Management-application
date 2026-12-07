// src/app/api/ai-insights/route.ts
import { NextRequest, NextResponse } from 'next/server'
import { getServerSession } from 'next-auth'
import { authOptions } from '@/lib/auth'
import prisma from '@/lib/prisma'
import { getFxRates } from '@/lib/fx-rates'
import { computePortfolioAnalytics } from '@/lib/analytics'
import { generateAiInsights } from '@/lib/ai-insights'
import { fetchMarketPrices, fetchHistoricalPrices } from '@/lib/market-data'
import type { Currency } from '@/types'

export async function POST(req: NextRequest) {
  const session = await getServerSession(authOptions)
  if (!session?.user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const userId = (session.user as { id: string }).id
  const { portfolioId, baseCurrency: requestedBase } = await req.json()

  if (!portfolioId) {
    return NextResponse.json({ error: 'portfolioId required' }, { status: 400 })
  }

  const isAll = portfolioId === 'all'
  const cacheKey = isAll ? `all:${userId}` : portfolioId

  let portfolioName = 'All Portfolios'
  let baseCurrency: Currency = (requestedBase as Currency) || 'USD'
  let holdings: any[] = []

  if (isAll) {
    const portfolios = await prisma.portfolio.findMany({
      where: { userId },
      include: {
        holdings: {
          where: { isActive: true },
          include: { transactions: true },
        },
      },
      orderBy: { createdAt: 'asc' },
    })
    if (portfolios.length === 0) return NextResponse.json({ error: 'Not found' }, { status: 404 })
    if (!requestedBase) baseCurrency = (portfolios[0].baseCurrency as Currency) || 'USD'
    holdings = portfolios.flatMap(p => p.holdings)
  } else {
    const portfolio = await prisma.portfolio.findFirst({
      where: { id: portfolioId, userId },
      include: {
        holdings: {
          where: { isActive: true },
          include: { transactions: true },
        },
      },
    })
    if (!portfolio) return NextResponse.json({ error: 'Not found' }, { status: 404 })
    portfolioName = portfolio.name
    baseCurrency = (portfolio.baseCurrency as Currency) || 'USD'
    holdings = portfolio.holdings
  }

  // Check cache (regenerate if older than 1 hour)
  const cached = await prisma.aiInsight.findUnique({ where: { portfolioId: cacheKey } })
  if (cached) {
    const age = Date.now() - new Date(cached.generatedAt).getTime()
    if (age < 60 * 60 * 1000) {
      return NextResponse.json({
        data: { content: cached.content, generatedAt: cached.generatedAt, cached: true },
      })
    }
  }

  const tickers = Array.from(
    new Set(holdings.filter(h => h.ticker && h.manualPrice == null).map(h => h.ticker as string))
  )

  const [fxRates, marketDataMap, ...histories] = await Promise.all([
    getFxRates(baseCurrency),
    fetchMarketPrices(tickers),
    ...tickers.map(t => fetchHistoricalPrices(t, 30)),
  ])

  const historiesMap = new Map<string, { date: string; price: number }[]>()
  tickers.forEach((t, i) => {
    historiesMap.set(t.toUpperCase(), histories[i])
  })

  const analytics = computePortfolioAnalytics(
    holdings,
    fxRates.rates,
    baseCurrency,
    marketDataMap,
    historiesMap
  )

  const content = await generateAiInsights(portfolioName, analytics)

  await prisma.aiInsight.upsert({
    where: { portfolioId: cacheKey },
    create: { portfolioId: cacheKey, content },
    update: { content, generatedAt: new Date() },
  })

  return NextResponse.json({
    data: { content, generatedAt: new Date().toISOString(), cached: false },
  })
}
