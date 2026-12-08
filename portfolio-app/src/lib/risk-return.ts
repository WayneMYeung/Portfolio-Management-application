// src/lib/risk-return.ts
// Pure client-safe rating profiles and aggregations for Risk vs. Return & 5-Factor Radar views.

import { ASSET_TYPES, ASSET_TYPE_COLORS, getAssetTypeLabel } from '@/lib/utils'
import { inferRiskLevel } from '@/lib/classification'
import {
  DYNAMIC_RISK_CONFIG,
  type DynamicRiskAssessment,
  type NewsHeadline,
} from '@/lib/dynamic-risk'
import type { Holding, HoldingWithAnalytics } from '@/types'

export type RadarFactorKey = 'growth' | 'income' | 'safety' | 'liquidity' | 'inflationHedge'

export interface AssetTypeProfile {
  assetType: string
  label: string
  color: string
  riskScore: number // 1.0 - 5.0
  expectedReturnPct: number
  factors: Record<RadarFactorKey, number> // 1 - 10
  summary: string
}

export type LabelPlacement = 'top' | 'bottom' | 'left' | 'right' | 'hidden'

export interface DynamicBreakdownSummary {
  marketDelta: number
  macroDomicileDelta: number
  newsGeoDelta: number
  annualizedVolPct: number | null
  drawdown90dPct: number | null
  reasons: string[]
  headlines: NewsHeadline[]
}

export interface RiskReturnPoint {
  id: string
  name: string
  label: string
  assetType: string
  risk: number
  baseRisk?: number
  riskDelta?: number
  dynamicBreakdown?: DynamicBreakdownSummary
  plotRisk?: number
  labelPlacement?: LabelPlacement
  returnPct: number
  displayReturnPct: number
  clamped: boolean
  allocationPct: number
  marketValue: number
  holdingCount: number
  owned: boolean
  bubbleSize: number
  color: string
  returnSource: 'actual' | 'apr' | 'guide'
  actualReturnPct?: number
  summary: string
  isPortfolioMarker?: boolean
}

export interface RadarAxisDatum {
  key: RadarFactorKey
  factor: string
  shortFactor: string
  portfolio: number
  [key: string]: string | number
}

export interface RadarProfileResult {
  data: RadarAxisDatum[]
  portfolioScores: Record<RadarFactorKey, number>
  safetyDelta: number
  strongest: string
  weakest: string
}

export const RADAR_FACTOR_META: {
  key: RadarFactorKey
  label: string
  shortLabel: string
  description: string
}[] = [
  {
    key: 'growth',
    label: 'Growth Potential',
    shortLabel: 'Growth',
    description: 'Long-term capital appreciation upside',
  },
  {
    key: 'income',
    label: 'Income / Yield',
    shortLabel: 'Income',
    description: 'Predictable cash dividends, coupons, or interest',
  },
  {
    key: 'safety',
    label: 'Capital Safety',
    shortLabel: 'Safety',
    description: 'Principal stability and drawdown protection',
  },
  {
    key: 'liquidity',
    label: 'Liquidity',
    shortLabel: 'Liquidity',
    description: 'Speed and cost of converting to cash anytime',
  },
  {
    key: 'inflationHedge',
    label: 'Inflation Hedge',
    shortLabel: 'Inflation',
    description: 'Purchasing-power preservation over multi-year cycles',
  },
]

const PROFILE_DEFS: Record<
  string,
  {
    riskScore: number
    expectedReturnPct: number
    factors: Record<RadarFactorKey, number>
    summary: string
  }
