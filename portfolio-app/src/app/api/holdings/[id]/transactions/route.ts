// src/app/api/holdings/[id]/transactions/route.ts
import { NextRequest, NextResponse } from 'next/server'
import { getServerSession } from 'next-auth'
import { authOptions } from '@/lib/auth'
import prisma from '@/lib/prisma'
import { OversellError, computeHoldingPositionFromTransactions } from '@/lib/transactions'
import { TransactionInputSchema, syncHoldingFromTransactions } from '@/lib/holding-transactions'

export async function GET(
  req: NextRequest,
  { params }: { params: { id: string } }
) {
  const session = await getServerSession(authOptions)
  if (!session?.user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const userId = (session.user as any).id
  const holding = await prisma.holding.findFirst({
    where: { id: params.id, portfolio: { userId } },
    include: { transactions: { orderBy: [{ date: 'desc' }, { createdAt: 'desc' }] } },
  })

  if (!holding) return NextResponse.json({ error: 'Not found' }, { status: 404 })

  let summary = null
  try {
    summary = computeHoldingPositionFromTransactions(holding.transactions, holding.purchasePrice)
  } catch {
    summary = null
  }

  return NextResponse.json({ data: holding.transactions, summary })
}

export async function POST(
  req: NextRequest,
  { params }: { params: { id: string } }
) {
  const session = await getServerSession(authOptions)
  if (!session?.user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const userId = (session.user as any).id
  const body = await req.json()
  const parsed = TransactionInputSchema.safeParse(body)

  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.flatten() }, { status: 400 })
  }

  const holding = await prisma.holding.findFirst({
    where: { id: params.id, portfolio: { userId } },
  })

  if (!holding) return NextResponse.json({ error: 'Holding not found' }, { status: 404 })

  try {
    const result = await prisma.$transaction(async (tx) => {
      const created = await tx.transaction.create({
        data: {
          ...parsed.data,
          holdingId: params.id,
          date: new Date(parsed.data.date),
        },
      })

      const summary = await syncHoldingFromTransactions(tx, params.id, holding.purchasePrice)
      return { created, summary }
    })

    return NextResponse.json({ data: result.created, summary: result.summary }, { status: 201 })
  } catch (err) {
    if (err instanceof OversellError) {
      return NextResponse.json({ error: err.message }, { status: 400 })
    }
    throw err
  }
}
