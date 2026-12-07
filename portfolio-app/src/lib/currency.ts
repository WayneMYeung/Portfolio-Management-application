// src/lib/currency.ts
// Pure currency conversion helper safe for both client and server modules

export function convertCurrency(
  amount: number,
  from: string,
  to: string,
  rates: Record<string, number>
): number {
  if (from === to) return amount
  const fromRate = rates[from] ?? 1
  const toRate = rates[to] ?? 1
  const baseAmount = amount / fromRate
  return baseAmount * toRate
}
