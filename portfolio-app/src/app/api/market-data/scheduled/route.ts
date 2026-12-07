// Scheduled / bot refresh for all holdings (no interactive session).
// Invoke from cron or a NAS task scheduler:
//   curl -X POST -H "Authorization: Bearer $CRON_SECRET" https://your-host/api/market-data/scheduled

import { NextRequest, NextResponse } from 'next/server'
import prisma from '@/lib/prisma'
import { refreshHoldingsPrices } from '@/lib/refresh-market-prices'
import { getFxRates } from '@/lib/fx-rates'
import { computePortfolioAnalytics } from '@/lib/analytics'
import { evaluatePortfolioAlerts, sendAlertsWebhook, type PortfolioAlert } from '@/lib/alerts'
import type { Currency, InvestmentStrategy } from '@/types'

function cronAuthorized(req: NextRequest): boolean {
  const secret = process.env.CRON_SECRET?.trim()
  if (!secret) return false

  const auth = req.headers.get('authorization')
  const bearer = auth?.startsWith('Bearer ') ? auth.slice(7).trim() : null
  const headerSecret = req.headers.get('x-cron-secret')

  const token = bearer || headerSecret
  return !!token && token === secret
}

export async function POST(req: NextRequest) {
  if (!process.env.CRON_SECRET?.trim()) {
    return NextResponse.json(
      { error: 'CRON_SECRET is not configured' },
      { status: 503 }
    )
  }

  if (!cronAuthorized(req)) {
    return NextResponse.json({ error: 'Forbidden' }, { status: 403 })
  }

  const body = await req.json().catch(() => ({} as { portfolioId?: string }))
  const portfolioId = typeof body.portfolioId === 'string' ? body.portfolioId : undefined

  const holdings = await prisma.holding.findMany({
    where: {
      isActive: true,
      ticker: { not: null },
      manualPrice: null,
      ...(portfolioId ? { portfolioId } : {}),
    },
    select: { id: true, ticker: true },
  })

  const { updated, prices } = await refreshHoldingsPrices(holdings)

  // Evaluate portfolio alerts and dispatch optional webhook
  let alertsTriggered = 0
  let webhookSent = false
  if (process.env.ALERT_WEBHOOK_URL?.trim()) {
    const portfolios = await prisma.portfolio.findMany({
      where: portfolioId ? { id: portfolioId } : undefined,
      include: {
        holdings: { where: { isActive: true }, include: { transactions: true } },
        strategies: { where: { isActive: true }, take: 1 },
      },
    })
    const fx = await getFxRates('USD')
    const allAlerts: PortfolioAlert[] = []
    for (const p of portfolios) {
      const analytics = computePortfolioAnalytics(
        p.holdings as any,
        fx.rates,
        (p.baseCurrency as Currency) || 'USD'
      )
      const rawStrat = p.strategies[0]
      const activeStrategy: InvestmentStrategy | null = rawStrat
        ? {
            ...rawStrat,
            createdAt: rawStrat.createdAt.toISOString(),
            updatedAt: rawStrat.updatedAt.toISOString(),
            tree: JSON.parse(rawStrat.tree),
          }
        : null
      allAlerts.push(
        ...evaluatePortfolioAlerts({
          portfolioId: p.id,
          portfolioName: p.name,
          analytics,
          activeStrategy,
          alertConfig: p.alertConfig,
        })
      )
    }
    alertsTriggered = allAlerts.length
    webhookSent = await sendAlertsWebhook(allAlerts)
  }

  return NextResponse.json({
    data: {
      holdingsConsidered: holdings.length,
      updated,
      prices,
      alertsTriggered,
      webhookSent,
      at: new Date().toISOString(),
    },
  })
}
