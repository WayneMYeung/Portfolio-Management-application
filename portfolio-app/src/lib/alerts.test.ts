import { describe, expect, it } from 'vitest'
import { computePortfolioAnalytics } from './analytics'
import { evaluatePortfolioAlerts } from './alerts'
import type { Holding } from '@/types'

function makeHolding(overrides: Partial<Holding> = {}): Holding {
  const now = '2026-12-01T00:00:00.000Z'
  return {
    id: 'h1',
    assetName: 'Apple Inc.',
    ticker: 'AAPL',
    assetType: 'STOCK',
    quantity: 10,
    purchasePrice: 100,
    currency: 'USD',
    purchaseDate: now,
    currentPrice: 70,
    manualPrice: null,
    notes: null,
    isActive: true,
    portfolioId: 'p1',
    createdAt: now,
    updatedAt: now,
    ...overrides,
  }
}

describe('evaluatePortfolioAlerts', () => {
  it('detects concentration, drawdown, and upcoming maturity alerts', () => {
    const holdings = [
      makeHolding({ id: 'h1', assetName: 'Apple Inc.', quantity: 10, purchasePrice: 100, currentPrice: 70 }),
      makeHolding({
        id: 'h2',
        assetName: 'HKD Time Deposit',
        ticker: null,
        assetType: 'TIME_DEPOSIT',
        quantity: 200,
        purchasePrice: 1,
        currentPrice: 1,
        maturityDate: '2026-12-15T00:00:00.000Z',
      }),
    ]
    const analytics = computePortfolioAnalytics(holdings, { USD: 1 }, 'USD')
    const alerts = evaluatePortfolioAlerts({
      portfolioId: 'p1',
      portfolioName: 'Core',
      analytics,
      now: new Date('2026-12-07T00:00:00.000Z'),
    })

    const categories = alerts.map(a => a.category)
    expect(categories).toContain('concentration')
    expect(categories).toContain('drawdown')
    expect(categories).toContain('maturity')
  })
})
