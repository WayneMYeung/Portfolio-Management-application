// src/lib/dynamic-risk.ts
// ============================================================================
// Pure, client-safe Dynamic Risk Assessment Engine
// ============================================================================
// Computes a live risk rating (1.0 - 5.0) per holding by combining:
//   Vector 1 (market):        90-day annualized volatility & peak-to-trough drawdown
//   Vector 2 (macroDomicile): Live VIX, MOVE, credit spreads, stress index & domicile pulse
//   Vector 3 (newsGeo):       Yahoo Finance ticker + geopolitical headlines (lexicon / AI)
//
// EXTENSIBILITY GUIDE — Adding New Vectors or Fine-Tuning:
//   1. Tune weights, caps, and thresholds inside `DYNAMIC_RISK_CONFIG` below.
//   2. To add a new risk vector (e.g., FX volatility, earnings-date proximity,
//      SPY beta, sector RSI momentum, or bid-ask liquidity):
//      - Write a pure builder returning `RiskVectorContribution`
//      - Either add it inside `computeHoldingDynamicRisk` or pass it via `extraVectors`
//      - No UI changes are needed: tooltips & totals automatically read `vectors[]`!
//   3. Keep this file 100% client-safe (no `prisma`, no `process.env` server secrets).
// ============================================================================

import type { MacroSnapshot } from '@/types'

export type GeopoliticalLevel = 'Calm' | 'Watch' | 'Elevated' | 'High'

export interface NewsHeadline {
  title: string
  publisher?: string
  link?: string
  publishedAt?: string
  sentiment: 'risk' | 'calm' | 'neutral'
  score: number
  matchedTerms: string[]
}

export interface RiskVectorContribution {
  /** Machine key for the vector (e.g. 'market', 'macroDomicile', 'newsGeo', or custom). */
  id: 'market' | 'macroDomicile' | 'newsGeo' | string
  /** Short human-readable label displayed in hover tooltips. */
  label: string
  /** Pre-sensitivity delta in risk-rating units before asset-type damping. */
  rawDelta: number
  /** Effective delta after applying asset-type sensitivity damping. */
  weightedDelta: number
  /** Concise explanation string (e.g. "28.4% 90D vol · -12.1% drawdown"). */
  detail: string
}

export interface HoldingDynamicRisk {
  holdingId: string
  ticker: string | null
  assetType: string
  domicile: string
  baseRisk: number
  dynamicRisk: number
  delta: number
  sensitivity: number
  marketDelta: number
  macroDomicileDelta: number
  newsGeoDelta: number
  annualizedVolPct: number | null
  drawdown90dPct: number | null
  vectors: RiskVectorContribution[]
  reasons: string[]
  headlines: NewsHeadline[]
}

export interface DynamicRiskAssessment {
  generatedAt: string
  cached: boolean
  scoringEngine: 'hybrid-ai' | 'quantitative-lexicon'
  macroRegime: {
    label: string
    score: number
    vix: number | null
    creditSpread: number | null
    financialStress: number | null
    move: number | null
    geopoliticalLevel: GeopoliticalLevel
  }
  topGeopoliticalHeadlines: NewsHeadline[]
  byHoldingId: Record<string, HoldingDynamicRisk>
}

