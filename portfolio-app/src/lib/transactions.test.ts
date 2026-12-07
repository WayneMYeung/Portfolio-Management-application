import { describe, expect, it } from 'vitest'
import {
  OversellError,
  computeHoldingPositionFromTransactions,
  computeTaxYearBreakdown,
  getTransactionTotal,
} from './transactions'

describe('computeHoldingPositionFromTransactions', () => {
  it('reduces totalCost proportionally on partial SELL without inflating avg cost', () => {
    const result = computeHoldingPositionFromTransactions([
      { type: 'BUY', quantity: 10, price: 100, fees: 0, date: '2026-01-01' },
      { type: 'BUY', quantity: 10, price: 200, fees: 0, date: '2026-02-01' },
      // Weighted avg cost before sell = (1000 + 2000) / 20 = 150
      { type: 'SELL', quantity: 10, price: 250, fees: 10, date: '2026-03-01' },
    ])

    expect(result.quantity).toBeCloseTo(10, 6)
    expect(result.purchasePrice).toBeCloseTo(150, 6)
    expect(result.totalCost).toBeCloseTo(1500, 6)
    // Proceeds (2500 - 10) - Cost removed (1500) = 990
    expect(result.realizedGainLoss).toBeCloseTo(990, 6)
  })

  it('handles full liquidation followed by a re-buy', () => {
    const result = computeHoldingPositionFromTransactions([
      { type: 'BUY', quantity: 5, price: 100, fees: 5, date: '2026-01-01' }, // total 505, avg 101
      { type: 'SELL', quantity: 5, price: 120, fees: 5, date: '2026-02-01' }, // proceeds 595, gain 90
      { type: 'BUY', quantity: 4, price: 150, fees: 0, date: '2026-03-01' },
    ])

    expect(result.quantity).toBeCloseTo(4, 6)
    expect(result.purchasePrice).toBeCloseTo(150, 6)
    expect(result.realizedGainLoss).toBeCloseTo(90, 6)
  })

  it('tracks lump-sum and per-share dividends without altering cost basis', () => {
    const result = computeHoldingPositionFromTransactions([
      { type: 'BUY', quantity: 10, price: 100, fees: 0, date: '2026-01-01' },
      { type: 'DIVIDEND', quantity: 0, price: 25, fees: 0, date: '2026-02-01' },
      { type: 'DIVIDEND', quantity: 10, price: 1.5, fees: 1, date: '2026-03-01' },
    ])

    expect(result.quantity).toBeCloseTo(10, 6)
    expect(result.purchasePrice).toBeCloseTo(100, 6)
    expect(result.totalDividends).toBeCloseTo(25 + 14, 6)
  })

  it('throws OversellError when SELL exceeds held quantity chronologically', () => {
    expect(() =>
      computeHoldingPositionFromTransactions([
        { type: 'BUY', quantity: 5, price: 100, fees: 0, date: '2026-02-01' },
        { type: 'SELL', quantity: 5, price: 110, fees: 0, date: '2026-01-01' },
      ])
    ).toThrow(OversellError)
  })
})

describe('getTransactionTotal', () => {
  it('computes net totals for BUY, SELL, and DIVIDEND', () => {
    expect(getTransactionTotal({ type: 'BUY', quantity: 2, price: 50, fees: 5 })).toBe(105)
    expect(getTransactionTotal({ type: 'SELL', quantity: 2, price: 50, fees: 5 })).toBe(95)
    expect(getTransactionTotal({ type: 'DIVIDEND', quantity: 0, price: 30, fees: 2 })).toBe(28)
  })
})

describe('computeTaxYearBreakdown', () => {
  it('groups realized gains and dividends by calendar year', () => {
    const years = computeTaxYearBreakdown([
      { type: 'BUY', quantity: 10, price: 100, fees: 0, date: '2025-01-15' },
      { type: 'SELL', quantity: 4, price: 125, fees: 0, date: '2025-11-20' }, // +100
      { type: 'DIVIDEND', quantity: 0, price: 15, fees: 0, date: '2025-12-01' },
      { type: 'SELL', quantity: 6, price: 150, fees: 0, date: '2026-03-10' }, // +300
    ])
    expect(years).toHaveLength(2)
    expect(years[0]).toMatchObject({ year: 2026, realizedGainLoss: 300, dividends: 0, sellCount: 1 })
    expect(years[1]).toMatchObject({ year: 2025, realizedGainLoss: 100, dividends: 15, sellCount: 1, dividendCount: 1 })
  })
})
