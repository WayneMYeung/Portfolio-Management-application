// src/lib/utils.ts
import { clsx, type ClassValue } from 'clsx'
import { twMerge } from 'tailwind-merge'

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs))
}

export function formatCurrency(
  value: number,
  currency = 'USD',
  compact = false
): string {
  const opts: Intl.NumberFormatOptions = {
    style: 'currency',
    currency,
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }
  if (compact && Math.abs(value) >= 1000) {
    opts.notation = 'compact'
    opts.maximumFractionDigits = 1
  }
  return new Intl.NumberFormat('en-US', opts).format(value)
}

export function formatPct(value: number, decimals = 2): string {
  return `${value >= 0 ? '+' : ''}${value.toFixed(decimals)}%`
}

export function formatNumber(value: number): string {
  return new Intl.NumberFormat('en-US').format(value)
}

export function getGainLossColor(value: number): string {
  if (value > 0) return 'text-emerald-600 dark:text-emerald-400'
  if (value < 0) return 'text-rose-600 dark:text-rose-400'
  return 'text-slate-600 dark:text-slate-400'
}

export function getAssetTypeLabel(type: string): string {
  const labels: Record<string, string> = {
    STOCK: 'Stock',
    ETF: 'ETF',
    CASH: 'Cash',
    FIXED_INCOME: 'Fixed Income',
    WEALTH_INSURANCE: 'Wealth Insurance',
    CRYPTO: 'Crypto',
    STRUCTURED: 'Structured',
    TIME_DEPOSIT: 'Time Deposit',
    DERIVATIVE: 'Derivative',
  }
  return labels[type] ?? type
}

export const ASSET_TYPE_COLORS: Record<string, string> = {
  STOCK: '#3b82f6',
  ETF: '#8b5cf6',
  CASH: '#22c55e',
  FIXED_INCOME: '#06b6d4',
  WEALTH_INSURANCE: '#14b8a6',
  CRYPTO: '#f59e0b',
  STRUCTURED: '#ec4899',
  TIME_DEPOSIT: '#0ea5e9',
  DERIVATIVE: '#f43f5e',
}

export const CHART_COLORS = [
  '#3b82f6', '#8b5cf6', '#22c55e', '#f59e0b',
  '#ec4899', '#06b6d4', '#ef4444', '#84cc16',
]

export const CURRENCIES = ['USD', 'HKD', 'CAD', 'TWD', 'CNY', 'EUR', 'GBP', 'JPY', 'SGD']
export const ASSET_TYPES = [
  'CASH',
  'TIME_DEPOSIT',
  'FIXED_INCOME',
  'WEALTH_INSURANCE',
  'STOCK',
  'ETF',
  'STRUCTURED',
  'CRYPTO',
  'DERIVATIVE',
]
