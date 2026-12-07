// src/lib/holding-transactions.ts
// Shared validation schema and Prisma recalculation helper for holding transactions

import { z } from 'zod'
import type { Prisma } from '@prisma/client'
import { computeHoldingPositionFromTransactions } from './transactions'

export const TransactionInputSchema = z
  .object({
    type: z.enum(['BUY', 'SELL', 'DIVIDEND']),
    quantity: z.number().nonnegative().default(0),
    price: z.number().nonnegative(),
    fees: z.number().nonnegative().default(0),
    date: z.string().datetime().or(z.string().regex(/^\d{4}-\d{2}-\d{2}$/)),
    notes: z.string().max(1000).nullable().optional(),
  })
  .refine(data => data.type === 'DIVIDEND' || data.quantity > 0, {
    message: 'Quantity must be positive for BUY and SELL transactions',
    path: ['quantity'],
  })

export async function syncHoldingFromTransactions(
  tx: Prisma.TransactionClient,
  holdingId: string,
  fallbackPurchasePrice: number
) {
  const allTransactions = await tx.transaction.findMany({
    where: { holdingId },
    orderBy: [{ date: 'asc' }, { createdAt: 'asc' }],
  })

  const position = computeHoldingPositionFromTransactions(
    allTransactions,
    fallbackPurchasePrice
  )

  await tx.holding.update({
    where: { id: holdingId },
    data: {
      quantity: position.quantity,
      purchasePrice: position.purchasePrice,
    },
  })

  return position
}
