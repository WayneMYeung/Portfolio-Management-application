// src/lib/classification.ts
// Pure helpers for Entity presets, Domicile auto-inference, and 5-level Risk Tier categorization

export const ENTITY_PRESETS = ['IBKR', 'RBC', 'HSBC', 'Futu/Moomoo', 'Schwab', 'Bank'] as const

export const DOMICILE_OPTIONS = [
  'United States',
  'Hong Kong',
  'Canada',
  'China',
  'Taiwan',
  'United Kingdom',
  'Europe',
  'Japan',
  'Singapore',
  'Global',
  'Other',
] as const

export const RISK_LEVELS = [
  { level: 1, label: 'Level 1 - Cash', short: 'L1 Cash', color: '#10b981' },
  { level: 2, label: 'Level 2 - Fixed Income', short: 'L2 Fixed Income', color: '#06b6d4' },
  { level: 3, label: 'Level 3 - Wealth Insurance', short: 'L3 Insurance', color: '#3b82f6' },
  { level: 4, label: 'Level 4 - Stocks', short: 'L4 Stocks', color: '#f59e0b' },
  { level: 5, label: 'Level 5 - Derivatives', short: 'L5 Derivatives', color: '#f43f5e' },
] as const

export function getRiskLevelLabel(level: number): string {
  return RISK_LEVELS.find(r => r.level === level)?.label ?? `Level ${level}`
}

export function getRiskLevelColor(level: number): string {
  return RISK_LEVELS.find(r => r.level === level)?.color ?? '#64748b'
}

const BOND_ETF_TICKERS = new Set([
  'TLT',
  'IEF',
  'BND',
  'AGG',
  'SHY',
  'SGOV',
  'ZROZ',
  'VGIT',
  'EDV',
  'VGLT',
  'SCHZ',
  '2819.HK',
  'XBB.TO',
])

const DERIVATIVE_ETF_TICKERS = new Set(['TQQQ', 'SQQQ', 'SOXL', 'SOXS', 'UVXY', 'SPXL', 'SPXU'])

const GLOBAL_TICKERS = new Set(['VT', 'VWRA.L', 'ACWI', 'URTH', 'XEQT.TO', 'VEQT.TO'])

/**
 * Infers personal 5-level risk tier (1 = Cash ... 5 = Derivatives) from asset type, ticker, and name.
 */
export function inferRiskLevel(
  assetType: string,
  ticker?: string | null,
  assetName?: string | null
): number {
  const upperTicker = ticker?.trim().toUpperCase() ?? ''
  const upperName = assetName?.trim().toUpperCase() ?? ''

  if (assetType === 'CASH') return 1
  if (assetType === 'TIME_DEPOSIT' || assetType === 'FIXED_INCOME') return 2
  if (assetType === 'WEALTH_INSURANCE') return 3
  if (assetType === 'DERIVATIVE' || assetType === 'STRUCTURED' || assetType === 'CRYPTO') return 5

  // STOCK or ETF keyword/ticker inspection
  if (BOND_ETF_TICKERS.has(upperTicker)) return 2
  if (
    upperName.includes('TREASURY') ||
    upperName.includes('BOND') ||
    upperName.includes('FIXED INCOME') ||
    upperName.includes('T-BILL')
  ) {
    return 2
  }
  if (
    upperName.includes('INSURANCE') ||
    upperName.includes('QDAP') ||
    upperName.includes('ANNUITY')
  ) {
    return 3
  }
  if (
    DERIVATIVE_ETF_TICKERS.has(upperTicker) ||
    upperName.includes('OPTION') ||
    upperName.includes('WARRANT') ||
    upperName.includes('ELN') ||
    upperName.includes('FUTURE') ||
    upperName.includes('2X') ||
    upperName.includes('3X')
  ) {
    return 5
  }

  return 4
}

/**
 * Infers geographical / domicile exposure from ticker exchange suffix, asset name, or currency.
 */
export function inferDomicile(
  ticker?: string | null,
  currency?: string | null,
  assetName?: string | null
): string {
  const upperTicker = ticker?.trim().toUpperCase() ?? ''
  const upperCurrency = currency?.trim().toUpperCase() ?? ''
  const upperName = assetName?.trim().toUpperCase() ?? ''

  if (
    GLOBAL_TICKERS.has(upperTicker) ||
    upperName.includes('GLOBAL') ||
    upperName.includes('ALL-WORLD') ||
    upperName.includes('MSCI WORLD')
  ) {
    return 'Global'
  }

  if (upperTicker.endsWith('.HK')) return 'Hong Kong'
  if (upperTicker.endsWith('.TO') || upperTicker.endsWith('.V') || upperTicker.endsWith('.CN')) {
    return 'Canada'
  }
  if (upperTicker.endsWith('.TW') || upperTicker.endsWith('.TWO')) return 'Taiwan'
  if (upperTicker.endsWith('.SS') || upperTicker.endsWith('.SZ')) return 'China'
  if (upperTicker.endsWith('.L')) return 'United Kingdom'
  if (upperTicker.endsWith('.T')) return 'Japan'
  if (upperTicker.endsWith('.SI')) return 'Singapore'

  switch (upperCurrency) {
    case 'HKD':
      return 'Hong Kong'
    case 'CAD':
      return 'Canada'
    case 'TWD':
      return 'Taiwan'
    case 'CNY':
      return 'China'
    case 'GBP':
      return 'United Kingdom'
    case 'EUR':
      return 'Europe'
    case 'JPY':
      return 'Japan'
    case 'SGD':
      return 'Singapore'
    case 'USD':
      return 'United States'
    default:
      return 'Other'
  }
}
