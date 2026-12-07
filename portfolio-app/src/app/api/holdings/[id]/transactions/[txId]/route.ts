// src/app/api/holdings/[id]/transactions/[txId]/route.ts
import { NextRequest, NextResponse } from 'next/server'
import { getServerSession } from 'next-auth'
import { authOptions } from '@/lib/auth'
import prisma from '@/lib/prisma'
import { OversellError } from '@/lib/transactions'
import { TransactionInputSchema, syncHoldingFromTransactions } from '@/lib/holding-transactions'

async function getOwnedTransaction(holdingId: string, txId: string, userId: string) {
  return prisma.transaction.findFirst({
    where: {
      id: txId,
      holdingId,
      holding: { portfolio: { userId } },
    },
    include: { holding: true },
  })
}

export async function PATCH(
  req: NextRequest,
  { params }: { params: { id: string; txId: string } }
) {
  const session = await getServerSession(authOptions)
  if (!session?.user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const userId = (session.user as any).id
  const existing = await getOwnedTransaction(params.id, params.txId, userId)
  if (!existing) return NextResponse.json({ error: 'Transaction not found' }, { status: 404 })

  const body = await req.json()
  const parsed = TransactionInputSchema.safeParse(body)
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.flatten() }, { status: 400 })
  }

  try {
    const result = await prisma.$transaction(async (tx) => {
      const updated = await tx.transaction.update({
        where: { id: params.txId },
        data: {
          ...parsed.data,
          date: new Date(parsed.data.date),
        },
      })

      const summary = await syncHoldingFromTransactions(
        tx,
        params.id,
        existing.holding.purchasePrice
      )
      return { updated, summary }
    })

    return NextResponse.json({ data: result.updated, summary: result.summary })
  } catch (err) {
    if (err instanceof OversellError) {
      return NextResponse.json({ error: err.message }, { status: 400 })
    }
    throw err
  }
}

export async function DELETE(
  req: NextRequest,
  { params }: { params: { id: string; txId: string } }
) {
  const session = await getServerSession(authOptions)
  if (!session?.user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const userId = (session.user as any).id
  const existing = await getOwnedTransaction(params.id, params.txId, userId)
  if (!existing) return NextResponse.json({ error: 'Transaction not found' }, { status: 404 })

  try {
    const summary = await prisma.$transaction(async (tx) => {
      await tx.transaction.delete({ where: { id: params.txId } })
      return syncHoldingFromTransactions(tx, params.id, existing.holding.purchasePrice)
    })

    return NextResponse.json({ message: 'Deleted', summary })
  } catch (err) {
    if (err instanceof OversellError) {
      return NextResponse.json({ error: err.message }, { status: 400 })
    }
    throw err
  }
}