// ─── Central Tuning Configuration ───────────────────────────────────────────
// Adjust any multiplier, threshold, cap, or keyword weight here without touching
// core calculation flow or UI rendering code.
export const DYNAMIC_RISK_CONFIG = {
  /**
   * Asset-class sensitivity damping [0..1.25].
   * Prevents Cash/Time Deposits from swinging wildly during equity panics,
   * while letting Stocks/Crypto/Derivatives respond fully to stress signals.
   */
  sensitivityByAssetType: {
    CASH: 0.08,
    TIME_DEPOSIT: 0.15,
    WEALTH_INSURANCE: 0.25,
    FIXED_INCOME: 0.45,
    ETF: 0.85,
    STRUCTURED: 0.95,
    STOCK: 1.0,
    CRYPTO: 1.15,
    DERIVATIVE: 1.15,
  } as Record<string, number>,

  /**
   * Expected "normal" 90D annualized volatility (%) for each market asset type.
   * Holdings calmer than this shift slightly LEFT (negative marketDelta);
   * holdings more volatile shift RIGHT (positive marketDelta).
   */
  baselineVolByAssetType: {
    FIXED_INCOME: 8,
    ETF: 16,
    STOCK: 26,
    STRUCTURED: 22,
    CRYPTO: 55,
    DERIVATIVE: 45,
  } as Record<string, number>,

  /** Min/max raw delta bounds per vector so no single noisy signal overwhelms the rating. */
  vectorCaps: {
    market: [-0.45, 0.75] as const,
    macroDomicile: [-0.2, 0.55] as const,
    newsGeo: [-0.2, 0.6] as const,
    totalRaw: [-0.7, 1.5] as const,
  },

  /**
   * Controls how strongly Live Dynamic Risk adjusts `Capital Safety` (1-10) on the 5-Factor Radar.
   * Example: +0.5 dynamic risk delta * 2.0 = -1.0 point on Capital Safety.
   */
  radarSafetySlope: 2.0,

  /** Recency decay weights for news headlines so breaking catalysts matter more than stale articles. */
  newsRecencyWeights: {
    within48Hours: 1.0,
    within7Days: 0.65,
    within14Days: 0.35,
    older: 0.15,
  },

  /**
   * Blend weights between ticker-specific headlines and global/geopolitical headlines.
   * For cash/non-ticker assets or tickers with zero recent news, global weight rises gracefully.
   */
  newsBlend: {
    tickerWeight: 0.7,
    globalWeight: 0.3,
  },
} as const

// Curated financial & geopolitical risk lexicon (tune weights or expand phrases freely)
const RISK_KEYWORD_WEIGHTS: Record<string, number> = {
  war: 1.5,
  sanction: 1.4,
  sanctions: 1.4,
  tariff: 1.3,
  tariffs: 1.3,
  conflict: 1.2,
  geopolitical: 1.2,
  invasion: 1.5,
  recession: 1.3,
  default: 1.5,
  bankruptcy: 1.5,
  crisis: 1.3,
  crash: 1.4,
  plunge: 1.2,
  downgrade: 1.2,
  lawsuit: 1.0,
  antitrust: 1.1,
  investigation: 1.0,
  probe: 1.0,
  'export control': 1.3,
  'export curb': 1.3,
  ban: 1.1,
  warning: 1.1,
  layoff: 0.9,
  layoffs: 0.9,
  slump: 1.0,
  miss: 0.9,
  'rate hike': 1.1,
  stagflation: 1.3,
  selloff: 1.1,
  contagion: 1.4,
  escalat: 1.2,
  volatility: 0.9,
  inflation: 0.7,
}

const CALM_KEYWORD_WEIGHTS: Record<string, number> = {
  ceasefire: 1.2,
  truce: 1.2,
  'trade deal': 1.1,
  upgrade: 1.0,
  upgraded: 1.0,
  beat: 0.9,
  beats: 0.9,
  'guidance raised': 1.1,
  'raises guidance': 1.1,
  'record profit': 1.0,
  'rate cut': 1.0,
  stimulus: 0.9,
  rebound: 0.8,
  approval: 0.9,
  rally: 0.8,
  surge: 0.7,
  peace: 1.0,
}

function clamp(val: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, val))
}

function round2(val: number): number {
  return Number(val.toFixed(2))
}

// ─── Vector 1: Holding Market Volatility & Drawdown ─────────────────────────
/**
 * Computes 90-day annualized volatility (%) using log daily returns and peak-to-current
 * drawdown (%) from historical prices. Returns null metrics when fewer than 10 valid days exist.
 */
