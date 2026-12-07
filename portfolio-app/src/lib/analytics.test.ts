import { describe, expect, it } from 'vitest'
import type { Holding } from '@/types'
import { computePortfolioAnalytics, estimateVolatility } from './analytics'

function baseHolding(overrides: Partial<Holding> = {}): Holding {
  const now = new Date().toISOString()
  return {
    id: 'h1',
    assetName: 'Test',
    ticker: 'TEST',
    assetType: 'STOCK',
    quantity: 10,
    purchasePrice: 100,
    currency: 'USD',
    purchaseDate: now,
    currentPrice: 110,
    manualPrice: null,
    notes: null,
    isActive: true,
    portfolioId: 'p1',
    createdAt: now,
    updatedAt: now,
    ...overrides,
  }
}

describe('estimateVolatility', () => {
  it('returns 0 for short series', () => {
    expect(estimateVolatility([100])).toBe(0)
    expect(estimateVolatility(Array(9).fill(100))).toBe(0)
  })

  it('computes positive vol for drifting series', () => {
    const prices = Array.from({ length: 30 }, (_, i) => 100 + i * 0.5)
    const vol = estimateVolatility(prices)
    expect(vol).toBeGreaterThan(0)
  })
})

describe('computePortfolioAnalytics', () => {
  it('sums value and derives allocation pct', () => {
    const h1 = baseHolding({ id: 'a', assetType: 'STOCK', quantity: 10, purchasePrice: 100, currentPrice: 110 })
    const h2 = baseHolding({
      id: 'b',
      assetType: 'ETF',
      quantity: 2,
      purchasePrice: 50,
      currentPrice: 50,
      ticker: null,
      manualPrice: 50,
    })
    const rates = { USD: 1, HKD: 7.8, EUR: 0.92, TWD: 32 }
    const a = computePortfolioAnalytics([h1, h2], rates, 'USD', new Map())

    expect(a.totalValue).toBeCloseTo(10 * 110 + 2 * 50, 5)
    expect(a.totalCost).toBeCloseTo(10 * 100 + 2 * 50, 5)
    expect(a.totalGainLoss).toBeCloseTo(a.totalValue - a.totalCost, 5)

    expect(a.allocationByType.length).toBeGreaterThanOrEqual(2)
    const stockPct =
      a.allocationByType.find(x => x.name === 'Stocks')?.pct ?? 0
    expect(stockPct).toBeCloseTo(((10 * 110) / (10 * 110 + 2 * 50)) * 100, 2)
    expect(Math.max(...a.holdings.map(x => x.allocationPct))).toBeGreaterThanOrEqual(Math.min(...a.holdings.map(x => x.allocationPct)))
  })
})
