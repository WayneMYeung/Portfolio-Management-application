// src/lib/news-sentiment.ts
// Server-only Yahoo Finance headline fetcher + optional hybrid AI risk-delta refiner.
// Zero paid API keys required: defaults to free Yahoo News + deterministic lexicon scoring,
// automatically upgrading to LLM analysis if AI_PROVIDER=openai or anthropic is configured.

import { DYNAMIC_RISK_CONFIG } from './dynamic-risk'

const YAHOO_SEARCH = 'https://query1.finance.yahoo.com/v1/finance/search'
const NEWS_CACHE_TTL_MS = 30 * 60 * 1000 // 30 minutes
const MAX_TICKER_NEWS_QUERIES = 12

export interface RawNewsItem {
  title: string
  publisher?: string
  link?: string
  publishedAt?: string
}

export interface PortfolioNewsContext {
  globalHeadlines: RawNewsItem[]
  byTicker: Record<string, RawNewsItem[]>
}

export interface AiNewsRefinement {
  globalDelta?: number
  byTicker: Record<string, { delta: number; reason: string }>
}

const newsCache = new Map<string, { items: RawNewsItem[]; ts: number }>()

/**
 * Fetches recent news headlines for a query or ticker from Yahoo Finance's free search endpoint.
 * Gracefully returns [] on timeouts or network restrictions.
 */
export async function fetchYahooNews(
  query: string,
  count = 5,
  forceRefresh = false
): Promise<RawNewsItem[]> {
  const normalized = query.trim()
  if (!normalized) return []

  const cacheKey = `${normalized}:${count}`
  if (!forceRefresh) {
    const cached = newsCache.get(cacheKey)
    if (cached && Date.now() - cached.ts < NEWS_CACHE_TTL_MS) {
      return cached.items
    }
  }

  const controller = new AbortController()
  const timeout = setTimeout(() => controller.abort(), 5000)

  try {
    const url = `${YAHOO_SEARCH}?q=${encodeURIComponent(normalized)}&quotesCount=0&newsCount=${count}`
    const res = await fetch(url, {
      headers: { 'User-Agent': 'Mozilla/5.0' },
      cache: 'no-store',
      signal: controller.signal,
    })
    if (!res.ok) return []

    const json = await res.json()
    const rawList: any[] = Array.isArray(json?.news) ? json.news : []
    const items: RawNewsItem[] = rawList
      .filter(n => typeof n?.title === 'string' && n.title.trim().length > 0)
      .slice(0, count)
      .map(n => {
        const pubTime =
          typeof n.providerPublishTime === 'number' && Number.isFinite(n.providerPublishTime)
            ? new Date(n.providerPublishTime * 1000).toISOString()
            : undefined
        return {
          title: String(n.title).trim(),
          publisher: typeof n.publisher === 'string' ? n.publisher : undefined,
          link: typeof n.link === 'string' ? n.link : undefined,
          publishedAt: pubTime,
        }
      })

    newsCache.set(cacheKey, { items, ts: Date.now() })
    return items
  } catch (err) {
    console.error(`[news-sentiment] Yahoo news fetch failed for "${normalized}":`, err)
    return []
  } finally {
    clearTimeout(timeout)
  }
}

/**
 * Fetches global geopolitical/macro headlines alongside per-ticker headlines for active holdings.
 * Batches requests cleanly to avoid overwhelming Yahoo Finance endpoints.
 */
export async function fetchPortfolioNewsContext(
  holdings: { ticker?: string | null; domicile?: string | null }[],
  forceRefresh = false
): Promise<PortfolioNewsContext> {
  const hasAsiaExposure = holdings.some(h =>
    ['China', 'Hong Kong', 'Taiwan'].includes(h.domicile ?? '')
  )

  const globalQueries = [
    'geopolitical risk tariff war market',
    'Federal Reserve interest rates inflation market',
    ...(hasAsiaExposure ? ['China Taiwan Hong Kong market'] : []),
  ]

  const uniqueTickers = Array.from(
    new Set(
      holdings
        .map(h => h.ticker?.trim().toUpperCase())
        .filter((t): t is string => Boolean(t && t.length > 0))
    )
  ).slice(0, MAX_TICKER_NEWS_QUERIES)

  const globalResults = await Promise.all(
    globalQueries.map(q => fetchYahooNews(q, 5, forceRefresh))
  )

  // Deduplicate global headlines by normalized title
  const seenTitles = new Set<string>()
  const globalHeadlines: RawNewsItem[] = []
  for (const batch of globalResults) {
    for (const item of batch) {
      const key = item.title.toLowerCase()
      if (!seenTitles.has(key)) {
        seenTitles.add(key)
        globalHeadlines.push(item)
      }
    }
  }

  const byTicker: Record<string, RawNewsItem[]> = {}
  const chunkSize = 4
  for (let i = 0; i < uniqueTickers.length; i += chunkSize) {
    const slice = uniqueTickers.slice(i, i + chunkSize)
    const results = await Promise.all(
      slice.map(t => fetchYahooNews(t, 4, forceRefresh))
    )
    slice.forEach((ticker, idx) => {
      byTicker[ticker] = results[idx]
    })
  }

  return { globalHeadlines: globalHeadlines.slice(0, 12), byTicker }
}

