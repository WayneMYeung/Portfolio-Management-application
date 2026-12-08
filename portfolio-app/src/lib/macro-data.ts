// src/lib/macro-data.ts
// Server-side Macro Radar data aggregator using free, zero-API-key FRED CSV + Yahoo Finance endpoints

import type {
  MacroSeriesMetric,
  MacroSnapshot,
  MacroTimePoint,
  RegionalPulseItem,
  SectorSentimentItem,
} from '@/types'
import { fetchHistoricalPrices } from './market-data'
import {
  classifySectorRating,
  computeMacroRegime,
  computeNormalizedRatioSeries,
  computeReturnPct,
  computeRsi,
  computeSma,
  parseFredCsv,
} from './macro-analytics'

const MACRO_CACHE_TTL_MS = 30 * 60 * 1000 // 30 minutes
const macroCache = new Map<'3M' | '1Y', { data: MacroSnapshot; ts: number }>()

const SECTOR_CONFIG: { ticker: string; name: string; group: 'cyclical' | 'defensive' }[] = [
  { ticker: 'XLK', name: 'Technology', group: 'cyclical' },
  { ticker: 'SMH', name: 'Semiconductors', group: 'cyclical' },
  { ticker: 'XLC', name: 'Comm Services', group: 'cyclical' },
  { ticker: 'XLY', name: 'Consumer Disc.', group: 'cyclical' },
  { ticker: 'XLF', name: 'Financials', group: 'cyclical' },
  { ticker: 'XLI', name: 'Industrials', group: 'cyclical' },
  { ticker: 'XLE', name: 'Energy', group: 'cyclical' },
  { ticker: 'XLB', name: 'Materials', group: 'cyclical' },
  { ticker: 'XLV', name: 'Healthcare', group: 'defensive' },
  { ticker: 'XLP', name: 'Consumer Staples', group: 'defensive' },
  { ticker: 'XLU', name: 'Utilities', group: 'defensive' },
  { ticker: 'XLRE', name: 'Real Estate', group: 'defensive' },
]

const REGIONAL_CONFIG: { ticker: string; name: string; region: string }[] = [
  { ticker: 'SPY', name: 'S&P 500 ETF', region: 'US Broad' },
  { ticker: 'QQQ', name: 'Nasdaq 100 ETF', region: 'US Tech' },
  { ticker: '^HSI', name: 'Hang Seng Index', region: 'Hong Kong' },
  { ticker: 'EWT', name: 'iShares MSCI Taiwan', region: 'Taiwan' },
  { ticker: 'MCHI', name: 'iShares MSCI China', region: 'China' },
]

const FRED_SERIES_IDS = ['DGS10', 'DGS2', 'T10Y2Y', 'BAMLH0A0HYM2', 'STLFSI4'] as const

async function fetchFredSeries(seriesId: string, days: number): Promise<MacroTimePoint[]> {
  const controller = new AbortController()
  const timeout = setTimeout(() => controller.abort(), 8000)
  try {
    const url = `https://fred.stlouisfed.org/graph/fredgraph.csv?id=${encodeURIComponent(seriesId)}`
    const res = await fetch(url, {
      headers: { 'User-Agent': 'Mozilla/5.0' },
      cache: 'no-store',
      signal: controller.signal,
    })
    if (!res.ok) return []
    const text = await res.text()
    return parseFredCsv(text, days)
  } catch (err) {
    console.error(`[macro-data] FRED fetch failed for ${seriesId}:`, err)
    return []
  } finally {
    clearTimeout(timeout)
  }
}

function sliceSeriesByDays(series: MacroTimePoint[], days: number): MacroTimePoint[] {
  if (series.length === 0) return []
  const latestMs = new Date(`${series[series.length - 1].date}T00:00:00Z`).getTime()
  const cutoffMs = latestMs - days * 24 * 60 * 60 * 1000
  return series.filter(pt => new Date(`${pt.date}T00:00:00Z`).getTime() >= cutoffMs)
}

function toMacroPoints(raw: { date: string; price: number }[]): MacroTimePoint[] {
  return raw.map(p => ({ date: p.date, value: p.price }))
}

