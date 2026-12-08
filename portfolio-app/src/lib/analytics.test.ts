import { describe, expect, it } from 'vitest'
import type { Holding } from '@/types'
import { computePortfolioAnalytics, estimateVolatility, buildBenchmarkComparison } from './analytics'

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

  it('suppresses intraday market change when manualPrice is set and tracks cash/manual history', () => {
    const hManual = baseHolding({
      id: 'm1',
      ticker: 'AAPL',
      quantity: 5,
      purchasePrice: 100,
      manualPrice: 120,
      purchaseDate: '2026-01-01',
    })
    const hCash = baseHolding({
      id: 'c1',
      assetName: 'USD Cash',
      assetType: 'CASH',
      ticker: null,
      quantity: 500,
      purchasePrice: 1,
      currentPrice: 1,
      purchaseDate: '2026-01-01',
    })
    const marketDataMap = new Map([['AAPL', { change: 10 }]])
    const histories = new Map([
      ['MSFT', [{ date: '2026-01-10', price: 400 }, { date: '2026-01-11', price: 405 }]],
    ])

    const a = computePortfolioAnalytics(
      [hManual, hCash],
      { USD: 1 },
      'USD',
      marketDataMap,
      histories
    )

    expect(a.dailyChange).toBe(0)
    expect(a.history).toEqual([
      { date: '2026-01-10', value: 1100 },
      { date: '2026-01-11', value: 1100 },
    ])
  })

  it('aggregates dividends and realized gain/loss into totalReturn', () => {
    const h = baseHolding({
      id: 'd1',
      quantity: 5,
      purchasePrice: 100,
      currentPrice: 120,
      transactions: [
        { id: 't1', type: 'BUY', quantity: 10, price: 100, fees: 0, date: '2026-01-01' },
        { id: 't2', type: 'SELL', quantity: 5, price: 120, fees: 0, date: '2026-02-01' },
        { id: 't3', type: 'DIVIDEND', quantity: 0, price: 25, fees: 0, date: '2026-03-01' },
      ],
    })

    const a = computePortfolioAnalytics([h], { USD: 1 }, 'USD')
    expect(a.totalGainLoss).toBeCloseTo(100, 5) // 5 * (120 - 100)
    expect(a.realizedGainLoss).toBeCloseTo(100, 5) // 5 * (120 - 100)
    expect(a.totalDividends).toBeCloseTo(25, 5)
    expect(a.totalReturn).toBeCloseTo(225, 5)
  })

  it('computes entity, domicile, and 5-level risk breakdowns', () => {
    const hCash = baseHolding({
      id: 'c1',
      assetName: 'HSBC HKD Cash',
      assetType: 'CASH',
      ticker: null,
      currency: 'HKD',
      quantity: 780,
      purchasePrice: 1,
      currentPrice: 1,
      entity: 'HSBC',
    })
    const hStock = baseHolding({
      id: 's1',
      assetName: 'Royal Bank',
      assetType: 'STOCK',
      ticker: 'RY.TO',
      currency: 'CAD',
      quantity: 2,
      purchasePrice: 100,
      currentPrice: 140,
      entity: 'RBC',
    })
    const a = computePortfolioAnalytics(
      [hCash, hStock],
      { USD: 1, HKD: 7.8, CAD: 1.4 },
      'USD'
    )
    // hCash = 100 USD, hStock = 280 / 1.4 = 200 USD
    expect(a.entityBreakdown.find(e => e.name === 'RBC')?.value).toBeCloseTo(200, 5)
    expect(a.entityBreakdown.find(e => e.name === 'HSBC')?.value).toBeCloseTo(100, 5)
    expect(a.domicileBreakdown.find(d => d.name === 'Canada')?.value).toBeCloseTo(200, 5)
    expect(a.domicileBreakdown.find(d => d.name === 'Hong Kong')?.value).toBeCloseTo(100, 5)
    expect(a.riskLevelBreakdown.find(r => r.level === 1)?.value).toBeCloseTo(100, 5)
    expect(a.riskLevelBreakdown.find(r => r.level === 4)?.value).toBeCloseTo(200, 5)
  })
})

describe('buildBenchmarkComparison', () => {
  it('normalizes portfolio and benchmark series to cumulative % return', () => {
    const p = [
      { date: '2026-01-01', value: 1000 },
      { date: '2026-01-02', value: 1100 },
    ]
    const b = [
      { date: '2026-01-01', price: 500 },
      { date: '2026-01-02', price: 525 },
    ]
    const cmp = buildBenchmarkComparison(p, b)
    expect(cmp).toEqual([
      { date: '2026-01-01', portfolioPct: 0, benchmarkPct: 0 },
      { date: '2026-01-02', portfolioPct: 10, benchmarkPct: 5 },
    ])
  })
})
