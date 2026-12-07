// src/lib/transactions.ts
// Pure accounting helpers for transaction-led position tracking (moving weighted-average cost)

export interface TransactionRecord {
  id?: string
  type: string // 'BUY' | 'SELL' | 'DIVIDEND'
  quantity: number
  price: number
  fees: number
  date: Date | string
  createdAt?: Date | string
}

export interface ComputedPosition {
  quantity: number
  purchasePrice: number // moving weighted-average cost per unit
  totalCost: number
  realizedGainLoss: number
  totalDividends: number
}

export class OversellError extends Error {
  constructor(message = 'Sell quantity exceeds held quantity') {
    super(message)
    this.name = 'OversellError'
  }
}

const EPSILON = 1e-9

/**
 * Computes net cash value for a single transaction.
 * For BUY: gross cost + fees.
 * For SELL: gross proceeds - fees.
 * For DIVIDEND: (quantity > 0 ? quantity * price : price) - fees.
 */
export function getTransactionTotal(tx: Pick<TransactionRecord, 'type' | 'quantity' | 'price' | 'fees'>): number {
  const fees = tx.fees ?? 0
  if (tx.type === 'DIVIDEND') {
    const gross = tx.quantity > 0 ? tx.quantity * tx.price : tx.price
    return gross - fees
  }
  if (tx.type === 'SELL') {
    return tx.quantity * tx.price - fees
  }
  return tx.quantity * tx.price + fees
}

/**
 * Replays transactions in chronological order using moving weighted-average cost.
 * Throws OversellError if any SELL exceeds the position held at that point in time.
 */
export function computeHoldingPositionFromTransactions(
  transactions: TransactionRecord[],
  fallbackPurchasePrice = 0
): ComputedPosition {
  const sorted = [...transactions].sort((a, b) => {
    const da = new Date(a.date).getTime()
    const db = new Date(b.date).getTime()
    if (da !== db) return da - db
    const ca = a.createdAt ? new Date(a.createdAt).getTime() : 0
    const cb = b.createdAt ? new Date(b.createdAt).getTime() : 0
    return ca - cb
  })

  let quantity = 0
  let totalCost = 0
  let realizedGainLoss = 0
  let totalDividends = 0
  let lastKnownAvgCost = fallbackPurchasePrice

  for (const tx of sorted) {
    const qty = tx.quantity ?? 0
    const price = tx.price ?? 0
    const fees = tx.fees ?? 0

    if (tx.type === 'BUY') {
      totalCost += qty * price + fees
      quantity += qty
      if (quantity > EPSILON) {
        lastKnownAvgCost = totalCost / quantity
      }
    } else if (tx.type === 'SELL') {
      if (qty > quantity + EPSILON) {
        throw new OversellError(
          `Cannot sell ${qty} units when only ${Number(quantity.toFixed(6))} units are held`
        )
      }
      const avgCost = quantity > EPSILON ? totalCost / quantity : lastKnownAvgCost
      const costRemoved = qty * avgCost
      const proceeds = qty * price - fees

      realizedGainLoss += proceeds - costRemoved
      quantity -= qty
      totalCost = Math.max(0, totalCost - costRemoved)

      if (quantity <= EPSILON) {
        quantity = 0
        totalCost = 0
      } else {
        lastKnownAvgCost = totalCost / quantity
      }
    } else if (tx.type === 'DIVIDEND') {
      totalDividends += getTransactionTotal({ type: 'DIVIDEND', quantity: qty, price, fees })
    }
  }

  return {
    quantity,
    purchasePrice: quantity > EPSILON ? totalCost / quantity : lastKnownAvgCost,
    totalCost,
    realizedGainLoss,
    totalDividends,
  }
}
