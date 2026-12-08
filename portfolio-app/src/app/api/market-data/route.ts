// src/app/api/market-data/route.ts
// Fetches current prices, searches multi-exchange tickers, and refreshes holdings in DB

import { NextRequest, NextResponse } from 'next/server'
import { getServerSession } from 'next-auth'
import { authOptions } from '@/lib/auth'
import prisma from '@/lib/prisma'
import { refreshHoldingsPrices } from '@/lib/refresh-market-prices'
import { fetchMarketPrice, searchYahooTickers } from '@/lib/market-data'

export async function POST(req: NextRequest) {
  const session = await getServerSession(authOptions)
  if (!session?.user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const userId = (session.user as any).id
  const { portfolioId } = await req.json()

  const holdings = await prisma.holding.findMany({
    where: {
      isActive: true,
      portfolio: { userId },
      ...(portfolioId ? { portfolioId } : {}),
      ticker: { not: null },
      manualPrice: null, // Skip manual overrides
    },
    select: { id: true, ticker: true },
  })

  const { updated, prices } = await refreshHoldingsPrices(holdings)
  return NextResponse.json({ data: { updated, prices } })
}

// GET - fetch price for a single ticker (with multi-exchange search fallback) or ?search=...
export async function GET(req: NextRequest) {
  const session = await getServerSession(authOptions)
  if (!session?.user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const { searchParams } = new URL(req.url)
  const search = searchParams.get('search')
  if (search) {
    const suggestions = await searchYahooTickers(search)
    return NextResponse.json({ data: suggestions })
  }

  const ticker = searchParams.get('ticker')
  if (!ticker) return NextResponse.json({ error: 'ticker required' }, { status: 400 })

  const price = await fetchMarketPrice(ticker)
  if (price) {
    return NextResponse.json({ data: price, suggestions: [] })
  }

  // Fallback: search Yahoo across global exchanges (e.g., CSPX -> CSPX.L on LSE)
  const suggestions = await searchYahooTickers(ticker)
  return NextResponse.json({ data: null, suggestions })
}