function buildMetric(params: {
  id: string
  label: string
  unit: '%' | 'pts' | 'idx'
  series: MacroTimePoint[]
  displayDays: number
  classify: (val: number) => {
    status: MacroSeriesMetric['status']
    statusLabel: string
    summary: string
  }
  changeLookback?: number
}): MacroSeriesMetric {
  const sliced = sliceSeriesByDays(params.series, params.displayDays)
  const current = sliced.length > 0 ? sliced[sliced.length - 1].value : null
  const lookback = params.changeLookback ?? 1
  const prevIdx = sliced.length > lookback ? sliced.length - 1 - lookback : 0
  const prevChange =
    current != null && sliced.length >= 2 ? Number((current - sliced[prevIdx].value).toFixed(2)) : null

  if (current == null) {
    return {
      id: params.id,
      label: params.label,
      unit: params.unit,
      current: null,
      prevChange: null,
      status: 'normal',
      statusLabel: 'Unavailable',
      summary: 'Upstream data temporarily unavailable.',
      series: [],
    }
  }

  const info = params.classify(current)
  return {
    id: params.id,
    label: params.label,
    unit: params.unit,
    current,
    prevChange,
    status: info.status,
    statusLabel: info.statusLabel,
    summary: info.summary,
    series: sliced,
  }
}