export function computeHoldingVolatilityMetrics(
  prices: { date: string; price: number }[]
): { annualizedVolPct: number | null; drawdown90dPct: number | null } {
  const valid = prices
    .filter(p => Number.isFinite(p.price) && p.price > 0)
    .sort((a, b) => a.date.localeCompare(b.date))

  if (valid.length < 10) {
    return { annualizedVolPct: null, drawdown90dPct: null }
  }

  const logReturns: number[] = []
  let peak = valid[0].price
  for (let i = 1; i < valid.length; i++) {
    const prev = valid[i - 1].price
    const cur = valid[i].price
    if (cur > peak) peak = cur
    if (prev > 0 && cur > 0) {
      logReturns.push(Math.log(cur / prev))
    }
  }

  if (logReturns.length < 8) {
    return { annualizedVolPct: null, drawdown90dPct: null }
  }

  const mean = logReturns.reduce((s, r) => s + r, 0) / logReturns.length
  const variance =
    logReturns.reduce((s, r) => s + (r - mean) ** 2, 0) / Math.max(1, logReturns.length - 1)
  const dailyStd = Math.sqrt(variance)
  const annualizedVolPct = round2(dailyStd * Math.sqrt(252) * 100)

  const latest = valid[valid.length - 1].price
  const drawdown90dPct = peak > 0 ? round2(((latest - peak) / peak) * 100) : 0

  return { annualizedVolPct, drawdown90dPct }
}

/**
 * Scores holding-specific quantitative stress vs. its asset class's baseline volatility.
 * Note: To add SPY Beta or Sharpe-adjusted stress later, fold it here or emit a separate vector.
 */
export function computeMarketStressVector(
  assetType: string,
  annualizedVolPct: number | null,
  drawdown90dPct: number | null
): RiskVectorContribution {
  const [minCap, maxCap] = DYNAMIC_RISK_CONFIG.vectorCaps.market
  const baselineVol = DYNAMIC_RISK_CONFIG.baselineVolByAssetType[assetType]

  if (annualizedVolPct == null || baselineVol == null) {
    return {
      id: 'market',
      label: 'Market Vol & Drawdown',
      rawDelta: 0,
      weightedDelta: 0,
      detail: 'No market volatility series (fixed/manual valuation)',
    }
  }

  // Tuning note: every +10% volatility above asset baseline shifts risk by +0.22;
  // calmer-than-baseline ETFs/stocks receive negative relief down to -0.35 before drawdown.
  const volRatioDelta = clamp(((annualizedVolPct - baselineVol) / 10) * 0.22, -0.35, 0.55)

  // Drawdown amplifier: losses deeper than -8% add progressive downside risk up to +0.35.
  let ddDelta = 0
  if (drawdown90dPct != null && drawdown90dPct < -8) {
    ddDelta = clamp((Math.abs(drawdown90dPct) - 8) / 30 * 0.35, 0, 0.35)
  }

  const rawDelta = round2(clamp(volRatioDelta + ddDelta, minCap, maxCap))
  const parts: string[] = [`${annualizedVolPct.toFixed(1)}% vol vs ${baselineVol}% base`]
  if (drawdown90dPct != null && drawdown90dPct <= -3) {
    parts.push(`${drawdown90dPct.toFixed(1)}% from 90D peak`)
  }

  return {
    id: 'market',
    label: 'Market Vol & Drawdown',
    rawDelta,
    weightedDelta: rawDelta, // scaled later by asset-type sensitivity
    detail: parts.join(' · '),
  }
}

// ─── Vector 2: Macro Regime & Domicile Stress ───────────────────────────────
const DOMICILE_TO_REGION: Record<string, string[]> = {
  'United States': ['US Broad', 'US Tech'],
  Global: ['US Broad'],
  'Hong Kong': ['Hong Kong', 'China'],
  China: ['China', 'Hong Kong'],
  Taiwan: ['Taiwan'],
}

/**
 * Translates live Macro Radar metrics (VIX, HY Spreads, STLFSI4, MOVE, 10Y velocity)
 * and regional market stress matched to the holding's Domicile into a risk delta.
 */
