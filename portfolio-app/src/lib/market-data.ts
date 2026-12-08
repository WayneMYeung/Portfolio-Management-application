// src/lib/market-data.ts
// Fetches stock/ETF/crypto prices from Yahoo Finance (free, no API key needed)

import type { MarketPrice } from '@/types'

const YAHOO_BASE = 'https://query1.finance.yahoo.com/v8/finance/chart'
const YAHOO_SEARCH = 'https://query1.finance.yahoo.com/v1/finance/search'
const CACHE_TTL = 5 * 60 * 1000 // 5 minutes in-memory cache

// Simple in-memory price cache
const priceCache = new Map<string, { data: MarketPrice; ts: number }>()

export interface TickerSuggestion {
  symbol: string
  name: string
  exchange: string
  quoteType: string
}

/**
 * Normalizes Yahoo Finance quote prices & currencies.
 * LSE stocks/ETFs quoted in British pence ('GBp' / 'GBX') are divided by 100 into 'GBP'.
 */
export function normalizeYahooPrice(
  rawPrice: number,
  rawCurrency?: string | null
): { price: number; currency: string } {
  if (rawCurrency === 'GBp' || rawCurrency === 'GBX') {
    return { price: rawPrice / 100, currency: 'GBP' }
  }
  return {
    price: rawPrice,
    currency: (rawCurrency ?? 'USD').toUpperCase(),
  }
}

/**
 * Searches Yahoo Finance across global exchanges (LSE .L, HKEX .HK, TSX .TO, etc.).
 */
export async function searchYahooTickers(query: string): Promise<TickerSuggestion[]> {
  const q = query.trim()
  if (!q) return []

  try {
    const url = `${YAHOO_SEARCH}?q=${encodeURIComponent(q)}&quotesCount=6&newsCount=0`
    const res = await fetch(url, {
      headers: { 'User-Agent': 'Mozilla/5.0' },
      cache: 'no-store',
    })
    if (!res.ok) return []

    const json = await res.json()
    const quotes: any[] = json?.quotes ?? []
    const allowedTypes = new Set(['EQUITY', 'ETF', 'MUTUALFUND', 'CRYPTOCURRENCY', 'INDEX'])

    return quotes
      .filter(item => item?.symbol && (!item.quoteType || allowedTypes.has(item.quoteType)))
      .slice(0, 6)
      .map(item => ({
        symbol: String(item.symbol).toUpperCase(),
        name: String(item.longname || item.shortname || item.symbol),
        exchange: String(item.exchDisp || item.exchange || ''),
        quoteType: String(item.quoteType || ''),
      }))
  } catch (err) {
    console.error(`[market-data] Search failed for ${query}:`, err)
    return []
  }
}

/**
 * Fetches current price for a ticker from Yahoo Finance.
 * Returns null if ticker is invalid or API fails.
 */
export async function fetchMarketPrice(ticker: string): Promise<MarketPrice | null> {
  const upperTicker = ticker.trim().toUpperCase()
  if (!upperTicker) return null

  // Check cache first
  const cached = priceCache.get(upperTicker)
  if (cached && Date.now() - cached.ts < CACHE_TTL) {
    return { ...cached.data, source: 'cache' }
  }

  try {
    const url = `${YAHOO_BASE}/${encodeURIComponent(upperTicker)}?interval=1d&range=2d`
    const res = await fetch(url, {
      headers: { 'User-Agent': 'Mozilla/5.0' }, // Yahoo requires a UA
      next: { revalidate: 300 }, // Next.js cache for 5 min
    })

    if (!res.ok) return null

    const json = await res.json()
    const result = json?.chart?.result?.[0]
    if (!result) return null

    const meta = result.meta
    const rawPrice = meta.regularMarketPrice ?? meta.previousClose ?? meta.chartPreviousClose
    if (typeof rawPrice !== 'number' || !Number.isFinite(rawPrice)) return null

    const rawPrev =
      typeof meta.previousClose === 'number'
        ? meta.previousClose
        : typeof meta.chartPreviousClose === 'number'
        ? meta.chartPreviousClose
        : rawPrice

    const norm = normalizeYahooPrice(rawPrice, meta.currency)
    const normPrev = normalizeYahooPrice(rawPrev, meta.currency)
    const change = norm.price - normPrev.price
    const changePct = normPrev.price > 0 ? (change / normPrev.price) * 100 : 0

    const price: MarketPrice = {
      ticker: upperTicker,
      price: norm.price,
      currency: norm.currency,
      name: meta.longName || meta.shortName || undefined,
      change,
      changePct,
      source: 'yahoo',
    }

    priceCache.set(upperTicker, { data: price, ts: Date.now() })
    return price
  } catch (err) {
    console.error(`[market-data] Failed to fetch ${ticker}:`, err)
    return null
  }
}

