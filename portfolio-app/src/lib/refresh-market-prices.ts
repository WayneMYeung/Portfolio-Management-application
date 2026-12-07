// Shared logic for persisting fetched Yahoo quotes to holdings + price history.
// Used by user-authenticated POST /api/market-data and scheduled CRON refreshes.

import prisma from '@/lib/prisma'
import { fetchMarketPrices } from '@/lib/market-data'

export async function refreshHoldingsPrices(
  holdings: { id: string; ticker: string | null }[]
): Promise<{
  updated: number
  prices: Record<string, { price: number; currency: string; changePct?: number }>
}> {
  const tickers = [...new Set(holdings.map(h => h.ticker!).filter(Boolean))]
  if (tickers.length === 0) {
    return { updated: 0, prices: {} }
  }

  const priceMap = await fetchMarketPrices(tickers)

  const updates = await Promise.allSettled(
    holdings.map(async h => {
      const t = h.ticker!
      const price = priceMap.get(t.toUpperCase())
      if (!price) return null

      await prisma.priceHistory
        .upsert({
          where: {
            holdingId_date: {
              holdingId: h.id,
              date: new Date(new Date().toDateString()),
            },
          },
          create: {
            holdingId: h.id,
            ticker: t,
            price: price.price,
            currency: price.currency,
            date: new Date(),
            source: 'yahoo',
          },
          update: { price: price.price },
        })
        .catch(() => {})

      return prisma.holding.update({
        where: { id: h.id },
        data: { currentPrice: price.price },
      })
    })
  )

  const updated = updates.filter(r => r.status === 'fulfilled' && r.value).length
  const prices = Object.fromEntries(
    Array.from(priceMap.entries()).map(([ticker, p]) => [
      ticker,
      { price: p.price, currency: p.currency, changePct: p.changePct },
    ])
  )

  return { updated, prices }
}
