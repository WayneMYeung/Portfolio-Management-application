// src/lib/alerts.ts
// Evaluates actionable portfolio alerts (concentration, strategy drift, maturities, drawdowns, price targets)

import type { AlertThresholds, InvestmentStrategy, PortfolioAnalytics } from '@/types'
import { StrategyEvaluator } from './strategy-evaluator'

export const DEFAULT_ALERT_THRESHOLDS: AlertThresholds = {
  concentrationPct: 30,
  driftPct: 5,
  drawdownPct: 20,
  maturityDays: 30,
}

export function parseAlertThresholds(raw?: string | null): AlertThresholds {
  if (!raw) return { ...DEFAULT_ALERT_THRESHOLDS }
  try {
    const parsed = JSON.parse(raw) as Partial<AlertThresholds>
    return {
      concentrationPct:
        typeof parsed.concentrationPct === 'number' && parsed.concentrationPct > 0
          ? parsed.concentrationPct
          : DEFAULT_ALERT_THRESHOLDS.concentrationPct,
      driftPct:
        typeof parsed.driftPct === 'number' && parsed.driftPct > 0
          ? parsed.driftPct
          : DEFAULT_ALERT_THRESHOLDS.driftPct,
      drawdownPct:
        typeof parsed.drawdownPct === 'number' && parsed.drawdownPct > 0
          ? parsed.drawdownPct
          : DEFAULT_ALERT_THRESHOLDS.drawdownPct,
      maturityDays:
        typeof parsed.maturityDays === 'number' && parsed.maturityDays > 0
          ? parsed.maturityDays
          : DEFAULT_ALERT_THRESHOLDS.maturityDays,
    }
  } catch {
    return { ...DEFAULT_ALERT_THRESHOLDS }
  }
}

export interface PortfolioAlert {
  id: string
  portfolioId: string
  portfolioName: string
  category: 'concentration' | 'drift' | 'maturity' | 'drawdown' | 'price_target'
  severity: 'info' | 'warning'
  title: string
  message: string
}

export function evaluatePortfolioAlerts(params: {
  portfolioId: string
  portfolioName: string
  analytics: PortfolioAnalytics
  activeStrategy?: InvestmentStrategy | null
  alertConfig?: string | null
  now?: Date
}): PortfolioAlert[] {
  const { portfolioId, portfolioName, analytics, activeStrategy } = params
  const now = params.now ?? new Date()
  const thresholds = parseAlertThresholds(params.alertConfig)
  const alerts: PortfolioAlert[] = []

  // 1. Concentration risk
  if (analytics.concentrationRisk > thresholds.concentrationPct && analytics.topHoldings[0]) {
    const top = analytics.topHoldings[0]
    alerts.push({
      id: `${portfolioId}:concentration:${top.id}`,
      portfolioId,
      portfolioName,
      category: 'concentration',
      severity: 'warning',
      title: `High concentration in ${top.ticker ?? top.assetName}`,
      message: `${top.assetName} is ${analytics.concentrationRisk.toFixed(1)}% of ${portfolioName} (threshold: ${thresholds.concentrationPct}%).`,
    })
  }

  // 2. Active strategy drift
  if (activeStrategy && analytics.totalValue > 0) {
    const driftReport = StrategyEvaluator.evaluate(
      analytics.holdings,
      activeStrategy,
      analytics.totalValue
    )
    for (const item of driftReport.items) {
      if (Math.abs(item.driftPct) >= thresholds.driftPct) {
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

  // 3. Upcoming or past maturities
  for (const h of analytics.holdings) {
    if (!h.maturityDate) continue
    const daysLeft = Math.ceil(
      (new Date(h.maturityDate).getTime() - now.getTime()) / (1000 * 60 * 60 * 24)
    )
    if (daysLeft <= thresholds.maturityDays) {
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

  // 4. Large single-position drawdown
  for (const h of analytics.holdings) {
    if (h.costBasis > 0 && h.gainLossPct <= -thresholds.drawdownPct) {
      alerts.push({
        id: `${portfolioId}:drawdown:${h.id}`,
        portfolioId,
        portfolioName,
        category: 'drawdown',
        severity: 'warning',
        title: `Drawdown alert: ${h.ticker ?? h.assetName}`,
        message: `${h.assetName} is down ${Math.abs(h.gainLossPct).toFixed(1)}% from cost basis (limit: -${thresholds.drawdownPct}%).`,
      })
    }
  }

  // 5. Per-holding buy/sell price targets
  for (const h of analytics.holdings) {
    if (h.targetBuyPrice != null && h.effectivePrice <= h.targetBuyPrice) {
      alerts.push({
        id: `${portfolioId}:target-buy:${h.id}`,
        portfolioId,
        portfolioName,
        category: 'price_target',
        severity: 'info',
        title: `Buy target reached: ${h.ticker ?? h.assetName}`,
        message: `${h.assetName} is at ${h.effectivePrice.toFixed(2)} ${h.currency} (buy target ≤ ${h.targetBuyPrice.toFixed(2)}).`,
      })
    }
    if (h.targetSellPrice != null && h.effectivePrice >= h.targetSellPrice) {
      alerts.push({
        id: `${portfolioId}:target-sell:${h.id}`,
        portfolioId,
        portfolioName,
        category: 'price_target',
        severity: 'info',
        title: `Sell target reached: ${h.ticker ?? h.assetName}`,
        message: `${h.assetName} is at ${h.effectivePrice.toFixed(2)} ${h.currency} (sell target ≥ ${h.targetSellPrice.toFixed(2)}).`,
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
