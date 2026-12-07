import { describe, expect, it } from 'vitest'
import { parseHoldingsCsv, toCsv } from './csv'

describe('csv helpers', () => {
  it('serializes and escapes commas and quotes in RFC-4180 format', () => {
    const out = toCsv(['name', 'notes'], [['Apple, Inc.', 'Said "hold"']])
    expect(out).toBe('name,notes\r\n"Apple, Inc.","Said ""hold"""')
  })

  it('parses generic and brokerage-style headers and flags invalid rows', () => {
    const csv = [
      'Symbol,Description,Quantity,Avg Cost,Currency,Date',
      'AAPL,"Apple, Inc.",10,180.50,USD,2026-01-10',
      'BAD,,0,100,USD,2026-01-10',
    ].join('\n')

    const result = parseHoldingsCsv(csv)
    expect(result.valid).toHaveLength(1)
    expect(result.valid[0]).toMatchObject({
      assetName: 'Apple, Inc.',
      ticker: 'AAPL',
      assetType: 'STOCK',
      quantity: 10,
      purchasePrice: 180.5,
      currency: 'USD',
      purchaseDate: '2026-01-10',
    })
    expect(result.errors).toHaveLength(1)
    expect(result.errors[0].row).toBe(3)
  })
})