> = {
  CASH: {
    riskScore: 1.0,
    expectedReturnPct: 2.5,
    factors: { growth: 1, income: 4, safety: 10, liquidity: 10, inflationHedge: 2 },
    summary: 'Instant liquidity buffer with near-zero volatility; erodes slowly against inflation.',
  },
  TIME_DEPOSIT: {
    riskScore: 1.4,
    expectedReturnPct: 3.8,
    factors: { growth: 2, income: 7, safety: 9, liquidity: 4, inflationHedge: 4 },
    summary: 'Principal-protected fixed yield locked until maturity; modest inflation buffer.',
  },
  FIXED_INCOME: {
    riskScore: 2.1,
    expectedReturnPct: 4.8,
    factors: { growth: 3, income: 8, safety: 8, liquidity: 7, inflationHedge: 5 },
    summary: 'Steady coupon income and bond ballast that dampens equity drawdowns.',
  },
  WEALTH_INSURANCE: {
    riskScore: 2.6,
    expectedReturnPct: 4.2,
    factors: { growth: 4, income: 6, safety: 7, liquidity: 2, inflationHedge: 5 },
    summary: 'Long-horizon compounding and protection policy with low early-surrender liquidity.',
  },
  ETF: {
    riskScore: 3.5,
    expectedReturnPct: 8.0,
    factors: { growth: 8, income: 5, safety: 5, liquidity: 9, inflationHedge: 8 },
    summary: 'Broad diversified market exposure balancing long-term growth and daily liquidity.',
  },
  STOCK: {
    riskScore: 4.1,
    expectedReturnPct: 10.0,
    factors: { growth: 9, income: 4, safety: 4, liquidity: 9, inflationHedge: 9 },
    summary: 'Single-company equity upside and inflation compounding with higher volatility.',
  },
  STRUCTURED: {
    riskScore: 4.3,
    expectedReturnPct: 7.5,
    factors: { growth: 5, income: 8, safety: 3, liquidity: 3, inflationHedge: 4 },
    summary: 'Conditional coupon or barrier payoff trading upside cap and liquidity for yield.',
  },
  CRYPTO: {
    riskScore: 4.8,
    expectedReturnPct: 15.0,
    factors: { growth: 10, income: 1, safety: 1, liquidity: 8, inflationHedge: 7 },
    summary: 'Asymmetric high-beta digital assets with severe drawdown risk and zero cash yield.',
  },
  DERIVATIVE: {
    riskScore: 5.0,
    expectedReturnPct: 18.0,
    factors: { growth: 10, income: 1, safety: 1, liquidity: 7, inflationHedge: 5 },
    summary: 'Leveraged or options exposure capable of rapid gains or full capital loss.',
  },
}

export const ASSET_TYPE_PROFILES: Record<string, AssetTypeProfile> = Object.fromEntries(
  ASSET_TYPES.map(assetType => {
    const def = PROFILE_DEFS[assetType] ?? {
      riskScore: 3.5,
      expectedReturnPct: 6.0,
      factors: { growth: 5, income: 5, safety: 5, liquidity: 5, inflationHedge: 5 },
      summary: 'General portfolio holding.',
    }
    return [
      assetType,
      {
        assetType,
        label: getAssetTypeLabel(assetType),
        color: ASSET_TYPE_COLORS[assetType] ?? '#64748b',
        riskScore: def.riskScore,
        expectedReturnPct: def.expectedReturnPct,
        factors: def.factors,
        summary: def.summary,
      },
    ]
  })
)

const YIELD_FALLBACK_TYPES = new Set([
  'CASH',
  'TIME_DEPOSIT',
  'FIXED_INCOME',
  'WEALTH_INSURANCE',
  'STRUCTURED',
])

const DISPLAY_RETURN_CAP = 150

export function clampDisplayReturn(val: number): { value: number; clamped: boolean } {
  if (!Number.isFinite(val)) return { value: 0, clamped: false }
  if (val > DISPLAY_RETURN_CAP) return { value: DISPLAY_RETURN_CAP, clamped: true }
  if (val < -DISPLAY_RETURN_CAP) return { value: -DISPLAY_RETURN_CAP, clamped: true }
  return { value: Number(val.toFixed(2)), clamped: false }
}

export function getHoldingRiskScore(
  h: Pick<Holding, 'assetType' | 'ticker' | 'assetName' | 'riskLevel'>
): number {
  const inferred = inferRiskLevel(h.assetType, h.ticker, h.assetName)
  if (h.riskLevel != null && h.riskLevel !== inferred) {
    return Math.min(5, Math.max(1, h.riskLevel))
  }
  if ((h.assetType === 'ETF' || h.assetType === 'STOCK') && inferred !== 4) {
    return Math.min(5, Math.max(1, inferred))
  }
  return ASSET_TYPE_PROFILES[h.assetType]?.riskScore ?? inferred
}

