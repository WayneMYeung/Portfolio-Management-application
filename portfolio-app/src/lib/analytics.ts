// src/lib/analytics.ts
// Core portfolio analytics: value, gain/loss, dividends, realized P&L, allocation, volatility

import type { Holding, HoldingWithAnalytics, PortfolioAnalytics } from '@/types'
import { convertCurrency } from './fx-rates'
import { getRiskLevelLabel, inferDomicile, inferRiskLevel } from './classification'
import {
  computeHoldingPositionFromTransactions,
  computeTaxYearBreakdown,
  getTransactionTotal,
} from './transactions'

/**
 * Compute full portfolio analytics given holdings, FX rates, and base currency.
 */
export function computePortfolioAnalytics(
  holdings: Holding[],
  fxRates: Record<string, number>,
  baseCurrency: string,
  marketDataMap: Map<string, { change?: number }> = new Map(),
  priceHistories: Map<string, { date: string; price: number }[]> = new Map()
): PortfolioAnalytics {
  const active = holdings.filter(h => h.isActive)

  let totalDailyChangeBase = 0
  let totalDividends = 0
  let realizedGainLoss = 0

  // Compute per-holding analytics
  const withAnalytics: HoldingWithAnalytics[] = active.map(h => {
    const effectivePrice = h.manualPrice ?? h.currentPrice ?? h.purchasePrice
    const marketValue = h.quantity * effectivePrice
    const costBasis = h.quantity * h.purchasePrice

    // Convert to base currency for portfolio-level aggregation
    const marketValueBase = convertCurrency(marketValue, h.currency, baseCurrency, fxRates)
    const costBasisBase = convertCurrency(costBasis, h.currency, baseCurrency, fxRates)
    const gainLossBase = marketValueBase - costBasisBase
    const gainLossPct = costBasisBase > 0 ? (gainLossBase / costBasisBase) * 100 : 0

    // Manual overrides are not driven by Yahoo intraday ticks
    const ticker = h.ticker?.toUpperCase()
    const changePerUnit =
      h.manualPrice == null && ticker ? marketDataMap.get(ticker)?.change ?? 0 : 0
    const dailyChangeHolding = h.quantity * changePerUnit
    const dailyChangeBase = convertCurrency(dailyChangeHolding, h.currency, baseCurrency, fxRates)
    totalDailyChangeBase += dailyChangeBase

    let dividendsBase = 0
    let realizedBase = 0
    const txs = h.transactions ?? []
    if (txs.length > 0) {
      try {
        const pos = computeHoldingPositionFromTransactions(txs, h.purchasePrice)
        dividendsBase = convertCurrency(pos.totalDividends, h.currency, baseCurrency, fxRates)
        realizedBase = convertCurrency(pos.realizedGainLoss, h.currency, baseCurrency, fxRates)
      } catch {
        // Ignore malformed legacy sequences when rendering analytics
      }
    }
    totalDividends += dividendsBase
    realizedGainLoss += realizedBase

    const effectiveEntity = h.entity?.trim() || 'Unassigned'
    const effectiveDomicile =
      h.domicile?.trim() || inferDomicile(h.ticker, h.currency, h.assetName)
    const effectiveRiskLevel =
      h.riskLevel ?? inferRiskLevel(h.assetType, h.ticker, h.assetName)

    return {
      ...h,
      effectivePrice,
      marketValue,
      marketValueBase,
      costBasis: costBasisBase,
      gainLoss: gainLossBase,
      gainLossPct,
      allocationPct: 0, // set after total is known
      dividendsBase,
      realizedGainLossBase: realizedBase,
      effectiveEntity,
      effectiveDomicile,
      effectiveRiskLevel,
    }
  })

  const totalValue = withAnalytics.reduce((sum, h) => sum + h.marketValueBase, 0)
  const totalCost = withAnalytics.reduce((sum, h) => sum + h.costBasis, 0)
  const totalGainLoss = totalValue - totalCost
  const totalGainLossPct = totalCost > 0 ? (totalGainLoss / totalCost) * 100 : 0
  const totalReturn = totalGainLoss + realizedGainLoss + totalDividends
  const totalReturnPct = totalCost > 0 ? (totalReturn / totalCost) * 100 : 0

  const prevValue = totalValue - totalDailyChangeBase
  const dailyChangePct = prevValue > 0 ? (totalDailyChangeBase / prevValue) * 100 : 0

  // Set allocation percentages
  withAnalytics.forEach(h => {
    h.allocationPct = totalValue > 0 ? (h.marketValueBase / totalValue) * 100 : 0
  })

  // Allocation by asset type
  const typeMap = new Map<string, number>()
  for (const h of withAnalytics) {
    typeMap.set(h.assetType, (typeMap.get(h.assetType) ?? 0) + h.marketValueBase)
  }
  const allocationByType = Array.from(typeMap.entries()).map(([name, value]) => ({
    name: formatAssetType(name),
    value,
    pct: totalValue > 0 ? (value / totalValue) * 100 : 0,
  }))

  // Currency exposure
  const currencyMap = new Map<string, number>()
  for (const h of withAnalytics) {
    currencyMap.set(h.currency, (currencyMap.get(h.currency) ?? 0) + h.marketValueBase)
  }
  const currencyExposure = Array.from(currencyMap.entries()).map(([currency, value]) => ({
    currency,
    value,
    pct: totalValue > 0 ? (value / totalValue) * 100 : 0,
  }))

  // Entity breakdown
  const entityMap = new Map<string, number>()
  for (const h of withAnalytics) {
    const key = h.effectiveEntity || 'Unassigned'
    entityMap.set(key, (entityMap.get(key) ?? 0) + h.marketValueBase)
  }
  const entityBreakdown = Array.from(entityMap.entries())
    .map(([name, value]) => ({
      name,
      value,
      pct: totalValue > 0 ? (value / totalValue) * 100 : 0,
    }))
    .sort((a, b) => b.value - a.value)

  // Domicile breakdown
  const domicileMap = new Map<string, number>()
  for (const h of withAnalytics) {
    const key = h.effectiveDomicile || 'Other'
    domicileMap.set(key, (domicileMap.get(key) ?? 0) + h.marketValueBase)
  }
  const domicileBreakdown = Array.from(domicileMap.entries())
    .map(([name, value]) => ({
      name,
      value,
      pct: totalValue > 0 ? (value / totalValue) * 100 : 0,
    }))
    .sort((a, b) => b.value - a.value)

  // Personal 5-level asset risk breakdown
  const riskMap = new Map<number, number>()
  for (const h of withAnalytics) {
    const lvl = h.effectiveRiskLevel ?? 4
    riskMap.set(lvl, (riskMap.get(lvl) ?? 0) + h.marketValueBase)
  }
  const riskLevelBreakdown = Array.from(riskMap.entries())
    .map(([level, value]) => ({
      level,
      name: getRiskLevelLabel(level),
      value,
      pct: totalValue > 0 ? (value / totalValue) * 100 : 0,
    }))
    .sort((a, b) => a.level - b.level)

  // Top holdings by value
  const topHoldings = [...withAnalytics]
    .sort((a, b) => b.marketValueBase - a.marketValueBase)
    .slice(0, 10)

  // Concentration risk = largest single holding %
  const concentrationRisk =
    withAnalytics.length > 0 ? Math.max(...withAnalytics.map(h => h.allocationPct)) : 0

  // Volatility - weighted average of individual volatilities
  let weightedVol = 0
  let totalWeight = 0
  for (const h of withAnalytics) {
    const history = h.ticker ? priceHistories.get(h.ticker.toUpperCase()) : null
    if (history && history.length >= 10) {
      const vol = estimateVolatility(history.map(p => p.price))
      weightedVol += vol * h.marketValueBase
      totalWeight += h.marketValueBase
    }
  }
  const volatility = totalWeight > 0 ? weightedVol / totalWeight : 0

  // Build unified date axis across all ticker histories (or a 30-day fallback for cash/manual portfolios)
  const allDatesSet = new Set<string>()
  for (const series of priceHistories.values()) {
    for (const pt of series) {
      allDatesSet.add(pt.date)
    }
  }
  if (allDatesSet.size === 0 && withAnalytics.length > 0) {
    const today = new Date()
    for (let i = 29; i >= 0; i--) {
      const d = new Date(today)
      d.setDate(today.getDate() - i)
      allDatesSet.add(d.toISOString().split('T')[0])
    }
  }
  const sortedDates = Array.from(allDatesSet).sort((a, b) => a.localeCompare(b))

  const dateValueMap = new Map<string, number>()
  for (const dateStr of sortedDates) {
    dateValueMap.set(dateStr, 0)
  }

  for (const h of withAnalytics) {
    const transactions = h.transactions ?? []
    const tickerSeries =
      h.manualPrice == null && h.ticker ? priceHistories.get(h.ticker.toUpperCase()) : undefined

    if (tickerSeries && tickerSeries.length > 0) {
      const priceByDate = new Map(tickerSeries.map(pt => [pt.date, pt.price]))
      let lastPrice = tickerSeries[0].price
      for (const dateStr of sortedDates) {
        if (priceByDate.has(dateStr)) {
          lastPrice = priceByDate.get(dateStr)!
        } else if (dateStr < tickerSeries[0].date) {
          continue
        }
        const qtyAtDate = getQuantityAtDate(transactions, h.quantity, h.purchaseDate, dateStr)
        if (qtyAtDate <= 0) continue
        const valBase = convertCurrency(lastPrice * qtyAtDate, h.currency, baseCurrency, fxRates)
        dateValueMap.set(dateStr, (dateValueMap.get(dateStr) ?? 0) + valBase)
      }
    } else {
      // Cash, time deposits, structured products, and manual-price holdings
      for (const dateStr of sortedDates) {
        const qtyAtDate = getQuantityAtDate(transactions, h.quantity, h.purchaseDate, dateStr)
        if (qtyAtDate <= 0) continue
        const valBase = convertCurrency(
          h.effectivePrice * qtyAtDate,
          h.currency,
          baseCurrency,
          fxRates
        )
        dateValueMap.set(dateStr, (dateValueMap.get(dateStr) ?? 0) + valBase)
      }
    }
  }

  const history = sortedDates
    .map(date => ({ date, value: dateValueMap.get(date) ?? 0 }))
    .filter(pt => pt.value > 0)

  // Monthly dividend cash flows (YYYY-MM) and projected annual passive income
  const monthlyDivMap = new Map<string, number>()
  const oneYearAgo = new Date()
  oneYearAgo.setFullYear(oneYearAgo.getFullYear() - 1)
  let projectedAnnualIncome = 0

  for (const h of withAnalytics) {
    let trailingDivBase = 0
    for (const tx of h.transactions ?? []) {
      if (tx.type !== 'DIVIDEND') continue
      const d = new Date(tx.date)
      const monthKey = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`
      const divBase = convertCurrency(getTransactionTotal(tx), h.currency, baseCurrency, fxRates)
      monthlyDivMap.set(monthKey, (monthlyDivMap.get(monthKey) ?? 0) + divBase)
      if (d >= oneYearAgo) trailingDivBase += divBase
    }

    if (h.expectedApr != null && h.expectedApr > 0) {
      projectedAnnualIncome += h.marketValueBase * (h.expectedApr / 100)
    } else if (trailingDivBase > 0) {
      projectedAnnualIncome += trailingDivBase
    }
  }

  const monthlyDividends = Array.from(monthlyDivMap.entries())
    .sort(([a], [b]) => a.localeCompare(b))
    .slice(-12)
    .map(([month, amount]) => ({ month, amount }))

  // Tax-year realized P&L + dividends summary in base currency
  const taxYearMap = new Map<
    number,
    {
      year: number
      realizedGainLoss: number
      dividends: number
      sellProceeds: number
      sellCostBasis: number
      sellCount: number
      dividendCount: number
    }
  >()
  for (const h of withAnalytics) {
    const txs = h.transactions ?? []
    if (txs.length === 0) continue
    const perYear = computeTaxYearBreakdown(txs, h.purchasePrice)
    for (const row of perYear) {
      const existing = taxYearMap.get(row.year) ?? {
        year: row.year,
        realizedGainLoss: 0,
        dividends: 0,
        sellProceeds: 0,
        sellCostBasis: 0,
        sellCount: 0,
        dividendCount: 0,
      }
      existing.realizedGainLoss += convertCurrency(row.realizedGainLoss, h.currency, baseCurrency, fxRates)
      existing.dividends += convertCurrency(row.dividends, h.currency, baseCurrency, fxRates)
      existing.sellProceeds += convertCurrency(row.sellProceeds, h.currency, baseCurrency, fxRates)
      existing.sellCostBasis += convertCurrency(row.sellCostBasis, h.currency, baseCurrency, fxRates)
      existing.sellCount += row.sellCount
      existing.dividendCount += row.dividendCount
      taxYearMap.set(row.year, existing)
    }
  }
  const taxYearSummary = Array.from(taxYearMap.values()).sort((a, b) => b.year - a.year)

  return {
    totalValue,
    totalCost,
    totalGainLoss,
    totalGainLossPct,
    totalDividends,
    realizedGainLoss,
    totalReturn,
    totalReturnPct,
    dailyChange: totalDailyChangeBase,
    dailyChangePct,
    volatility,
    history,
    holdings: withAnalytics,
    allocationByType,
    currencyExposure,
    entityBreakdown,
    domicileBreakdown,
    riskLevelBreakdown,
    topHoldings,
    concentrationRisk,
    monthlyDividends,
    projectedAnnualIncome,
    taxYearSummary,
  }
}

/**
 * Calculates the total quantity of an asset at the end of a specific YYYY-MM-DD date.
 * Falls back to holding.quantity from purchaseDate onward when no transaction log exists.
 */
function getQuantityAtDate(
  transactions: { type: string; quantity: number; date: string | Date }[],
  fallbackQuantity: number,
  purchaseDate: string | Date,
  dateStr: string
): number {
  const targetEndMs = new Date(`${dateStr}T23:59:59.999Z`).getTime()
  if (transactions.length === 0) {
    const pDateStr = new Date(purchaseDate).toISOString().split('T')[0]
    return dateStr >= pDateStr ? fallbackQuantity : 0
  }

  let qty = 0
  for (const t of transactions) {
    const tDateMs = new Date(t.date).getTime()
    if (tDateMs <= targetEndMs) {
      if (t.type === 'BUY') qty += t.quantity
      else if (t.type === 'SELL') qty -= t.quantity
    }
  }
  return qty
}

/**
 * Estimate portfolio volatility (annualized std dev) from daily price history.
 * Simple implementation: std dev of daily returns * sqrt(252).
 */
export function estimateVolatility(prices: number[]): number {
  if (prices.length < 10) return 0

  const returns: number[] = []
  for (let i = 1; i < prices.length; i++) {
    if (prices[i - 1] > 0) {
      returns.push(Math.log(prices[i] / prices[i - 1]))
    }
  }

  if (returns.length === 0) return 0
  const mean = returns.reduce((a, b) => a + b, 0) / returns.length
  const variance = returns.reduce((a, b) => a + Math.pow(b - mean, 2), 0) / returns.length
  return Math.sqrt(variance) * Math.sqrt(252) * 100 // annualized %
}

function formatAssetType(type: string): string {
  const map: Record<string, string> = {
    STOCK: 'Stocks',
    ETF: 'ETFs',
    CASH: 'Cash',
    FIXED_INCOME: 'Fixed Income',
    WEALTH_INSURANCE: 'Wealth Insurance',
    CRYPTO: 'Crypto',
    STRUCTURED: 'Structured',
    TIME_DEPOSIT: 'Time Deposits',
    DERIVATIVE: 'Derivatives',
  }
  return map[type] ?? type
}

/**
 * Aligns portfolio historical values and benchmark prices on overlapping dates,
 * normalizing both series to cumulative % return from the first overlapping point.
 */
export function buildBenchmarkComparison(
  portfolioHistory: { date: string; value: number }[],
  benchmarkHistory: { date: string; price: number }[]
): { date: string; portfolioPct: number; benchmarkPct: number }[] {
  if (portfolioHistory.length === 0 || benchmarkHistory.length === 0) return []

  const benchMap = new Map(benchmarkHistory.map(pt => [pt.date, pt.price]))
  const aligned: { date: string; pVal: number; bPrice: number }[] = []

  let lastBench: number | null = null
  for (const pt of portfolioHistory) {
    if (benchMap.has(pt.date)) {
      lastBench = benchMap.get(pt.date)!
    }
    if (lastBench !== null && lastBench > 0 && pt.value > 0) {
      aligned.push({ date: pt.date, pVal: pt.value, bPrice: lastBench })
    }
  }

  if (aligned.length === 0) return []

  const p0 = aligned[0].pVal
  const b0 = aligned[0].bPrice

  return aligned.map(pt => ({
    date: pt.date,
    portfolioPct: ((pt.pVal - p0) / p0) * 100,
    benchmarkPct: ((pt.bPrice - b0) / b0) * 100,
  }))
}
