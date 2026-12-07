import { describe, expect, it } from 'vitest'
import { convertCurrency } from './fx-rates'

describe('convertCurrency', () => {
  it('matches identity when currencies are identical', () => {
    expect(convertCurrency(100, 'USD', 'USD', { USD: 1, HKD: 7.8 })).toBe(100)
  })

  // USD-base map: USD=1 meaning 1 USD = HKD HKD-rate (rates[HKD]=7.8)
  it('converts HKD amounts into USD-base terms', () => {
    const rates = { USD: 1, HKD: 7.8, EUR: 0.92 }
    const usdEquivalent = convertCurrency(780, 'HKD', 'USD', rates)
    expect(usdEquivalent).toBeCloseTo(100, 5)
    const hkFromUsd = convertCurrency(100, 'USD', 'HKD', rates)
    expect(hkFromUsd).toBeCloseTo(780, 5)
  })
})