export function getHoldingEffectiveReturn(h: HoldingWithAnalytics): {
  returnPct: number
  source: 'actual' | 'apr'
} {
  const totalReturnBase = h.gainLoss + (h.realizedGainLossBase ?? 0) + (h.dividendsBase ?? 0)
  const rawPct = h.costBasis > 0 ? (totalReturnBase / h.costBasis) * 100 : 0

  if (
    YIELD_FALLBACK_TYPES.has(h.assetType) &&
    Math.abs(rawPct) < 0.01 &&
    h.expectedApr != null &&
    h.expectedApr > 0
  ) {
    return { returnPct: h.expectedApr, source: 'apr' }
  }
  return { returnPct: rawPct, source: 'actual' }
}

function getBucketReturnBase(h: HoldingWithAnalytics): {
  numerator: number
  denominator: number
  source: 'actual' | 'apr'
} {
  const { returnPct, source } = getHoldingEffectiveReturn(h)
  const denominator = h.costBasis > 0 ? h.costBasis : Math.max(0, h.marketValueBase)
  if (source === 'apr') {
    return {
      numerator: (denominator * returnPct) / 100,
      denominator,
      source: 'apr',
    }
  }
  const totalReturnBase = h.gainLoss + (h.realizedGainLossBase ?? 0) + (h.dividendsBase ?? 0)
  return { numerator: totalReturnBase, denominator, source: 'actual' }
}

