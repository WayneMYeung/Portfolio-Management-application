// Scheduled / bot refresh for all holdings (no interactive session).
// Invoke from cron or a NAS task scheduler:
//   curl -X POST -H "Authorization: Bearer $CRON_SECRET" https://your-host/api/market-data/scheduled

import { NextRequest, NextResponse } from 'next/server'
import prisma from '@/lib/prisma'
import { refreshHoldingsPrices } from '@/lib/refresh-market-prices'

function cronAuthorized(req: NextRequest): boolean {
  const secret = process.env.CRON_SECRET?.trim()
  if (!secret) return false

  const auth = req.headers.get('authorization')
  const bearer = auth?.startsWith('Bearer ') ? auth.slice(7).trim() : null
  const headerSecret = req.headers.get('x-cron-secret')

  const token = bearer || headerSecret
  return !!token && token === secret
}

export async function POST(req: NextRequest) {
  if (!process.env.CRON_SECRET?.trim()) {
    return NextResponse.json(
      { error: 'CRON_SECRET is not configured' },
      { status: 503 }
    )
  }

  if (!cronAuthorized(req)) {
    return NextResponse.json({ error: 'Forbidden' }, { status: 403 })
  }

  const body = await req.json().catch(() => ({} as { portfolioId?: string }))
  const portfolioId = typeof body.portfolioId === 'string' ? body.portfolioId : undefined

  const holdings = await prisma.holding.findMany({
    where: {
      isActive: true,
      ticker: { not: null },
      manualPrice: null,
      ...(portfolioId ? { portfolioId } : {}),
    },
    select: { id: true, ticker: true },
  })

  const { updated, prices } = await refreshHoldingsPrices(holdings)

  return NextResponse.json({
    data: {
      holdingsConsidered: holdings.length,
      updated,
      prices,
      at: new Date().toISOString(),
    },
  })
}
