import { describe, expect, it } from 'vitest'
import { inferDomicile, inferRiskLevel } from './classification'

describe('inferRiskLevel', () => {
  it('categorizes personal 5-level asset risk tiers automatically', () => {
    expect(inferRiskLevel('CASH')).toBe(1)
    expect(inferRiskLevel('TIME_DEPOSIT')).toBe(2)
    expect(inferRiskLevel('FIXED_INCOME')).toBe(2)
    expect(inferRiskLevel('ETF', 'TLT', 'iShares 20+ Year Treasury Bond')).toBe(2)
    expect(inferRiskLevel('WEALTH_INSURANCE')).toBe(3)
    expect(inferRiskLevel('STOCK', 'AAPL', 'Apple Inc.')).toBe(4)
    expect(inferRiskLevel('ETF', 'VOO', 'Vanguard S&P 500')).toBe(4)
    expect(inferRiskLevel('DERIVATIVE')).toBe(5)
    expect(inferRiskLevel('CRYPTO', 'BTC-USD', 'Bitcoin')).toBe(5)
    expect(inferRiskLevel('ETF', 'TQQQ', 'ProShares UltraPro QQQ')).toBe(5)
  })
})

describe('inferDomicile', () => {
  it('infers domicile from ticker suffix, global ETFs, and currency fallback', () => {
    expect(inferDomicile('0700.HK', 'HKD', 'Tencent')).toBe('Hong Kong')
    expect(inferDomicile('RY.TO', 'CAD', 'Royal Bank')).toBe('Canada')
    expect(inferDomicile('2330.TW', 'TWD', 'TSMC')).toBe('Taiwan')
    expect(inferDomicile('VT', 'USD', 'Vanguard Total World')).toBe('Global')
    expect(inferDomicile(null, 'CAD', 'RBC Savings')).toBe('Canada')
    expect(inferDomicile('AAPL', 'USD', 'Apple Inc.')).toBe('United States')
  })
})