export function computeMacroDomicileVector(
  assetType: string,
  domicile: string,
  macro: MacroSnapshot | null
): RiskVectorContribution {
  const [minCap, maxCap] = DYNAMIC_RISK_CONFIG.vectorCaps.macroDomicile

  if (!macro) {
    return {
      id: 'macroDomicile',
      label: 'Macro & Domicile',
      rawDelta: 0,
      weightedDelta: 0,
      detail: 'Macro Radar unavailable (neutral fallback)',
    }
  }

  let delta = 0
  const notes: string[] = []

  const vix = macro.stress.vix.current
  if (vix != null) {
    if (vix >= 30) {
      delta += 0.3
      notes.push(`VIX elevated (${vix.toFixed(1)})`)
    } else if (vix >= 22) {
      delta += 0.16
      notes.push(`VIX cautious (${vix.toFixed(1)})`)
    } else if (vix < 14) {
      delta -= 0.08
      notes.push(`Low VIX (${vix.toFixed(1)})`)
    }
  }

  const hy = macro.bonds.highYieldSpread.current
  if (hy != null) {
    if (hy >= 5.0) {
      delta += 0.18
      notes.push(`HY spread wide (${hy.toFixed(2)}%)`)
    } else if (hy >= 4.0) {
      delta += 0.08
    } else if (hy < 3.1) {
      delta -= 0.05
    }
  }

  const stl = macro.stress.financialStress.current
  if (stl != null) {
    if (stl >= 0.75) {
      delta += 0.15
      notes.push(`Financial stress +${stl.toFixed(2)}`)
    } else if (stl >= 0.25) {
      delta += 0.07
    }
  }

  // Bond-specific rate volatility / 10Y shock weighting
  if (assetType === 'FIXED_INCOME' || assetType === 'WEALTH_INSURANCE') {
    const move = macro.stress.move.current
    if (move != null && move >= 115) {
      delta += 0.2
      notes.push(`MOVE high (${move.toFixed(0)})`)
    }
    const y10Move = Math.abs(macro.bonds.yield10Y.prevChange ?? 0)
    if (y10Move >= 0.15) {
      delta += 0.1
      notes.push('Rapid 10Y yield swing')
    }
  }

  // Regional domicile stress overlay (uses Macro Radar Regional Pulses)
  const regionNames = DOMICILE_TO_REGION[domicile]
  if (regionNames && macro.regional.length > 0) {
    const matched = regionNames
      .map(name => macro.regional.find(r => r.region === name))
      .find(Boolean)
    if (matched) {
      if (matched.return1M <= -8 || matched.pctVsSma50 <= -6) {
        delta += 0.18
        notes.push(`${domicile} weakness (${matched.return1M.toFixed(1)}% 1M)`)
      } else if (matched.return1M <= -4) {
        delta += 0.08
        notes.push(`${domicile} soft (${matched.return1M.toFixed(1)}% 1M)`)
      } else if (matched.return1M >= 5 && matched.pctVsSma50 >= 2) {
        delta -= 0.05
      }
    }
  }

  const rawDelta = round2(clamp(delta, minCap, maxCap))
  return {
    id: 'macroDomicile',
    label: 'Macro & Domicile',
    rawDelta,
    weightedDelta: rawDelta,
    detail:
      notes.length > 0
        ? notes.join(' · ')
        : `${macro.regime.label} macro backdrop (${domicile})`,
  }
}

// ─── Vector 3: News & Geopolitical Sentiment ────────────────────────────────
export interface HeadlineScoreResult {
  delta: number
  scoredHeadlines: NewsHeadline[]
  riskCount: number
  calmCount: number
}

function getRecencyWeight(publishedAt?: string, nowMs = Date.now()): number {
  if (!publishedAt) return DYNAMIC_RISK_CONFIG.newsRecencyWeights.within7Days
  const ts = new Date(publishedAt).getTime()
  if (!Number.isFinite(ts)) return DYNAMIC_RISK_CONFIG.newsRecencyWeights.within7Days
  const ageHours = Math.max(0, (nowMs - ts) / (1000 * 60 * 60))
  if (ageHours <= 48) return DYNAMIC_RISK_CONFIG.newsRecencyWeights.within48Hours
  if (ageHours <= 24 * 7) return DYNAMIC_RISK_CONFIG.newsRecencyWeights.within7Days
  if (ageHours <= 24 * 14) return DYNAMIC_RISK_CONFIG.newsRecencyWeights.within14Days
  return DYNAMIC_RISK_CONFIG.newsRecencyWeights.older
}

/**
 * Deterministic recency-weighted headline sentiment & geopolitical risk scorer.
 * Works out-of-the-box with zero LLM API keys; optionally complemented by AI in news-sentiment.ts.
 */
