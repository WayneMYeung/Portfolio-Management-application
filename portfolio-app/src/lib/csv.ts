// src/lib/csv.ts
// Pure RFC-4180 CSV serialization/parsing and flexible brokerage holding mapper

import type { AssetType } from '@/types'

const VALID_ASSET_TYPES = new Set<AssetType>([
  'STOCK',
  'ETF',
  'CASH',
  'FIXED_INCOME',
  'WEALTH_INSURANCE',
  'CRYPTO',
  'STRUCTURED',
  'TIME_DEPOSIT',
  'DERIVATIVE',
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

export interface NormalizedImportTransaction {
  date: string
  assetName: string
  ticker: string | null
  assetType: AssetType
  type: 'BUY' | 'SELL' | 'DIVIDEND'
  quantity: number
  price: number
  fees: number
  currency: string
  notes: string | null
}

export interface CsvTransactionImportResult {
  valid: NormalizedImportTransaction[]
  errors: { row: number; reason: string }[]
}

export function parseTransactionsCsv(text: string): CsvTransactionImportResult {
  const matrix = parseCsvRows(text)
  if (matrix.length < 2) {
    return {
      valid: [],
      errors: [{ row: 1, reason: 'CSV must include a header row and at least one transaction row' }],
    }
  }

  const headers = matrix[0].map(h => h.toLowerCase().replace(/[^a-z0-9]/g, ''))
  const valid: NormalizedImportTransaction[] = []
  const errors: { row: number; reason: string }[] = []

  for (let i = 1; i < matrix.length; i++) {
    const cols = matrix[i]
    const record: Record<string, string> = {}
    headers.forEach((h, idx) => {
      record[h] = cols[idx] ?? ''
    })

    const ticker = pickField(record, ['ticker', 'symbol', 'code', 'stockcode']).toUpperCase() || null
    const assetName =
      pickField(record, ['assetname', 'name', 'description', 'security']) || ticker || ''
    const rawTxType = pickField(record, ['type', 'action', 'side', 'txtype']).toUpperCase()
    const txType: 'BUY' | 'SELL' | 'DIVIDEND' | null =
      rawTxType.startsWith('BUY') || rawTxType === 'BOUGHT' || rawTxType === 'PURCHASE'
        ? 'BUY'
        : rawTxType.startsWith('SELL') || rawTxType === 'SOLD'
        ? 'SELL'
        : rawTxType.startsWith('DIV')
        ? 'DIVIDEND'
        : null

    const rawAssetType = pickField(record, ['assettype', 'category', 'assetclass'])
      .toUpperCase()
      .replace(/[\s-]+/g, '_')
    const assetType: AssetType = VALID_ASSET_TYPES.has(rawAssetType as AssetType)
      ? (rawAssetType as AssetType)
      : 'STOCK'

    const quantityRaw = pickField(record, ['quantity', 'qty', 'shares', 'units'])
    const quantity = quantityRaw ? Math.abs(parseNum(quantityRaw)) : 0
    const price = Math.abs(parseNum(pickField(record, ['price', 'unitprice', 'amount', 'rate'])))
    const feesRaw = pickField(record, ['fees', 'fee', 'commission'])
    const fees = feesRaw ? Math.abs(parseNum(feesRaw)) : 0
    const currency = (pickField(record, ['currency', 'ccy', 'curr']) || 'USD').toUpperCase().slice(0, 3)
    const rawDate = pickField(record, ['date', 'tradedate', 'settledate'])
    const notes = pickField(record, ['notes', 'note', 'memo']) || null

    if (!assetName) {
      errors.push({ row: i + 1, reason: 'Missing ticker or assetName' })
      continue
    }
    if (!txType) {
      errors.push({ row: i + 1, reason: `Unsupported transaction type "${rawTxType}"` })
      continue
    }
    if (txType !== 'DIVIDEND' && (!Number.isFinite(quantity) || quantity <= 0)) {
      errors.push({ row: i + 1, reason: `Invalid quantity for ${assetName}` })
      continue
    }
    if (!Number.isFinite(price) || price < 0) {
      errors.push({ row: i + 1, reason: `Invalid price/amount for ${assetName}` })
      continue
    }
    if (!Number.isFinite(fees) || fees < 0) {
      errors.push({ row: i + 1, reason: `Invalid fees for ${assetName}` })
      continue
    }
    const parsedDate = new Date(rawDate)
    if (!rawDate || Number.isNaN(parsedDate.getTime())) {
      errors.push({ row: i + 1, reason: `Invalid date "${rawDate}"` })
      continue
    }

    valid.push({
      date: parsedDate.toISOString().split('T')[0],
      assetName,
      ticker,
      assetType,
      type: txType,
      quantity,
      price,
      fees,
      currency,
      notes,
    })
  }

  return { valid, errors }
}

export const TRANSACTIONS_CSV_TEMPLATE = toCsv(
  ['date', 'ticker', 'assetName', 'type', 'quantity', 'price', 'fees', 'currency', 'notes'],
  [
    ['2026-01-15', 'VOO', 'Vanguard S&P 500 ETF', 'BUY', 10, 480.5, 1.5, 'USD', 'Initial buy'],
    ['2026-03-25', 'VOO', 'Vanguard S&P 500 ETF', 'DIVIDEND', 0, 18.2, 0, 'USD', 'Q1 dividend'],
    ['2026-06-10', 'VOO', 'Vanguard S&P 500 ETF', 'SELL', 2, 515.0, 1.0, 'USD', 'Trim'],
  ]
)