export function buildAssetTypeRiskReturnPoints(
  holdings: HoldingWithAnalytics[],
  mode: 'actual' | 'guide',
  dynamicAssessment?: DynamicRiskAssessment | null
): RiskReturnPoint[] {
  const totalPortfolioValue = holdings.reduce((s, h) => s + Math.max(0, h.marketValueBase), 0)

  const grouped = new Map<
    string,
    {
      marketValue: number
      weightedRiskNum: number
      weightedBaseRiskNum: number
      weightedMarketDeltaNum: number
      weightedMacroDeltaNum: number
      weightedNewsDeltaNum: number
      volNum: number
      volDen: number
      ddNum: number
      ddDen: number
      dynCount: number
      reasons: string[]
      headlines: NewsHeadline[]
      returnNum: number
      returnDen: number
      count: number
      aprCount: number
      actualCount: number
    }
  >()

  for (const h of holdings) {
    const val = Math.max(0, h.marketValueBase)
    const weight = val > 0 ? val : 1
    const baseRisk = getHoldingRiskScore(h)
    const dyn = dynamicAssessment?.byHoldingId[h.id]
    const risk = dyn ? dyn.dynamicRisk : baseRisk
    const ret = getBucketReturnBase(h)
    const cur = grouped.get(h.assetType) ?? {
      marketValue: 0,
      weightedRiskNum: 0,
      weightedBaseRiskNum: 0,
      weightedMarketDeltaNum: 0,
      weightedMacroDeltaNum: 0,
      weightedNewsDeltaNum: 0,
      volNum: 0,
      volDen: 0,
      ddNum: 0,
      ddDen: 0,
      dynCount: 0,
      reasons: [],
      headlines: [],
      returnNum: 0,
      returnDen: 0,
      count: 0,
      aprCount: 0,
      actualCount: 0,
    }
    cur.marketValue += val
    cur.weightedRiskNum += risk * weight
    cur.weightedBaseRiskNum += baseRisk * weight
    if (dyn) {
      cur.dynCount += 1
      cur.weightedMarketDeltaNum += dyn.marketDelta * weight
      cur.weightedMacroDeltaNum += dyn.macroDomicileDelta * weight
      cur.weightedNewsDeltaNum += dyn.newsGeoDelta * weight
      if (dyn.annualizedVolPct != null) {
        cur.volNum += dyn.annualizedVolPct * weight
        cur.volDen += weight
      }
      if (dyn.drawdown90dPct != null) {
        cur.ddNum += dyn.drawdown90dPct * weight
        cur.ddDen += weight
      }
      for (const r of dyn.reasons) {
        if (!cur.reasons.includes(r)) cur.reasons.push(r)
      }
      for (const hl of dyn.headlines) {
        if (!cur.headlines.some(e => e.title === hl.title)) {
          cur.headlines.push(hl)
        }
      }
    }
    cur.returnNum += ret.numerator
    cur.returnDen += ret.denominator
    cur.count += 1
    if (ret.source === 'apr') cur.aprCount += 1
    else cur.actualCount += 1
    grouped.set(h.assetType, cur)
  }

  if (mode === 'guide') {
    return ASSET_TYPES.map(assetType => {
      const profile = ASSET_TYPE_PROFILES[assetType]
      const g = grouped.get(assetType)
      const owned = Boolean(g && g.count > 0)
      const marketValue = g?.marketValue ?? 0
      const allocationPct =
        totalPortfolioValue > 0 ? (marketValue / totalPortfolioValue) * 100 : 0
      const actualReturnPct =
        owned && g && g.returnDen > 0 ? (g.returnNum / g.returnDen) * 100 : undefined
      const { value: displayReturnPct, clamped } = clampDisplayReturn(profile.expectedReturnPct)

      return {
        id: assetType,
        name: profile.label,
        label: profile.label,
        assetType,
        risk: profile.riskScore,
        plotRisk: profile.riskScore,
        labelPlacement: 'top' as LabelPlacement,
        returnPct: profile.expectedReturnPct,
        displayReturnPct,
        clamped,
        allocationPct,
        marketValue,
        holdingCount: g?.count ?? 0,
        owned,
        bubbleSize: owned ? Math.max(10, allocationPct) : 6,
        color: profile.color,
        returnSource: 'guide',
        actualReturnPct,
        summary: profile.summary,
      }
    })
  }

  // 'actual' mode: only owned asset types
  const points: RiskReturnPoint[] = []
  for (const [assetType, g] of Array.from(grouped.entries())) {
    const profile = ASSET_TYPE_PROFILES[assetType]
    const riskDenom = Math.max(1, g.marketValue > 0 ? g.marketValue : g.count)
    const avgRisk = Number((g.weightedRiskNum / riskDenom).toFixed(2))
    const avgBaseRisk = Number((g.weightedBaseRiskNum / riskDenom).toFixed(2))
    const returnPct = g.returnDen > 0 ? (g.returnNum / g.returnDen) * 100 : 0
    const { value: displayReturnPct, clamped } = clampDisplayReturn(returnPct)
    const allocationPct =
      totalPortfolioValue > 0 ? (g.marketValue / totalPortfolioValue) * 100 : 0
    const returnSource = g.aprCount > 0 && g.actualCount === 0 ? 'apr' : 'actual'

    const hasDyn = g.dynCount > 0
    const dynamicBreakdown: DynamicBreakdownSummary | undefined = hasDyn
      ? {
          marketDelta: Number((g.weightedMarketDeltaNum / riskDenom).toFixed(2)),
          macroDomicileDelta: Number((g.weightedMacroDeltaNum / riskDenom).toFixed(2)),
          newsGeoDelta: Number((g.weightedNewsDeltaNum / riskDenom).toFixed(2)),
          annualizedVolPct: g.volDen > 0 ? Number((g.volNum / g.volDen).toFixed(1)) : null,
          drawdown90dPct: g.ddDen > 0 ? Number((g.ddNum / g.ddDen).toFixed(1)) : null,
          reasons: g.reasons.slice(0, 3),
          headlines: g.headlines
            .sort((a, b) => Math.abs(b.score) - Math.abs(a.score))
            .slice(0, 2),
        }
      : undefined

    points.push({
      id: assetType,
      name: profile?.label ?? getAssetTypeLabel(assetType),
      label: profile?.label ?? getAssetTypeLabel(assetType),
      assetType,
      risk: avgRisk,
      baseRisk: hasDyn ? avgBaseRisk : undefined,
      riskDelta: hasDyn ? Number((avgRisk - avgBaseRisk).toFixed(2)) : undefined,
      dynamicBreakdown,
      plotRisk: avgRisk,
      labelPlacement: 'top',
      returnPct,
      displayReturnPct,
      clamped,
      allocationPct,
      marketValue: g.marketValue,
      holdingCount: g.count,
      owned: true,
      bubbleSize: Math.max(8, allocationPct),
      color: profile?.color ?? '#64748b',
      returnSource,
      summary: profile?.summary ?? '',
    })
  }

  return points.sort((a, b) => a.risk - b.risk)
}