/**
 * Fetches historical daily prices for volatility and charting.
 * Returns array of {date, price} for the last `days`.
 */
export async function fetchHistoricalPrices(
  ticker: string,
  days = 90
): Promise<{ date: string; price: number }[]> {
  try {
    const range =
      days <= 30
        ? '1mo'
        : days <= 90
        ? '3mo'
        : days <= 365
        ? '1y'
        : days <= 730
        ? '2y'
        : days <= 1825
        ? '5y'
        : days <= 3650
        ? '10y'
        : 'max'
    const url = `${YAHOO_BASE}/${encodeURIComponent(ticker.trim())}?interval=1d&range=${range}`
    const res = await fetch(url, { headers: { 'User-Agent': 'Mozilla/5.0' } })
    if (!res.ok) return []

    const json = await res.json()
    const result = json?.chart?.result?.[0]
    if (!result) return []

    const rawCurrency: string | undefined = result.meta?.currency
    const divisor = rawCurrency === 'GBp' || rawCurrency === 'GBX' ? 100 : 1

    const timestamps: number[] = result.timestamp ?? []
    const closes: number[] = result.indicators?.quote?.[0]?.close ?? []

    return timestamps
      .map((ts, i) => ({
        date: new Date(ts * 1000).toISOString().split('T')[0],
        price: typeof closes[i] === 'number' ? closes[i] / divisor : 0,
      }))
      .filter(p => p.price > 0)
  } catch {
    return []
  }
}

/**
 * Batch fetch prices for multiple tickers concurrently.
 */
export async function fetchMarketPrices(tickers: string[]): Promise<Map<string, MarketPrice>> {
  const results = await Promise.allSettled(tickers.map(t => fetchMarketPrice(t)))

  const map = new Map<string, MarketPrice>()
  tickers.forEach((ticker, i) => {
    const result = results[i]
    if (result.status === 'fulfilled' && result.value) {
      map.set(ticker.toUpperCase(), result.value)
    }
  })

  return map
}

/**
 * Backfills database with historical prices for a ticker.
 * Fetches at least 2 years (or back to purchaseDate if older) from Yahoo Finance.
 */
export async function backfillPriceHistory(
  ticker: string,
  holdingId: string,
  purchaseDate?: Date
) {
  const prisma = (await import('./prisma')).default
  const daysSincePurchase = purchaseDate
    ? Math.ceil((Date.now() - purchaseDate.getTime()) / (1000 * 60 * 60 * 24)) + 30
    : 730
  const history = await fetchHistoricalPrices(ticker, Math.max(730, daysSincePurchase))

  if (history.length === 0) return

  const [holdingRow, quote] = await Promise.all([
    prisma.holding.findUnique({
      where: { id: holdingId },
      select: { currency: true },
    }),
    fetchMarketPrice(ticker),
  ])
  // Yahoo quotes are denominated in meta.currency (normalized for GBp->GBP); fall back to holding row.
  const priceCurrency = quote?.currency ?? holdingRow?.currency ?? 'USD'

  try {
    await prisma.priceHistory.createMany({
      data: history.map(p => ({
        ticker: ticker.toUpperCase(),
        price: p.price,
        currency: priceCurrency,
        date: new Date(p.date),
        holdingId,
        source: 'yahoo',
      })),
    })
    console.log(`[market-data] Backfilled ${history.length} price points for ${ticker}`)
  } catch (err) {
    console.error(`[market-data] Failed to backfill ${ticker}:`, err)
  }
}
