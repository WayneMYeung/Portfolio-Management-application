import { NextResponse } from 'next/server'
import { getServerSession } from 'next-auth'
import { authOptions } from '@/lib/auth'
import prisma from '@/lib/prisma'
import { getFxRates } from '@/lib/fx-rates'
import { computePortfolioAnalytics } from '@/lib/analytics'
import { evaluatePortfolioAlerts, type PortfolioAlert } from '@/lib/alerts'
import type { Currency, InvestmentStrategy } from '@/types'

export async function GET() {
  const session = await getServerSession(authOptions)
  if (!session?.user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const userId = (session.user as { id: string }).id
  const portfolios = await prisma.portfolio.findMany({
    where: { userId },
    include: {
      holdings: { where: { isActive: true }, include: { transactions: true } },
      strategies: { where: { isActive: true }, take: 1 },
    },
  })

  if (portfolios.length === 0) {
    return NextResponse.json({ data: [] })
  }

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

  return NextResponse.json({ data: allAlerts })
}