export async function getMacroSnapshot(
  range: '3M' | '1Y' = '3M',
  forceRefresh = false
): Promise<MacroSnapshot> {
  const cached = macroCache.get(range)
  if (!forceRefresh && cached && Date.now() - cached.ts < MACRO_CACHE_TTL_MS) {
    return cached.data
  }

  const displayDays = range === '1Y' ? 365 : 90
  const warnings: string[] = []

  const yahooTickers = [
    '^VIX',
    '^MOVE',
    'DX-Y.NYB',
    ...REGIONAL_CONFIG.map(r => r.ticker),
    ...SECTOR_CONFIG.map(s => s.ticker),
  ]
  const uniqueYahooTickers = Array.from(new Set(yahooTickers))

  const [fredSettled, yahooSettled] = await Promise.all([
    Promise.allSettled(FRED_SERIES_IDS.map(id => fetchFredSeries(id, 380))),
    Promise.allSettled(uniqueYahooTickers.map(t => fetchHistoricalPrices(t, 365))),
  ])

  const fredMap = new Map<string, MacroTimePoint[]>()
  FRED_SERIES_IDS.forEach((id, i) => {
    const res = fredSettled[i]
    const pts = res.status === 'fulfilled' ? res.value : []
    if (pts.length === 0) warnings.push(`FRED ${id} unavailable`)
    fredMap.set(id, pts)
  })

  const yahooMap = new Map<string, MacroTimePoint[]>()
  uniqueYahooTickers.forEach((ticker, i) => {
    const res = yahooSettled[i]
    const pts = res.status === 'fulfilled' ? toMacroPoints(res.value) : []
    if (pts.length === 0) warnings.push(`Yahoo ${ticker} unavailable`)
    yahooMap.set(ticker, pts)
  })

  // 1. Stress Metrics
  const vix = buildMetric({
    id: 'vix',
    label: 'CBOE VIX (Stock Volatility)',
    unit: 'pts',
    series: yahooMap.get('^VIX') ?? [],
    displayDays,
    classify: v =>
      v < 15
        ? { status: 'calm', statusLabel: 'Calm', summary: 'Low implied volatility; avoid complacency or excess leverage.' }
        : v <= 20
        ? { status: 'normal', statusLabel: 'Normal', summary: 'Healthy market conditions with normal daily price swings.' }
        : v <= 30
        ? { status: 'caution', statusLabel: 'Elevated', summary: 'Markets are cautious; avoid chasing rallies and stick to quality.' }
        : { status: 'stress', statusLabel: 'High Fear', summary: 'Panic pricing — protect capital and rebalance slowly if credit holds.' },
  })

  const move = buildMetric({
    id: 'move',
    label: 'MOVE Index (US Bond Volatility)',
    unit: 'pts',
    series: yahooMap.get('^MOVE') ?? [],
    displayDays,
    classify: v =>
      v < 90
        ? { status: 'calm', statusLabel: 'Calm Bonds', summary: 'Treasury yields are steady; bonds act as a reliable ballast.' }
        : v <= 120
        ? { status: 'normal', statusLabel: 'Moderate', summary: 'Normal rate uncertainty around Fed policy expectations.' }
        : { status: 'stress', statusLabel: 'Bond Stress', summary: 'High rate volatility — short-term T-Bills/cash are steadier than long bonds.' },
  })

  const financialStress = buildMetric({
    id: 'stlfsi4',
    label: 'St. Louis Fed Financial Stress',
    unit: 'idx',
    series: fredMap.get('STLFSI4') ?? [],
    displayDays,
    classify: v =>
      v < 0
        ? { status: 'calm', statusLabel: 'Loose / Calm', summary: 'Below zero indicates below-average banking and funding stress.' }
        : v <= 1
        ? { status: 'normal', statusLabel: 'Normal', summary: 'Funding markets operating smoothly near historical averages.' }
        : { status: 'stress', statusLabel: 'Funding Stress', summary: 'Above +1.0 indicates tightening liquidity and financial stress.' },
  })

  // 2. US Bonds & Credit Safety
  const yield10Y = buildMetric({
    id: 'dgs10',
    label: 'US 10-Year Treasury Yield',
    unit: '%',
    series: fredMap.get('DGS10') ?? [],
    displayDays,
    classify: v =>
      v < 3.5
        ? { status: 'calm', statusLabel: 'Accommodative', summary: 'Lower discount rate supportive of growth and equity multiples.' }
        : v <= 4.5
        ? { status: 'normal', statusLabel: 'Balanced', summary: 'Treasuries offer competitive income without extreme rate pressure.' }
        : { status: 'caution', statusLabel: 'Restrictive', summary: 'High risk-free hurdle rate puts valuation pressure on long-duration tech.' },
  })

  const yield2Y = buildMetric({
    id: 'dgs2',
    label: 'US 2-Year Treasury Yield',
    unit: '%',
    series: fredMap.get('DGS2') ?? [],
    displayDays,
    classify: v =>
      v <= 4.0
        ? { status: 'normal', statusLabel: 'Moderate', summary: 'Reflects near-term Fed policy expectations.' }
        : { status: 'caution', statusLabel: 'Tight Policy', summary: 'Short-term cash & T-Bills pay attractive risk-free yields.' },
  })

  const yieldCurve = buildMetric({
    id: 't10y2y',
    label: '10Y–2Y Yield Curve Spread',
    unit: '%',
    series: fredMap.get('T10Y2Y') ?? [],
    displayDays,
    classify: v =>
      v < 0
        ? { status: 'caution', statusLabel: 'Inverted', summary: 'Short rates exceed long rates — favors short-term cash/T-bills.' }
        : v <= 0.5
        ? { status: 'normal', statusLabel: 'Flat / Normal', summary: 'Curve is normalizing; watch growth data as policy shifts.' }
        : { status: 'calm', statusLabel: 'Positive Slope', summary: 'Healthy upward curve rewarding longer-term lending.' },
  })

  const highYieldSpread = buildMetric({
    id: 'hy_oas',
    label: 'US High-Yield Credit Spread',
    unit: '%',
    series: fredMap.get('BAMLH0A0HYM2') ?? [],
    displayDays,
    classify: v =>
      v <= 3.5
        ? { status: 'calm', statusLabel: 'Healthy Credit', summary: 'Tight spreads show low corporate default stress.' }
        : v <= 5.0
        ? { status: 'caution', statusLabel: 'Widening', summary: 'Credit risk premium rising — favor quality over high-debt names.' }
        : { status: 'stress', statusLabel: 'Credit Stress', summary: 'Spread above 5% warns of recession/default pressure.' },
  })

  // 3. Sector Sentiment (12 ETFs vs SPY)
  const spySeries = yahooMap.get('SPY') ?? []
  const spyPrices = spySeries.map(p => p.value)
  const spyReturn1M = computeReturnPct(spyPrices, 21)
  const spySma200 = computeSma(spyPrices, 200)
  const spyLatest = spyPrices.length > 0 ? spyPrices[spyPrices.length - 1] : null
  const spyPctVsSma200 =
    spyLatest != null && spySma200 != null && spySma200 > 0
      ? ((spyLatest - spySma200) / spySma200) * 100
      : null

  const sectors: SectorSentimentItem[] = []
  for (const cfg of SECTOR_CONFIG) {
    const pts = yahooMap.get(cfg.ticker) ?? []
    const prices = pts.map(p => p.value)
    if (prices.length < 2) continue

    const price = prices[prices.length - 1]
    const return1M = computeReturnPct(prices, 21)
    const return3M = computeReturnPct(prices, 63)
    const relStrength1M = return1M - spyReturn1M
    const rsi14 = computeRsi(prices, 14)
    const sma50 = computeSma(prices, 50)
    const pctVsSma50 = sma50 && sma50 > 0 ? ((price - sma50) / sma50) * 100 : 0
    const rating = classifySectorRating(rsi14, pctVsSma50, relStrength1M)

    sectors.push({
      ticker: cfg.ticker,
      name: cfg.name,
      group: cfg.group,
      price,
      return1M,
      return3M,
      relStrength1M,
      rsi14,
      pctVsSma50,
      rating,
    })
  }
  sectors.sort((a, b) => b.return1M - a.return1M)

  const xlySeries = yahooMap.get('XLY') ?? []
  const xlpSeries = yahooMap.get('XLP') ?? []
  const fullRatio = computeNormalizedRatioSeries(xlySeries, xlpSeries)
  const offensiveDefensiveRatio = sliceSeriesByDays(fullRatio, displayDays)
  const fullRatioPrices = fullRatio.map(p => p.value)
  const offDefReturn3M = fullRatioPrices.length >= 2 ? computeReturnPct(fullRatioPrices, 63) : null

  // 4. Regional Pulse & DXY
  const regional: RegionalPulseItem[] = []
  for (const cfg of REGIONAL_CONFIG) {
    const pts = yahooMap.get(cfg.ticker) ?? []
    const prices = pts.map(p => p.value)
    if (prices.length < 2) continue
    const price = prices[prices.length - 1]
    const sma50 = computeSma(prices, 50)
    regional.push({
      ticker: cfg.ticker,
      name: cfg.name,
      region: cfg.region,
      price,
      return1M: computeReturnPct(prices, 21),
      return3M: computeReturnPct(prices, 63),
      pctVsSma50: sma50 && sma50 > 0 ? ((price - sma50) / sma50) * 100 : 0,
    })
  }

  const dxySeries = yahooMap.get('DX-Y.NYB') ?? []
  const dxyPrices = dxySeries.map(p => p.value)
  const dxyReturn3M = dxyPrices.length >= 2 ? computeReturnPct(dxyPrices, 63) : null
  const dxy = buildMetric({
    id: 'dxy',
    label: 'US Dollar Index (DXY)',
    unit: 'pts',
    series: dxySeries,
    displayDays,
    changeLookback: 21, // 1-month delta for liquidity check
    classify: v =>
      v >= 106
        ? { status: 'caution', statusLabel: 'Strong USD', summary: 'Strong dollar tightens global liquidity and pressures Asia/HK equities & gold.' }
        : v <= 99
        ? { status: 'calm', statusLabel: 'Soft USD', summary: 'Softer dollar provides a tailwind for international/HK stocks & gold.' }
        : { status: 'normal', statusLabel: 'Balanced USD', summary: 'Dollar trading in a neutral range with muted FX drag.' },
  })

  const regime = computeMacroRegime({
    vix: vix.current,
    move: move.current,
    hySpread: highYieldSpread.current,
    yieldCurve: yieldCurve.current,
    spyPctVsSma200,
    offDefReturn3M,
    dxyReturn3M,
  })

  const snapshot: MacroSnapshot = {
    range,
    fetchedAt: new Date().toISOString(),
    regime,
    stress: { vix, move, financialStress },
    bonds: { yield10Y, yield2Y, yieldCurve, highYieldSpread },
    sectors,
    offensiveDefensiveRatio,
    regional,
    dxy,
    warnings,
  }

  macroCache.set(range, { data: snapshot, ts: Date.now() })
  return snapshot
}