/**
 * Hybrid AI refiner: only runs if AI_PROVIDER is 'openai' or 'anthropic' with a valid API key.
 * Returns null immediately in default 'mock' mode or on any error so lexicon scoring handles it cleanly.
 */
export async function refineNewsWithAiIfConfigured(
  context: PortfolioNewsContext
): Promise<AiNewsRefinement | null> {
  const provider = (process.env.AI_PROVIDER ?? 'mock').toLowerCase()
  const hasOpenAi = provider === 'openai' && Boolean(process.env.OPENAI_API_KEY)
  const hasAnthropic = provider === 'anthropic' && Boolean(process.env.ANTHROPIC_API_KEY)
  if (!hasOpenAi && !hasAnthropic) return null

  const tickerEntries = Object.entries(context.byTicker).filter(
    ([, list]) => list.length > 0
  )
  if (context.globalHeadlines.length === 0 && tickerEntries.length === 0) return null

  const prompt = `You are a quantitative risk analyst. Score short-term market/geopolitical risk impact from these live headlines.
Return ONLY valid JSON matching:
{
  "globalDelta": number (-0.2 to +0.55; positive = higher risk from war, tariffs, credit stress, inflation shock; negative = calming),
  "byTicker": {
    "TICKER": { "delta": number (-0.2 to +0.6), "reason": "max 10 words" }
  }
}

Global headlines:
${context.globalHeadlines.slice(0, 6).map(h => `- ${h.title}`).join('\n')}

Ticker headlines:
${tickerEntries
  .slice(0, 10)
  .map(([t, list]) => `${t}: ${list.slice(0, 3).map(h => h.title).join(' | ')}`)
  .join('\n')}`

  const controller = new AbortController()
  const timeout = setTimeout(() => controller.abort(), 10000)

  try {
    let rawText = ''
    if (hasOpenAi) {
      const res = await fetch('https://api.openai.com/v1/chat/completions', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${process.env.OPENAI_API_KEY}`,
        },
        body: JSON.stringify({
          model: 'gpt-4o-mini',
          messages: [{ role: 'user', content: prompt }],
          response_format: { type: 'json_object' },
          max_tokens: 450,
          temperature: 0.2,
        }),
        signal: controller.signal,
      })
      if (!res.ok) return null
      const json = await res.json()
      rawText = json?.choices?.[0]?.message?.content ?? ''
    } else if (hasAnthropic) {
      const res = await fetch('https://api.anthropic.com/v1/messages', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-api-key': process.env.ANTHROPIC_API_KEY ?? '',
          'anthropic-version': '2023-06-01',
        },
        body: JSON.stringify({
          model: 'claude-haiku-4-5-20251001',
          max_tokens: 450,
          messages: [{ role: 'user', content: prompt }],
        }),
        signal: controller.signal,
      })
      if (!res.ok) return null
      const json = await res.json()
      rawText = json?.content?.[0]?.text ?? ''
    }

    const jsonMatch = rawText.match(/\{[\s\S]*\}/)
    if (!jsonMatch) return null
    const parsed = JSON.parse(jsonMatch[0])
    const [minCap, maxCap] = DYNAMIC_RISK_CONFIG.vectorCaps.newsGeo

    const byTicker: Record<string, { delta: number; reason: string }> = {}
    if (parsed?.byTicker && typeof parsed.byTicker === 'object') {
      for (const [ticker, val] of Object.entries(parsed.byTicker as Record<string, any>)) {
        if (typeof val?.delta === 'number' && Number.isFinite(val.delta)) {
          byTicker[ticker.toUpperCase()] = {
            delta: Math.min(maxCap, Math.max(minCap, val.delta)),
            reason: typeof val.reason === 'string' ? val.reason : 'AI headline assessment',
          }
        }
      }
    }

    const globalDelta =
      typeof parsed?.globalDelta === 'number' && Number.isFinite(parsed.globalDelta)
        ? Math.min(maxCap, Math.max(minCap, parsed.globalDelta))
        : undefined

    return { globalDelta, byTicker }
  } catch (err) {
    console.error('[news-sentiment] AI news refinement skipped:', err)
    return null
  } finally {
    clearTimeout(timeout)
  }
}
