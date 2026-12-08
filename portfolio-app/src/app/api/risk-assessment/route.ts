// src/app/api/risk-assessment/route.ts
// Non-blocking endpoint that computes live Dynamic Risk Assessments per holding
// combining: (1) 90D Market Volatility & Drawdown, (2) Macro Radar + Domicile stress,
// and (3) Yahoo Finance live News & Geopolitical Sentiment (lexicon + optional AI refiner).

import { NextRequest, NextResponse } from 'next/server'
import { getServerSession } from 'next-auth'
import { authOptions } from '@/lib/auth'
import prisma from '@/lib/prisma'
import { inferDomicile } from '@/lib/classification'
import { getHoldingRiskScore } from '@/lib/risk-return'
import { getMacroSnapshot } from '@/lib/macro-data'
import { fetchHistoricalPrices } from '@/lib/market-data'
import {
  classifyGeopoliticalLevel,
  computeHoldingDynamicRisk,
  computeHoldingVolatilityMetrics,
  scoreHeadlineRisk,
  type DynamicRiskAssessment,
  type HoldingDynamicRisk,
} from '@/lib/dynamic-risk'
import {
  fetchPortfolioNewsContext,
  refineNewsWithAiIfConfigured,
} from '@/lib/news-sentiment'

const ASSESSMENT_CACHE_TTL_MS = 30 * 60 * 1000 // 30 minutes
const riskCache = new Map<string, { data: DynamicRiskAssessment; ts: number }>()

const NON_MARKET_TYPES = new Set(['CASH', 'TIME_DEPOSIT', 'WEALTH_INSURANCE'])

export async function GET(req: NextRequest) {
  const session = await getServerSession(authOptions)
  if (!session?.user) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  }

  const userId = (session.user as { id: string }).id
  const { searchParams } = new URL(req.url)
  const portfolioId = (searchParams.get('portfolioId') ?? 'all').trim() || 'all'
  const force = searchParams.get('force') === '1'
  const cacheKey = `${userId}:${portfolioId}`

  if (!force) {
    const cached = riskCache.get(cacheKey)
    if (cached && Date.now() - cached.ts < ASSESSMENT_CACHE_TTL_MS) {
      return NextResponse.json({ data: { ...cached.data, cached: true } })
    }
  }

  // Load active holdings for either consolidated view or single portfolio
  const isAll = portfolioId === 'all'
  const holdings = await prisma.holding.findMany({
    where: {
      isActive: true,
      portfolio: { userId },
      ...(isAll ? {} : { portfolioId }),
    },
    select: {
      id: true,
      assetName: true,
      ticker: true,
      assetType: true,
      currency: true,
      domicile: true,
      riskLevel: true,
      manualPrice: true,
    },
  })

  if (!isAll && holdings.length === 0) {
    const exists = await prisma.portfolio.findFirst({
      where: { id: portfolioId, userId },
      select: { id: true },
    })
    if (!exists) {
      return NextResponse.json({ error: 'Not found' }, { status: 404 })
    }
  }

  // Resolve unique market tickers for 90D volatility calculation
  const uniqueTickers = Array.from(
    new Set(
      holdings
        .filter(
          h =>
            h.ticker &&
            h.manualPrice == null &&
            !NON_MARKET_TYPES.has(h.assetType)
        )
        .map(h => h.ticker!.trim().toUpperCase())
    )
  )

  const holdingsWithDomicile = holdings.map(h => ({
    ...h,
    resolvedDomicile: h.domicile?.trim() || inferDomicile(h.ticker, h.currency, h.assetName),
  }))

  // Fetch macro backdrop, ticker historical prices (90D), and live headlines concurrently
  const [macro, newsContext, historyEntries] = await Promise.all([
    getMacroSnapshot('3M', force).catch(err => {
      console.error('[risk-assessment] Macro snapshot fallback:', err)
      return null
    }),
    fetchPortfolioNewsContext(
      holdingsWithDomicile.map(h => ({ ticker: h.ticker, domicile: h.resolvedDomicile })),
      force
    ),
    (async () => {
      const map = new Map<string, { date: string; price: number }[]>()
      const chunkSize = 5
      for (let i = 0; i < uniqueTickers.length; i += chunkSize) {
        const slice = uniqueTickers.slice(i, i + chunkSize)
        const results = await Promise.all(
          slice.map(t => fetchHistoricalPrices(t, 90).catch(() => []))
        )
        slice.forEach((ticker, idx) => {
          map.set(ticker, results[idx])
        })
      }
      return map
    })(),
  ])

  const nowMs = Date.now()
  const globalScore = scoreHeadlineRisk(newsContext.globalHeadlines, nowMs)
  const tickerScoreMap = new Map<string, ReturnType<typeof scoreHeadlineRisk>>()
  for (const [ticker, rawList] of Object.entries(newsContext.byTicker)) {
    tickerScoreMap.set(ticker.toUpperCase(), scoreHeadlineRisk(rawList, nowMs))
  }

  const aiRefinement = await refineNewsWithAiIfConfigured(newsContext)

  const effectiveGlobalScore =
    aiRefinement?.globalDelta != null
      ? { ...globalScore, delta: aiRefinement.globalDelta }
      : globalScore

  const byHoldingId: Record<string, HoldingDynamicRisk> = {}
  for (const h of holdingsWithDomicile) {
    const upperTicker = h.ticker?.trim().toUpperCase() ?? null
    const baseRisk = getHoldingRiskScore(h)
    const prices = upperTicker ? historyEntries.get(upperTicker) ?? [] : []
    const { annualizedVolPct, drawdown90dPct } = computeHoldingVolatilityMetrics(prices)
    const tickerHeadlines = upperTicker ? tickerScoreMap.get(upperTicker) ?? null : null
    const aiOverride =
      upperTicker && aiRefinement?.byTicker[upperTicker]
        ? aiRefinement.byTicker[upperTicker]
        : null

    byHoldingId[h.id] = computeHoldingDynamicRisk({
      holdingId: h.id,
      ticker: upperTicker,
      assetType: h.assetType,
      domicile: h.resolvedDomicile,
      baseRisk,
      annualizedVolPct,
      drawdown90dPct,
      macro,
      tickerHeadlines,
      globalHeadlines: effectiveGlobalScore,
      aiOverride,
    })
  }

  const vix = macro?.stress.vix.current ?? null
  const financialStress = macro?.stress.financialStress.current ?? null
  const geopoliticalLevel = classifyGeopoliticalLevel(
    effectiveGlobalScore.delta,
    vix,
    financialStress
  )

  const assessment: DynamicRiskAssessment = {
    generatedAt: new Date().toISOString(),
    cached: false,
    scoringEngine: aiRefinement ? 'hybrid-ai' : 'quantitative-lexicon',
    macroRegime: {
      label: macro?.regime.label ?? 'Neutral',
      score: macro?.regime.score ?? 50,
      vix,
      creditSpread: macro?.bonds.highYieldSpread.current ?? null,
      financialStress,
      move: macro?.stress.move.current ?? null,
      geopoliticalLevel,
    },
    topGeopoliticalHeadlines: globalScore.scoredHeadlines.slice(0, 4),
    byHoldingId,
  }

  riskCache.set(cacheKey, { data: assessment, ts: Date.now() })
  return NextResponse.json({ data: assessment })
}