export function buildHoldingRiskReturnPoints(
  holdings: HoldingWithAnalytics[],
  dynamicAssessment?: DynamicRiskAssessment | null
): RiskReturnPoint[] {
  const totalPortfolioValue = holdings.reduce((s, h) => s + Math.max(0, h.marketValueBase), 0)

  return holdings.map(h => {
    const profile = ASSET_TYPE_PROFILES[h.assetType]
    const baseRisk = getHoldingRiskScore(h)
    const dyn = dynamicAssessment?.byHoldingId[h.id]
    const risk = dyn ? dyn.dynamicRisk : baseRisk
    const { returnPct, source } = getHoldingEffectiveReturn(h)
    const { value: displayReturnPct, clamped } = clampDisplayReturn(returnPct)
    const marketValue = Math.max(0, h.marketValueBase)
    const allocationPct =
      totalPortfolioValue > 0 ? (marketValue / totalPortfolioValue) * 100 : 0
    const shortName =
      h.ticker?.trim() ||
      (h.assetName.length > 14 ? `${h.assetName.slice(0, 13)}…` : h.assetName)

    const dynamicBreakdown: DynamicBreakdownSummary | undefined = dyn
      ? {
          marketDelta: dyn.marketDelta,
          macroDomicileDelta: dyn.macroDomicileDelta,
          newsGeoDelta: dyn.newsGeoDelta,
          annualizedVolPct: dyn.annualizedVolPct,
          drawdown90dPct: dyn.drawdown90dPct,
          reasons: dyn.reasons,
          headlines: dyn.headlines.slice(0, 2),
        }
      : undefined

    return {
      id: h.id,
      name: h.ticker ? `${h.assetName} (${h.ticker})` : h.assetName,
      label: shortName,
      assetType: h.assetType,
      risk,
      baseRisk: dyn ? dyn.baseRisk : undefined,
      riskDelta: dyn ? dyn.delta : undefined,
      dynamicBreakdown,
      plotRisk: risk,
      labelPlacement: 'top' as LabelPlacement,
      returnPct,
      displayReturnPct,
      clamped,
      allocationPct,
      marketValue,
      holdingCount: 1,
      owned: true,
      bubbleSize: Math.max(8, allocationPct),
      color: profile?.color ?? '#64748b',
      returnSource: source,
      summary: profile?.summary ?? '',
    }
  })
}

