// src/lib/alerts.ts
// Evaluates actionable portfolio alerts (concentration, strategy drift, maturities, drawdowns)

import type { InvestmentStrategy, PortfolioAnalytics } from '@/types'
import { StrategyEvaluator } from './strategy-evaluator'

export interface PortfolioAlert {
  id: string
  portfolioId: string
  portfolioName: string
  category: 'concentration' | 'drift' | 'maturity' | 'drawdown'
  severity: 'info' | 'warning'
  title: string
  message: string
}

export function evaluatePortfolioAlerts(params: {
  portfolioId: string
  portfolioName: string
  analytics: PortfolioAnalytics
  activeStrategy?: InvestmentStrategy | null
  now?: Date
}): PortfolioAlert[] {
  const { portfolioId, portfolioName, analytics, activeStrategy } = params
  const now = params.now ?? new Date()
  const alerts: PortfolioAlert[] = []

  // 1. Concentration risk (> 30%)
  if (analytics.concentrationRisk > 30 && analytics.topHoldings[0]) {
    const top = analytics.topHoldings[0]
    alerts.push({
      id: `${portfolioId}:concentration:${top.id}`,
      portfolioId,
      portfolioName,
      category: 'concentration',
      severity: 'warning',
      title: `High concentration in ${top.ticker ?? top.assetName}`,
      message: `${top.assetName} is ${analytics.concentrationRisk.toFixed(1)}% of ${portfolioName} (threshold: 30%).`,
    })
  }

  // 2. Active strategy drift (>= 5%)
  if (activeStrategy && analytics.totalValue > 0) {
    const driftReport = StrategyEvaluator.evaluate(
      analytics.holdings,
      activeStrategy,
      analytics.totalValue
    )
    for (const item of driftReport.items) {
      if (Math.abs(item.driftPct) >= 5) {
        const direction = item.driftPct > 0 ? 'overweight' : 'underweight'
        alerts.push({
          id: `${portfolioId}:drift:${item.bucketId}`,
          portfolioId,
          portfolioName,
          category: 'drift',
          severity: 'warning',
          title: `Strategy drift: ${item.label}`,
          message: `${item.label} is ${Math.abs(item.driftPct).toFixed(1)}% ${direction} vs "${activeStrategy.name}".`,
        })
      }
    }
  }

  // 3. Upcoming or past maturities (<= 30 days)
  for (const h of analytics.holdings) {
    if (!h.maturityDate) continue
    const daysLeft = Math.ceil(
      (new Date(h.maturityDate).getTime() - now.getTime()) / (1000 * 60 * 60 * 24)
    )
    if (daysLeft <= 30) {
      alerts.push({
        id: `${portfolioId}:maturity:${h.id}`,
        portfolioId,
        portfolioName,
        category: 'maturity',
        severity: daysLeft <= 7 ? 'warning' : 'info',
        title: daysLeft < 0 ? `Matured: ${h.assetName}` : `Maturing soon: ${h.assetName}`,
        message:
          daysLeft < 0
            ? `${h.assetName} matured on ${new Date(h.maturityDate).toLocaleDateString()}.`
            : `${h.assetName} matures in ${daysLeft} day(s) (${new Date(h.maturityDate).toLocaleDateString()}).`,
      })
    }
  }

  // 4. Large single-position drawdown (<= -20%)
  for (const h of analytics.holdings) {
    if (h.costBasis > 0 && h.gainLossPct <= -20) {
      alerts.push({
        id: `${portfolioId}:drawdown:${h.id}`,
        portfolioId,
        portfolioName,
        category: 'drawdown',
        severity: 'warning',
        title: `Drawdown alert: ${h.ticker ?? h.assetName}`,
        message: `${h.assetName} is down ${Math.abs(h.gainLossPct).toFixed(1)}% from cost basis.`,
      })
    }
  }

  return alerts
}

export async function sendAlertsWebhook(alerts: PortfolioAlert[]): Promise<boolean> {
  const url = process.env.ALERT_WEBHOOK_URL?.trim()
  if (!url || alerts.length === 0) return false

  const summary = alerts
    .slice(0, 10)
    .map(a => `• [${a.portfolioName}] ${a.title}: ${a.message}`)
    .join('\n')
  const text = `WealthApp Alerts (${alerts.length}):\n${summary}`

  try {
    const res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ content: text, text, alerts }),
    })
    return res.ok
  } catch (err) {
    console.error('[alerts] Webhook dispatch failed:', err)
    return false
  }
}
