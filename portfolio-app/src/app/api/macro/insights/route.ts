// src/app/api/macro/insights/route.ts
import { NextRequest, NextResponse } from 'next/server'
import { getServerSession } from 'next-auth'
import { z } from 'zod'
import { authOptions } from '@/lib/auth'
import prisma from '@/lib/prisma'
import { getFxRates } from '@/lib/fx-rates'
import { computePortfolioAnalytics } from '@/lib/analytics'
import { getMacroSnapshot } from '@/lib/macro-data'
import { generateMacroPortfolioInsights } from '@/lib/ai-insights'
import { fetchMarketPrices } from '@/lib/market-data'
import type { Currency } from '@/types'

const BodySchema = z.object({
  portfolioId: z.string().min(1),
  baseCurrency: z.string().length(3).optional(),
  forceRefresh: z.boolean().optional(),
})

export async function POST(req: NextRequest) {
  const session = await getServerSession(authOptions)
  if (!session?.user) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  }

  const userId = (session.user as { id: string }).id
  const body = await req.json()
  const parsed = BodySchema.safeParse(body)
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.flatten() }, { status: 400 })
  }

  const { portfolioId, baseCurrency: requestedBase, forceRefresh } = parsed.data
  const isAll = portfolioId === 'all'
  const cacheKey = isAll ? `macro:all:${userId}` : `macro:${portfolioId}`

  let portfolioName = 'All Portfolios (Consolidated)'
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
    if (portfolios.length === 0) {
      return NextResponse.json({ error: 'Not found' }, { status: 404 })
    }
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
    if (!portfolio) {
      return NextResponse.json({ error: 'Not found' }, { status: 404 })
    }
    portfolioName = portfolio.name
    baseCurrency = (portfolio.baseCurrency as Currency) || 'USD'
    holdings = portfolio.holdings
  }

  if (!forceRefresh) {
    const cached = await prisma.aiInsight.findUnique({ where: { portfolioId: cacheKey } })
    if (cached) {
      const age = Date.now() - new Date(cached.generatedAt).getTime()
      if (age < 60 * 60 * 1000) {
        return NextResponse.json({
          data: { content: cached.content, generatedAt: cached.generatedAt, cached: true },
        })
      }
    }
  }

  const tickers = Array.from(
    new Set(holdings.filter(h => h.ticker && h.manualPrice == null).map(h => h.ticker as string))
  )

  const [fxRates, marketDataMap, macro] = await Promise.all([
    getFxRates(baseCurrency),
    fetchMarketPrices(tickers),
    getMacroSnapshot('3M', Boolean(forceRefresh)),
  ])

  const analytics = computePortfolioAnalytics(
    holdings,
    fxRates.rates,
    baseCurrency,
    marketDataMap
  )

  const content = await generateMacroPortfolioInsights(portfolioName, analytics, macro)

  await prisma.aiInsight.upsert({
    where: { portfolioId: cacheKey },
    create: { portfolioId: cacheKey, content },
    update: { content, generatedAt: new Date() },
  })

  return NextResponse.json({
    data: { content, generatedAt: new Date().toISOString(), cached: false },
  })
}