export function computeBlendedPortfolioPoint(
  holdings: HoldingWithAnalytics[],
  mode: 'actual' | 'guide',
  dynamicAssessment?: DynamicRiskAssessment | null
): RiskReturnPoint | null {
  if (holdings.length === 0) return null
  const totalValue = holdings.reduce((s, h) => s + Math.max(0, h.marketValueBase), 0)
  if (totalValue <= 0) return null

  let weightedRiskNum = 0
  let weightedBaseRiskNum = 0
  let weightedMarketDelta = 0
  let weightedMacroDelta = 0
  let weightedNewsDelta = 0
  let hasAnyDynamic = false
  let actualNum = 0
  let actualDen = 0
  let guideReturnNum = 0

  for (const h of holdings) {
    const val = Math.max(0, h.marketValueBase)
    const profile = ASSET_TYPE_PROFILES[h.assetType]
    const staticRisk = mode === 'guide' ? (profile?.riskScore ?? 3.5) : getHoldingRiskScore(h)
    const dyn = mode === 'actual' ? dynamicAssessment?.byHoldingId[h.id] : undefined
    const risk = dyn ? dyn.dynamicRisk : staticRisk

    weightedRiskNum += risk * val
    weightedBaseRiskNum += staticRisk * val
    if (dyn) {
      hasAnyDynamic = true
      weightedMarketDelta += dyn.marketDelta * val
      weightedMacroDelta += dyn.macroDomicileDelta * val
      weightedNewsDelta += dyn.newsGeoDelta * val
    }
    guideReturnNum += (profile?.expectedReturnPct ?? 6) * val

    const ret = getBucketReturnBase(h)
    actualNum += ret.numerator
    actualDen += ret.denominator
  }

  const avgRisk = Number((weightedRiskNum / totalValue).toFixed(2))
  const avgBaseRisk = Number((weightedBaseRiskNum / totalValue).toFixed(2))
  const returnPct =
    mode === 'guide'
      ? guideReturnNum / totalValue
      : actualDen > 0
      ? (actualNum / actualDen) * 100
      : 0
  const { value: displayReturnPct, clamped } = clampDisplayReturn(returnPct)

  const dynamicBreakdown: DynamicBreakdownSummary | undefined = hasAnyDynamic
    ? {
        marketDelta: Number((weightedMarketDelta / totalValue).toFixed(2)),
        macroDomicileDelta: Number((weightedMacroDelta / totalValue).toFixed(2)),
        newsGeoDelta: Number((weightedNewsDelta / totalValue).toFixed(2)),
        annualizedVolPct: null,
        drawdown90dPct: null,
        reasons: [],
        headlines: dynamicAssessment?.topGeopoliticalHeadlines.slice(0, 2) ?? [],
      }
    : undefined

  return {
    id: 'MY_PORTFOLIO',
    name: 'My Portfolio (Weighted)',
    label: 'My Portfolio',
    assetType: 'PORTFOLIO',
    risk: avgRisk,
    baseRisk: hasAnyDynamic ? avgBaseRisk : undefined,
    riskDelta: hasAnyDynamic ? Number((avgRisk - avgBaseRisk).toFixed(2)) : undefined,
    dynamicBreakdown,
    plotRisk: avgRisk,
    labelPlacement: 'top',
    returnPct,
    displayReturnPct,
    clamped,
    allocationPct: 100,
    marketValue: totalValue,
    holdingCount: holdings.length,
    owned: true,
    bubbleSize: 18,
    color: '#6366f1',
    returnSource: mode === 'guide' ? 'guide' : 'actual',
    summary: 'Value-weighted average risk and return across your active holdings.',
    isPortfolioMarker: true,
  }
}