export function scoreHeadlineRisk(
  rawHeadlines: { title: string; publisher?: string; link?: string; publishedAt?: string }[],
  nowMs = Date.now()
): HeadlineScoreResult {
  if (rawHeadlines.length === 0) {
    return { delta: 0, scoredHeadlines: [], riskCount: 0, calmCount: 0 }
  }

  let weightedSum = 0
  let totalWeight = 0
  let riskCount = 0
  let calmCount = 0

  const scoredHeadlines: NewsHeadline[] = rawHeadlines.map(item => {
    const lower = item.title.toLowerCase()
    const matchedTerms: string[] = []
    let rawScore = 0

    for (const [kw, w] of Object.entries(RISK_KEYWORD_WEIGHTS)) {
      if (lower.includes(kw)) {
        rawScore += w
        matchedTerms.push(kw)
      }
    }
    for (const [kw, w] of Object.entries(CALM_KEYWORD_WEIGHTS)) {
      if (lower.includes(kw)) {
        rawScore -= w
        matchedTerms.push(kw)
      }
    }

    const recency = getRecencyWeight(item.publishedAt, nowMs)
    const clampedItemScore = clamp(rawScore, -1.5, 2.0)
    weightedSum += clampedItemScore * recency
    totalWeight += recency

    let sentiment: NewsHeadline['sentiment'] = 'neutral'
    if (clampedItemScore >= 0.35) {
      sentiment = 'risk'
      riskCount += 1
    } else if (clampedItemScore <= -0.35) {
      sentiment = 'calm'
      calmCount += 1
    }

    return {
      title: item.title,
      publisher: item.publisher,
      link: item.link,
      publishedAt: item.publishedAt,
      sentiment,
      score: round2(clampedItemScore),
      matchedTerms: Array.from(new Set(matchedTerms)).slice(0, 4),
    }
  })

  // Scale normalized score into risk-rating delta units bounded by newsGeo vector caps
  const avgScore = totalWeight > 0 ? weightedSum / totalWeight : 0
  const [minCap, maxCap] = DYNAMIC_RISK_CONFIG.vectorCaps.newsGeo
  const delta = round2(clamp(avgScore * 0.38, minCap, maxCap))

  // Sort most impactful headlines first so tooltips surface the clearest catalysts
  scoredHeadlines.sort((a, b) => Math.abs(b.score) - Math.abs(a.score))

  return { delta, scoredHeadlines, riskCount, calmCount }
}

export function classifyGeopoliticalLevel(
  globalNewsDelta: number,
  vix: number | null,
  financialStress: number | null
): GeopoliticalLevel {
  let stressPts = 0
  if (globalNewsDelta >= 0.25) stressPts += 2
  else if (globalNewsDelta >= 0.1) stressPts += 1

  if (vix != null) {
    if (vix >= 28) stressPts += 2
    else if (vix >= 20) stressPts += 1
  }

  if (financialStress != null && financialStress >= 0.6) {
    stressPts += 1
  }

  if (stressPts >= 4) return 'High'
  if (stressPts >= 3) return 'Elevated'
  if (stressPts >= 1) return 'Watch'
  return 'Calm'
}

