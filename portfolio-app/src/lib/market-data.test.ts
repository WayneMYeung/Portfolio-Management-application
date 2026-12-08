import { describe, expect, it } from 'vitest'
import { normalizeYahooPrice } from './market-data'

describe('normalizeYahooPrice', () => {
  it('converts London GBp and GBX pence quotes to GBP pounds', () => {
    expect(normalizeYahooPrice(48500, 'GBp')).toEqual({ price: 485, currency: 'GBP' })
    expect(normalizeYahooPrice(1234, 'GBX')).toEqual({ price: 12.34, currency: 'GBP' })
  })

  it('keeps standard currencies unchanged', () => {
    expect(normalizeYahooPrice(615.25, 'USD')).toEqual({ price: 615.25, currency: 'USD' })
    expect(normalizeYahooPrice(385, 'HKD')).toEqual({ price: 385, currency: 'HKD' })
    expect(normalizeYahooPrice(142.5, 'cad')).toEqual({ price: 142.5, currency: 'CAD' })
  })
})