export function buildRadarProfileData(
  holdings: HoldingWithAnalytics[],
  compareTypes: string[],
  dynamicAssessment?: DynamicRiskAssessment | null
): RadarProfileResult {
  const totalValue = holdings.reduce((s, h) => s + Math.max(0, h.marketValueBase), 0)
  const selectedTypes = compareTypes
    .filter(t => Boolean(ASSET_TYPE_PROFILES[t]))
    .slice(0, 2)

  const portfolioScores: Record<RadarFactorKey, number> = {
    growth: 0,
    income: 0,
    safety: 0,
    liquidity: 0,
    inflationHedge: 0,
  }

  let safetyDelta = 0

  if (totalValue > 0) {
    let staticSafetySum = 0
    for (const { key } of RADAR_FACTOR_META) {
      let weightedSum = 0
      for (const h of holdings) {
        const val = Math.max(0, h.marketValueBase)
        const profile = ASSET_TYPE_PROFILES[h.assetType]
        const baseScore = profile?.factors[key] ?? 5
        let effectiveScore = baseScore

        if (key === 'safety') {
          staticSafetySum += baseScore * val
          const dyn = dynamicAssessment?.byHoldingId[h.id]
          if (dyn) {
            // Adjust Capital Safety inversely to live stress delta (configurable in DYNAMIC_RISK_CONFIG)
            effectiveScore = Math.min(
              10,
              Math.max(1, baseScore - dyn.delta * DYNAMIC_RISK_CONFIG.radarSafetySlope)
            )
          }
        }
        weightedSum += effectiveScore * val
      }
      portfolioScores[key] = Number((weightedSum / totalValue).toFixed(1))
    }

    if (dynamicAssessment) {
      const staticSafetyAvg = Number((staticSafetySum / totalValue).toFixed(1))
      safetyDelta = Number((portfolioScores.safety - staticSafetyAvg).toFixed(1))
    }
  }

  const data: RadarAxisDatum[] = RADAR_FACTOR_META.map(meta => {
    const row: RadarAxisDatum = {
      key: meta.key,
      factor: meta.label,
      shortFactor: meta.shortLabel,
      portfolio: portfolioScores[meta.key],
    }
    for (const type of selectedTypes) {
      row[type] = ASSET_TYPE_PROFILES[type].factors[meta.key]
    }
    return row
  })

  let strongest = RADAR_FACTOR_META[0].label
  let weakest = RADAR_FACTOR_META[0].label
  let maxScore = -Infinity
  let minScore = Infinity

  for (const meta of RADAR_FACTOR_META) {
    const val = portfolioScores[meta.key]
    if (val > maxScore) {
      maxScore = val
      strongest = meta.label
    }
    if (val < minScore) {
      minScore = val
      weakest = meta.label
    }
  }

  return { data, portfolioScores, safetyDelta, strongest, weakest }
}

export function computeYAxisDomain(
  points: RiskReturnPoint[],
  mode: 'actual' | 'guide'
): [number, number] {
  if (mode === 'guide') {
    return [0, 22]
  }
  if (points.length === 0) {
    return [-10, 20]
  }
  let minVal = 0
  let maxVal = 10
  for (const p of points) {
    if (p.displayReturnPct < minVal) minVal = p.displayReturnPct
    if (p.displayReturnPct > maxVal) maxVal = p.displayReturnPct
  }
  const span = Math.max(15, maxVal - minVal)
  const step = span > 80 ? 25 : span > 35 ? 10 : 5
  const pad = Math.max(step, span * 0.18)

  const niceMin = minVal < 0 ? Math.floor((minVal - pad) / step) * step : Math.min(0, Math.floor((minVal - step * 0.5) / step) * step)
  const niceMax = Math.ceil((maxVal + pad) / step) * step

  return [Math.max(-165, niceMin), Math.min(165, niceMax)]
}

interface NormBox {
  x1: number
  y1: number
  x2: number
  y2: number
}

function boxesOverlap(a: NormBox, b: NormBox): boolean {
  return a.x1 < b.x2 && a.x2 > b.x1 && a.y1 < b.y2 && a.y2 > b.y1
}

function toNorm(x: number, y: number, yDomain: [number, number]): { nx: number; ny: number } {
  const xMin = 0.5
  const xSpan = 5.0
  const yMin = yDomain[0]
  const ySpan = Math.max(10, yDomain[1] - yDomain[0])
  return {
    nx: (x - xMin) / xSpan,
    ny: (y - yMin) / ySpan,
  }
}

/**
 * Applies deterministic beeswarm X-dodging and 2D bounding-box label placement
 * so dense same-tier holdings spread horizontally without overlapping bubbles or labels.
 */