export function computeNewsGeoVector(
  tickerScore: HeadlineScoreResult | null,
  globalScore: HeadlineScoreResult,
  aiOverride?: { delta: number; reason?: string } | null
): { vector: RiskVectorContribution; headlines: NewsHeadline[] } {
  const [minCap, maxCap] = DYNAMIC_RISK_CONFIG.vectorCaps.newsGeo
  const hasTickerNews = Boolean(tickerScore && tickerScore.scoredHeadlines.length > 0)

  let rawDelta: number
  if (aiOverride && Number.isFinite(aiOverride.delta)) {
    rawDelta = round2(clamp(aiOverride.delta, minCap, maxCap))
  } else if (hasTickerNews && tickerScore) {
    const { tickerWeight, globalWeight } = DYNAMIC_RISK_CONFIG.newsBlend
    rawDelta = round2(
      clamp(tickerScore.delta * tickerWeight + globalScore.delta * globalWeight, minCap, maxCap)
    )
  } else {
    rawDelta = round2(clamp(globalScore.delta * 0.75, minCap, maxCap))
  }

  const combinedHeadlines = [
    ...(tickerScore?.scoredHeadlines ?? []).slice(0, 2),
    ...globalScore.scoredHeadlines.slice(0, 2),
  ].slice(0, 3)

  const detail = aiOverride?.reason
    ? aiOverride.reason
    : hasTickerNews && tickerScore
    ? `${tickerScore.riskCount} risk / ${tickerScore.calmCount} calm ticker headlines + global pulse`
    : `${globalScore.riskCount} risk / ${globalScore.calmCount} calm macro-geopolitical headlines`

  return {
    vector: {
      id: 'newsGeo',
      label: 'News & Geopolitics',
      rawDelta,
      weightedDelta: rawDelta,
      detail,
    },
    headlines: combinedHeadlines,
  }
}

// ─── Unified Per-Holding Aggregator ─────────────────────────────────────────
export interface ComputeHoldingDynamicRiskParams {
  holdingId: string
  ticker: string | null
  assetType: string
  domicile: string
  baseRisk: number
  annualizedVolPct: number | null
  drawdown90dPct: number | null
  macro: MacroSnapshot | null
  tickerHeadlines: HeadlineScoreResult | null
  globalHeadlines: HeadlineScoreResult
  aiOverride?: { delta: number; reason?: string } | null
  /** Optional extension hook for custom future risk vectors (Beta, FX Vol, Earnings, etc.). */
  extraVectors?: RiskVectorContribution[]
}

/**
 * Combines all risk vectors, applies asset-type sensitivity damping, and clamps
 * the final dynamic risk rating to [1.0, 5.0].
 */
export function computeHoldingDynamicRisk(
  params: ComputeHoldingDynamicRiskParams
): HoldingDynamicRisk {
  const sensitivity =
    DYNAMIC_RISK_CONFIG.sensitivityByAssetType[params.assetType] ?? 0.85

  const marketVec = computeMarketStressVector(
    params.assetType,
    params.annualizedVolPct,
    params.drawdown90dPct
  )
  const macroVec = computeMacroDomicileVector(
    params.assetType,
    params.domicile,
    params.macro
  )
  const { vector: newsVec, headlines } = computeNewsGeoVector(
    params.tickerHeadlines,
    params.globalHeadlines,
    params.aiOverride
  )

  const rawVectors = [marketVec, macroVec, newsVec, ...(params.extraVectors ?? [])]
  const weightedVectors: RiskVectorContribution[] = rawVectors.map(v => ({
    ...v,
    weightedDelta: round2(v.rawDelta * sensitivity),
  }))

  const [minRaw, maxRaw] = DYNAMIC_RISK_CONFIG.vectorCaps.totalRaw
  const sumRaw = clamp(
    rawVectors.reduce((s, v) => s + v.rawDelta, 0),
    minRaw,
    maxRaw
  )

  const unclampedRisk = params.baseRisk + sumRaw * sensitivity
  const dynamicRisk = round2(clamp(unclampedRisk, 1.0, 5.0))
  const delta = round2(dynamicRisk - params.baseRisk)

  const reasons = weightedVectors
    .filter(v => Math.abs(v.weightedDelta) >= 0.03)
    .map(
      v =>
        `${v.label}: ${v.weightedDelta >= 0 ? '+' : ''}${v.weightedDelta.toFixed(2)} (${v.detail})`
    )

  return {
    holdingId: params.holdingId,
    ticker: params.ticker,
    assetType: params.assetType,
    domicile: params.domicile,
    baseRisk: round2(params.baseRisk),
    dynamicRisk,
    delta,
    sensitivity,
    marketDelta: weightedVectors[0].weightedDelta,
    macroDomicileDelta: weightedVectors[1].weightedDelta,
    newsGeoDelta: weightedVectors[2].weightedDelta,
    annualizedVolPct: params.annualizedVolPct,
    drawdown90dPct: params.drawdown90dPct,
    vectors: weightedVectors,
    reasons,
    headlines,
  }
}
