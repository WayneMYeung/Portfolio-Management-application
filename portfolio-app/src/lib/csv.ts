// src/lib/csv.ts
// Pure RFC-4180 CSV serialization/parsing and flexible brokerage holding mapper

import type { AssetType } from '@/types'

const VALID_ASSET_TYPES = new Set<AssetType>([
  'STOCK',
  'ETF',
  'CASH',
  'CRYPTO',
  'STRUCTURED',
  'TIME_DEPOSIT',
])

export function escapeCsvCell(value: string | number | null | undefined): string {
  if (value === null || value === undefined) return ''
  const str = String(value)
  if (/[",\r\n]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`
  }
  return str
}

export function toCsv(
  headers: string[],
  rows: (string | number | null | undefined)[][]
): string {
  const lines = [headers.map(escapeCsvCell).join(',')]
  for (const row of rows) {
    lines.push(row.map(escapeCsvCell).join(','))
  }
  return lines.join('\r\n')
}

export function parseCsvRows(text: string): string[][] {
  const rows: string[][] = []
  let row: string[] = []
  let field = ''
  let inQuotes = false

  for (let i = 0; i < text.length; i++) {
    const ch = text[i]
    if (inQuotes) {
      if (ch === '"') {
        if (text[i + 1] === '"') {
          field += '"'
          i++
        } else {
          inQuotes = false
        }
      } else {
        field += ch
      }
    } else if (ch === '"') {
      inQuotes = true
    } else if (ch === ',') {
      row.push(field.trim())
      field = ''
    } else if (ch === '\r') {
      if (text[i + 1] === '\n') i++
      row.push(field.trim())
      if (row.some(cell => cell.length > 0)) rows.push(row)
      row = []
      field = ''
    } else if (ch === '\n') {
      row.push(field.trim())
      if (row.some(cell => cell.length > 0)) rows.push(row)
      row = []
      field = ''
    } else {
      field += ch
    }
  }

  row.push(field.trim())
  if (row.some(cell => cell.length > 0)) rows.push(row)
  return rows
}

export interface NormalizedImportHolding {
  assetName: string
  ticker: string | null
  assetType: AssetType
  quantity: number
  purchasePrice: number
  currency: string
  purchaseDate: string
  notes: string | null
}

export interface CsvImportResult {
  valid: NormalizedImportHolding[]
  errors: { row: number; reason: string }[]
}

function pickField(record: Record<string, string>, keys: string[]): string {
  for (const k of keys) {
    const val = record[k]
    if (val !== undefined && val.trim() !== '') return val.trim()
  }
  return ''
}

function parseNum(raw: string): number {
  const cleaned = raw.replace(/[$,\s]/g, '')
  return Number(cleaned)
}

/**
 * Parses CSV text supporting generic WealthApp headers as well as common
 * brokerage exports (IBKR, Futu/Moomoo, Schwab).
 */
export function parseHoldingsCsv(text: string): CsvImportResult {
  const matrix = parseCsvRows(text)
  if (matrix.length < 2) {
    return { valid: [], errors: [{ row: 1, reason: 'CSV must include a header row and at least one data row' }] }
  }

  const headers = matrix[0].map(h => h.toLowerCase().replace(/[^a-z0-9]/g, ''))
  const valid: NormalizedImportHolding[] = []
  const errors: { row: number; reason: string }[] = []
  const today = new Date().toISOString().split('T')[0]

  for (let i = 1; i < matrix.length; i++) {
    const cols = matrix[i]
    const record: Record<string, string> = {}
    headers.forEach((h, idx) => {
      record[h] = cols[idx] ?? ''
    })

    const ticker = pickField(record, ['ticker', 'symbol', 'code', 'stockcode']).toUpperCase() || null
    const assetName =
      pickField(record, ['assetname', 'name', 'description', 'security', 'stockname']) ||
      ticker ||
      ''
    const rawType = pickField(record, ['assettype', 'type', 'category', 'assetclass'])
      .toUpperCase()
      .replace(/[\s-]+/g, '_')
    const assetType: AssetType = VALID_ASSET_TYPES.has(rawType as AssetType)
      ? (rawType as AssetType)
      : rawType.includes('ETF')
      ? 'ETF'
      : rawType.includes('CASH')
      ? 'CASH'
      : rawType.includes('CRYPTO')
      ? 'CRYPTO'
      : rawType.includes('DEPOSIT')
      ? 'TIME_DEPOSIT'
      : 'STOCK'

    const quantity = parseNum(pickField(record, ['quantity', 'qty', 'shares', 'units', 'position']))
    const purchasePrice = parseNum(
      pickField(record, ['purchaseprice', 'avgcost', 'costprice', 'costbasisprice', 'price', 'averagecost'])
    )
    const currency = (pickField(record, ['currency', 'ccy', 'curr']) || 'USD').toUpperCase().slice(0, 3)
    const rawDate = pickField(record, ['purchasedate', 'date', 'tradedate', 'opendate']) || today
    const notes = pickField(record, ['notes', 'note', 'memo']) || null

    if (!assetName) {
      errors.push({ row: i + 1, reason: 'Missing assetName or ticker' })
      continue
    }
    if (!Number.isFinite(quantity) || quantity <= 0) {
      errors.push({ row: i + 1, reason: `Invalid quantity for ${assetName}` })
      continue
    }
    if (!Number.isFinite(purchasePrice) || purchasePrice <= 0) {
      errors.push({ row: i + 1, reason: `Invalid purchasePrice for ${assetName}` })
      continue
    }
    const parsedDate = new Date(rawDate)
    if (Number.isNaN(parsedDate.getTime())) {
      errors.push({ row: i + 1, reason: `Invalid date "${rawDate}" for ${assetName}` })
      continue
    }

    valid.push({
      assetName,
      ticker,
      assetType,
      quantity,
      purchasePrice,
      currency,
      purchaseDate: parsedDate.toISOString().split('T')[0],
      notes,
    })
  }

  return { valid, errors }
}

export const HOLDINGS_CSV_TEMPLATE = toCsv(
  ['assetName', 'ticker', 'assetType', 'quantity', 'purchasePrice', 'currency', 'purchaseDate', 'notes'],
  [
    ['Vanguard S&P 500 ETF', 'VOO', 'ETF', 10, 480.5, 'USD', '2026-01-15', 'Core equity'],
    ['Tencent Holdings', '0700.HK', 'STOCK', 100, 385, 'HKD', '2026-02-01', 'HK equity'],
  ]
)