export function layoutBubblePoints(
  points: RiskReturnPoint[],
  yDomain: [number, number],
  extraObstacles: RiskReturnPoint[] = []
): RiskReturnPoint[] {
  if (points.length === 0) return []

  const ySpan = Math.max(10, yDomain[1] - yDomain[0])
  const offsets = [0, 0.16, -0.16, 0.3, -0.3, 0.42, -0.42]

  // Sort by weight descending so dominant positions anchor closest to their exact risk coordinate
  const ordered = [...points].sort((a, b) => b.allocationPct - a.allocationPct)
  const placed: RiskReturnPoint[] = []

  for (const pt of ordered) {
    let bestRisk = pt.risk
    let bestMinDist = -1

    for (const dx of offsets) {
      let candidate = Number((pt.risk + dx).toFixed(2))
      candidate = Math.min(5.32, Math.max(0.68, candidate))
      // Keep points on their original side of the x=3 risk quadrant divider
      if (pt.risk < 3) candidate = Math.min(2.88, candidate)
      else if (pt.risk > 3) candidate = Math.max(3.12, candidate)

      let minDist = Infinity
      for (const other of [...placed, ...extraObstacles]) {
        const ox = other.plotRisk ?? other.risk
        const rx = (candidate - ox) / 0.24
        const ry = (pt.displayReturnPct - other.displayReturnPct) / (ySpan * 0.115)
        const d = Math.hypot(rx, ry)
        if (d < minDist) minDist = d
      }

      if (minDist >= 1) {
        bestRisk = candidate
        bestMinDist = minDist
        break
      }
      if (minDist > bestMinDist) {
        bestMinDist = minDist
        bestRisk = candidate
      }
    }

    placed.push({ ...pt, plotRisk: bestRisk })
  }

  // Reserve normalized bounding boxes for all bubbles + extra obstacles (e.g. My Portfolio)
  const bubbleBoxes: NormBox[] = [...placed, ...extraObstacles].map(pt => {
    const { nx, ny } = toNorm(pt.plotRisk ?? pt.risk, pt.displayReturnPct, yDomain)
    const rFactor = pt.isPortfolioMarker
      ? 1.0
      : pt.owned
      ? Math.min(1.4, Math.max(0.75, Math.sqrt(Math.max(8, pt.allocationPct)) / 5))
      : 0.75
    const halfW = 0.022 * rFactor
    const halfH = 0.042 * rFactor
    return { x1: nx - halfW, y1: ny - halfH, x2: nx + halfW, y2: ny + halfH }
  })

  const labelBoxes: NormBox[] = []
  const candidates: ('top' | 'right' | 'left' | 'bottom')[] = ['top', 'right', 'left', 'bottom']

  const withLabels = placed.map((pt, idx) => {
    const { nx, ny } = toNorm(pt.plotRisk ?? pt.risk, pt.displayReturnPct, yDomain)
    const selfBox = bubbleBoxes[idx]
    const bHalfW = (selfBox.x2 - selfBox.x1) / 2
    const bHalfH = (selfBox.y2 - selfBox.y1) / 2
    const labelW = Math.min(0.15, Math.max(0.042, pt.label.length * 0.0115 + 0.018))
    const labelH = 0.048
    const padX = bHalfW + 0.01
    const padY = bHalfH + 0.014

    let chosen: LabelPlacement = 'hidden'
    for (const slot of candidates) {
      let box: NormBox
      if (slot === 'top') {
        box = {
          x1: nx - labelW / 2,
          x2: nx + labelW / 2,
          y1: ny + padY,
          y2: ny + padY + labelH,
        }
      } else if (slot === 'bottom') {
        box = {
          x1: nx - labelW / 2,
          x2: nx + labelW / 2,
          y1: ny - padY - labelH,
          y2: ny - padY,
        }
      } else if (slot === 'right') {
        box = {
          x1: nx + padX,
          x2: nx + padX + labelW,
          y1: ny - labelH / 2,
          y2: ny + labelH / 2,
        }
      } else {
        box = {
          x1: nx - padX - labelW,
          x2: nx - padX,
          y1: ny - labelH / 2,
          y2: ny + labelH / 2,
        }
      }

      if (box.x1 < 0.02 || box.x2 > 0.98 || box.y1 < 0.05 || box.y2 > 0.95) {
        continue
      }

      const hitsBubble = bubbleBoxes.some((b, bi) => bi !== idx && boxesOverlap(box, b))
      const hitsLabel = labelBoxes.some(b => boxesOverlap(box, b))
      if (!hitsBubble && !hitsLabel) {
        chosen = slot
        labelBoxes.push(box)
        break
      }
    }

    return { ...pt, labelPlacement: chosen }
  })

  // Render largest bubbles first so smaller bubbles draw on top and remain clickable
  return withLabels
}
