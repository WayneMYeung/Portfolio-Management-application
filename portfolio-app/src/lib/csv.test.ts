import { describe, expect, it } from 'vitest'
import { parseHoldingsCsv, parseTransactionsCsv, toCsv } from './csv'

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

  it('parses transaction ledger CSV rows for BUY, SELL, and DIVIDEND', () => {
    const csv = [
      'Date,Symbol,Action,Qty,Price,Commission,Currency',
      '2026-01-10,VOO,BOUGHT,5,480,1.5,USD',
      '2026-03-20,VOO,DIV,0,12.5,0,USD',
      '2026-05-01,VOO,SOLD,2,510,1.0,USD',
    ].join('\n')

    const res = parseTransactionsCsv(csv)
    expect(res.errors).toHaveLength(0)
    expect(res.valid).toHaveLength(3)
    expect(res.valid[0].type).toBe('BUY')
    expect(res.valid[1].type).toBe('DIVIDEND')
    expect(res.valid[2].type).toBe('SELL')
  })
})
