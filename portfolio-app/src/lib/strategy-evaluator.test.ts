import { describe, expect, it } from 'vitest'
import type { HoldingWithAnalytics, StrategyBucket, InvestmentStrategy } from '@/types'
import { StrategyEvaluator } from './strategy-evaluator'

function analyticHolding(overrides: Partial<HoldingWithAnalytics> = {}): HoldingWithAnalytics {
  const now = new Date().toISOString()
  return {
    id: 'h1',
    assetName: 'AAPL',
    ticker: 'AAPL',
    assetType: 'STOCK',
    quantity: 1,
    purchasePrice: 100,
    currency: 'USD',
    purchaseDate: now,
    currentPrice: 100,
    manualPrice: null,
    notes: null,
    isActive: true,
    portfolioId: 'p1',
    createdAt: now,
    updatedAt: now,
    effectivePrice: 100,
    marketValue: 100,
    marketValueBase: 60,
    costBasis: 100,
    gainLoss: 0,
    gainLossPct: 0,
    allocationPct: 60,
    ...overrides,
  }
}

describe('StrategyEvaluator.flattenStrategy', () => {
  it('multiplies nested weights onto leaves', () => {
    const tree: StrategyBucket = {
      id: 'root',
      label: 'Root',
      weight: 1,
      children: [
        {
          id: 'half',
          label: 'Half',
          weight: 0.5,
          children: [
            { id: 'leaf1', label: 'L1', weight: 0.6, assetType: 'STOCK' },
            { id: 'leaf2', label: 'L2', weight: 0.4, assetType: 'ETF' },
          ],
        },
        { id: 'other', label: 'Other', weight: 0.5, assetType: 'CASH' },
      ],
    }
    const leaves = StrategyEvaluator.flattenStrategy(tree)
    const byId = Object.fromEntries(leaves.map(l => [l.id, l.weight]))
    expect(byId.leaf1).toBeCloseTo(0.5 * 0.6, 10)
    expect(byId.leaf2).toBeCloseTo(0.5 * 0.4, 10)
    expect(byId.other).toBeCloseTo(0.5, 10)
    expect(leaves.reduce((s, x) => s + x.weight, 0)).toBeCloseTo(1, 10)
  })
})

describe('StrategyEvaluator.evaluate', () => {
  it('matches holdings to ticker leaves and emits drift', () => {
    const holdings = [
      analyticHolding({ ticker: 'AAPL', marketValueBase: 60 }),
      analyticHolding({ id: 'h2', ticker: 'AGG', assetName: 'Bond', marketValueBase: 40 }),
    ]
    const now = new Date().toISOString()
    const strategy: InvestmentStrategy = {
      id: 's1',
      name: '60/40',
      isActive: true,
      portfolioId: 'p1',
      createdAt: now,
      updatedAt: now,
      tree: {
        id: 'root',
        label: 'Root',
        weight: 1,
        children: [
          { id: 'eq', label: 'EQ', weight: 0.6, ticker: 'AAPL' },
          { id: 'fi', label: 'Bonds', weight: 0.4, ticker: 'AGG' },
        ],
      },
    }

    const report = StrategyEvaluator.evaluate(holdings, strategy, 100)
    expect(report.items.every(i => typeof i.actualPct === 'number')).toBe(true)
    const eq = report.items.find(i => i.bucketId === 'eq')
    expect(eq?.actualPct).toBeCloseTo(60, 5)
    expect(eq?.targetPct).toBeCloseTo(60, 5)
  })

  it('respects explicit strategyBucketId override and separates All-Weather ETF buckets', async () => {
    const { PRESET_STRATEGIES } = await import('./strategy-registry')
    const allWeather = PRESET_STRATEGIES.find(s => s.id === 'preset_all_weather')!

    const holdings = [
      analyticHolding({ id: 'h1', ticker: 'TLT', assetName: '20Y Treasury', assetType: 'ETF', marketValueBase: 40 }),
      analyticHolding({ id: 'h2', ticker: 'DBC', assetName: 'Commodity Index', assetType: 'ETF', marketValueBase: 10 }),
      analyticHolding({
        id: 'h3',
        ticker: 'CUSTOM',
        assetName: 'Custom Bond Fund',
        assetType: 'STOCK',
        strategyBucketId: 'mtb',
        marketValueBase: 50,
      }),
    ]

    const report = StrategyEvaluator.evaluate(holdings, allWeather, 100)
    expect(report.items.find(i => i.bucketId === 'ltb')?.actualPct).toBeCloseTo(40, 5)
    expect(report.items.find(i => i.bucketId === 'comm')?.actualPct).toBeCloseTo(10, 5)
    expect(report.items.find(i => i.bucketId === 'mtb')?.actualPct).toBeCloseTo(50, 5)
  })
})
