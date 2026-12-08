'use client'
// src/components/charts/RiskReturnProfileChart.tsx
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  ScatterChart,
  Scatter,
  XAxis,
  YAxis,
  ZAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
  ReferenceArea,
  ReferenceLine,
  RadarChart,
  Radar,
  PolarGrid,
  PolarAngleAxis,
  PolarRadiusAxis,
} from 'recharts'
import { Activity, Compass, Globe, Layers, RefreshCw, Target } from 'lucide-react'
import { ASSET_TYPES, formatCurrency, formatPct, getGainLossColor } from '@/lib/utils'
import {
  ASSET_TYPE_PROFILES,
  RADAR_FACTOR_META,
  buildAssetTypeRiskReturnPoints,
  buildHoldingRiskReturnPoints,
  buildRadarProfileData,
  computeBlendedPortfolioPoint,
  computeYAxisDomain,
  layoutBubblePoints,
  type RiskReturnPoint,
} from '@/lib/risk-return'
import type { DynamicRiskAssessment, GeopoliticalLevel } from '@/lib/dynamic-risk'
import type { HoldingWithAnalytics } from '@/types'

interface Props {
  holdings: HoldingWithAnalytics[]
  currency: string
  portfolioId?: string | null
}

type ChartView = 'bubble' | 'radar'
type BubbleMode = 'actual' | 'guide'
type BubbleGranularity = 'assetType' | 'holding'
type RiskRatingMode = 'dynamic' | 'static'

function formatSignedDelta(val: number): string {
  return `${val > 0 ? '+' : ''}${val.toFixed(2)}`
}

function getDeltaColorClass(val: number): string {
  if (val >= 0.08) return 'text-rose-600 dark:text-rose-400'
  if (val <= -0.05) return 'text-emerald-600 dark:text-emerald-400'
  return 'text-slate-600 dark:text-slate-300'
}

const GEO_BADGE_STYLES: Record<GeopoliticalLevel, string> = {
  Calm: 'bg-emerald-100 text-emerald-700 dark:bg-emerald-900/40 dark:text-emerald-300',
  Watch: 'bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300',
  Elevated: 'bg-amber-100 text-amber-800 dark:bg-amber-900/40 dark:text-amber-300',
  High: 'bg-rose-100 text-rose-700 dark:bg-rose-900/40 dark:text-rose-300',
}

const RISK_AXIS_LABELS: Record<number, string> = {
  1: '1 · Cash',
  2: '2 · Fixed',
  3: '3 · Bal/Ins',
  4: '4 · Equity',
  5: '5 · High',
}

function BubbleShape({
  cx,
  cy,
  size,
  payload,
  hoveredId,
  onHover,
  isHoldingView,
}: {
  cx?: number
  cy?: number
  size?: number
  payload?: RiskReturnPoint
  hoveredId: string | null
  onHover: (id: string | null) => void
  isHoldingView: boolean
}) {
  if (cx == null || cy == null || !payload) return <g />

  const minR = isHoldingView ? 7 : 9
  const maxR = isHoldingView ? 23 : 26
  const baseRadius = payload.owned
    ? Math.max(minR, Math.min(maxR, Math.sqrt((size ?? 360) / Math.PI)))
    : 8

  const isHovered = hoveredId === payload.id
  const dimmed = hoveredId !== null && !isHovered
  const radius = isHovered ? baseRadius + 2.5 : baseRadius

  const placement = isHovered && payload.labelPlacement === 'hidden'
    ? 'top'
    : (payload.labelPlacement ?? 'top')

  let tx = cx
  let ty = cy - radius - 6
  let textAnchor: 'middle' | 'start' | 'end' = 'middle'
  if (placement === 'bottom') {
    tx = cx
    ty = cy + radius + 13
    textAnchor = 'middle'
  } else if (placement === 'right') {
    tx = cx + radius + 6
    ty = cy + 4
    textAnchor = 'start'
  } else if (placement === 'left') {
    tx = cx - radius - 6
    ty = cy + 4
    textAnchor = 'end'
  }

  return (
    <g
      className="cursor-pointer transition-opacity duration-150"
      style={{ opacity: dimmed ? 0.28 : 1 }}
      onMouseEnter={() => onHover(payload.id)}
      onMouseLeave={() => onHover(null)}
    >
      {payload.owned ? (
        <circle
          cx={cx}
          cy={cy}
          r={radius}
          fill={payload.color}
          fillOpacity={isHovered ? 0.92 : 0.72}
          stroke={isHovered ? '#0f172a' : payload.color}
          strokeWidth={isHovered ? 2.5 : 1.75}
          className={isHovered ? 'dark:stroke-white' : undefined}
        />
      ) : (
        <circle
          cx={cx}
          cy={cy}
          r={radius}
          fill={payload.color}
          fillOpacity={isHovered ? 0.22 : 0.1}
          stroke={payload.color}
          strokeWidth={1.75}
          strokeDasharray="3 3"
        />
      )}
      {placement !== 'hidden' && (
        <text
          x={tx}
          y={ty}
          textAnchor={textAnchor}
          fill={isHovered ? '#0f172a' : payload.owned ? '#475569' : '#94a3b8'}
          fontSize={isHovered ? 12 : 11}
          fontWeight={isHovered ? 700 : payload.owned ? 600 : 500}
          strokeWidth={3.5}
          strokeLinejoin="round"
          style={{ paintOrder: 'stroke' }}
          className="pointer-events-none select-none stroke-white dark:stroke-slate-900 dark:fill-slate-200"
        >
          {payload.label}
          {payload.clamped ? '*' : ''}
        </text>
      )}
    </g>
  )
}

function PortfolioDiamondShape({
  cx,
  cy,
  payload,
  dimmed,
}: {
  cx?: number
  cy?: number
  payload?: RiskReturnPoint
  dimmed: boolean
}) {
  if (cx == null || cy == null || !payload) return <g />

  const r = 10
  const points = `${cx},${cy - r} ${cx + r},${cy} ${cx},${cy + r} ${cx - r},${cy}`

  return (
    <g className="cursor-pointer transition-opacity duration-150" style={{ opacity: dimmed ? 0.35 : 1 }}>
      <polygon
        points={points}
        fill="#6366f1"
        stroke="#ffffff"
        strokeWidth={2}
      />
      <text
        x={cx}
        y={cy - r - 6}
        textAnchor="middle"
        fill="#4f46e5"
        fontSize={11}
        fontWeight={700}
        strokeWidth={3.5}
        strokeLinejoin="round"
        style={{ paintOrder: 'stroke' }}
        className="pointer-events-none select-none stroke-white dark:stroke-slate-900 dark:fill-indigo-300"
      >
        My Portfolio
      </text>
    </g>
  )
}

function BubbleTooltip({
  active,
  payload,
  currency,
}: {
  active?: boolean
  payload?: any[]
  currency: string
}) {
  if (!active || !payload || payload.length === 0) return null
  const pt = payload[0]?.payload as RiskReturnPoint | undefined
  if (!pt) return null

  const badgeText =
    pt.returnSource === 'apr'
      ? 'Expected APR'
      : pt.returnSource === 'guide'
      ? 'Guide Benchmark'
      : 'Total Return'

  return (
    <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl shadow-xl px-3.5 py-2.5 text-xs max-w-[300px] outline-none">
      <div className="flex items-center justify-between gap-2">
        <span className="font-bold text-slate-900 dark:text-white truncate">{pt.name}</span>
        <span className="px-1.5 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-[10px] font-semibold text-slate-600 dark:text-slate-300 shrink-0">
          {badgeText}
        </span>
      </div>

      <div className="grid grid-cols-2 gap-x-4 gap-y-1 mt-2 tabular-nums">
        <div>
          <span className="text-slate-400">
            {pt.dynamicBreakdown ? 'Dynamic Risk' : 'Risk Rating'}
          </span>
          <p className="font-semibold text-slate-900 dark:text-slate-100">
            {pt.risk.toFixed(1)} / 5.0
            {pt.riskDelta !== undefined && Math.abs(pt.riskDelta) >= 0.03 && (
              <span className={`ml-1 text-[11px] ${getDeltaColorClass(pt.riskDelta)}`}>
                ({formatSignedDelta(pt.riskDelta)})
              </span>
            )}
          </p>
        </div>
        <div>
          <span className="text-slate-400">{pt.returnSource === 'guide' ? 'Typical Return' : 'Return'}</span>
          <p className={`font-semibold ${getGainLossColor(pt.returnPct)}`}>{formatPct(pt.returnPct)}</p>
        </div>
        {pt.owned && (
          <>
            <div>
              <span className="text-slate-400">Weight</span>
              <p className="font-semibold text-slate-900 dark:text-slate-100">
                {pt.allocationPct.toFixed(1)}%
              </p>
            </div>
            <div>
              <span className="text-slate-400">Value</span>
              <p className="font-semibold text-slate-900 dark:text-slate-100">
                {formatCurrency(pt.marketValue, currency)}
              </p>
            </div>
          </>
        )}
      </div>

      {pt.dynamicBreakdown && (
        <div className="mt-2 pt-2 border-t border-slate-100 dark:border-slate-800 space-y-1 text-[11px] tabular-nums">
          <div className="flex items-center justify-between text-slate-500 dark:text-slate-400">
            <span>Base Asset Risk</span>
            <span className="font-medium text-slate-700 dark:text-slate-200">
              {(pt.baseRisk ?? pt.risk).toFixed(2)}
            </span>
          </div>
          <div className="flex items-center justify-between text-slate-500 dark:text-slate-400">
            <span>
              Market Vol
              {pt.dynamicBreakdown.annualizedVolPct != null
                ? ` (${pt.dynamicBreakdown.annualizedVolPct.toFixed(0)}%)`
                : ''}
            </span>
            <span className={`font-semibold ${getDeltaColorClass(pt.dynamicBreakdown.marketDelta)}`}>
              {formatSignedDelta(pt.dynamicBreakdown.marketDelta)}
            </span>
          </div>
          <div className="flex items-center justify-between text-slate-500 dark:text-slate-400">
            <span>Macro & Domicile</span>
            <span className={`font-semibold ${getDeltaColorClass(pt.dynamicBreakdown.macroDomicileDelta)}`}>
              {formatSignedDelta(pt.dynamicBreakdown.macroDomicileDelta)}
            </span>
          </div>
          <div className="flex items-center justify-between text-slate-500 dark:text-slate-400">
            <span>News & Geopolitics</span>
            <span className={`font-semibold ${getDeltaColorClass(pt.dynamicBreakdown.newsGeoDelta)}`}>
              {formatSignedDelta(pt.dynamicBreakdown.newsGeoDelta)}
            </span>
          </div>

          {pt.dynamicBreakdown.headlines.length > 0 && (
            <div className="pt-1.5 mt-1 border-t border-slate-100 dark:border-slate-800 space-y-1">
              {pt.dynamicBreakdown.headlines.slice(0, 2).map((hl, i) => (
                <p key={i} className="text-[10px] text-slate-500 dark:text-slate-400 leading-snug line-clamp-2">
                  <span
                    className={`inline-block w-1.5 h-1.5 rounded-full mr-1 align-middle ${
                      hl.sentiment === 'risk'
                        ? 'bg-rose-500'
                        : hl.sentiment === 'calm'
                        ? 'bg-emerald-500'
                        : 'bg-slate-400'
                    }`}
                  />
                  {hl.title}
                </p>
              ))}
            </div>
          )}
        </div>
      )}

      {pt.returnSource === 'guide' && pt.owned && pt.actualReturnPct !== undefined && (
        <p className="mt-1.5 pt-1.5 border-t border-slate-100 dark:border-slate-800 text-[11px] text-slate-600 dark:text-slate-300 tabular-nums">
          Your actual return:{' '}
          <span className={`font-semibold ${getGainLossColor(pt.actualReturnPct)}`}>
            {formatPct(pt.actualReturnPct)}
          </span>
        </p>
      )}

      {!pt.owned && (
        <p className="mt-1.5 text-[11px] text-slate-500 dark:text-slate-400">
          Not currently held in this selection.
        </p>
      )}

      {pt.clamped && (
        <p className="mt-1 text-[10px] text-amber-600 dark:text-amber-400">
          * Plotted at axis edge so other bubbles stay readable.
        </p>
      )}

      {pt.summary && (
        <p className="mt-1.5 pt-1.5 border-t border-slate-100 dark:border-slate-800 text-[11px] text-slate-500 dark:text-slate-400 leading-snug">
          {pt.summary}
        </p>
      )}
    </div>
  )
}

export default function RiskReturnProfileChart({
  holdings,
  currency,
  portfolioId,
}: Props) {
  const [view, setView] = useState<ChartView>('bubble')
  const [mode, setMode] = useState<BubbleMode>('actual')
  const [granularity, setGranularity] = useState<BubbleGranularity>('assetType')
  const [riskMode, setRiskMode] = useState<RiskRatingMode>('dynamic')
  const [compareTypes, setCompareTypes] = useState<string[]>(['FIXED_INCOME'])
  const [hoveredId, setHoveredId] = useState<string | null>(null)
  const [assessment, setAssessment] = useState<DynamicRiskAssessment | null>(null)
  const [assessmentLoading, setAssessmentLoading] = useState(false)
  const requestIdRef = useRef(0)

  const fetchAssessment = useCallback(
    async (force = false) => {
      if (!portfolioId || holdings.length === 0) {
        setAssessment(null)
        return
      }
      const reqId = ++requestIdRef.current
      setAssessmentLoading(true)
      try {
        const res = await fetch(
          `/api/risk-assessment?portfolioId=${encodeURIComponent(portfolioId)}${
            force ? '&force=1' : ''
          }`
        )
        if (!res.ok || reqId !== requestIdRef.current) return
        const json = await res.json()
        if (json?.data && reqId === requestIdRef.current) {
          setAssessment(json.data as DynamicRiskAssessment)
        }
      } catch (err) {
        if (reqId === requestIdRef.current) {
          console.error('[RiskReturnProfileChart] Risk assessment fetch failed:', err)
        }
      } finally {
        if (reqId === requestIdRef.current) {
          setAssessmentLoading(false)
        }
      }
    },
    [portfolioId, holdings.length]
  )

  useEffect(() => {
    if (!portfolioId || holdings.length === 0) {
      setAssessment(null)
      return
    }
    fetchAssessment(false)
    return () => {
      requestIdRef.current += 1
    }
  }, [portfolioId, holdings.length, fetchAssessment])

  const activeAssessment = riskMode === 'dynamic' ? assessment : null
  const ownedTypeSet = useMemo(() => new Set(holdings.map(h => h.assetType)), [holdings])

  const rawBubblePoints = useMemo(() => {
    if (mode === 'guide') {
      return buildAssetTypeRiskReturnPoints(holdings, 'guide')
    }
    if (granularity === 'holding') {
      return buildHoldingRiskReturnPoints(holdings, activeAssessment)
    }
    return buildAssetTypeRiskReturnPoints(holdings, 'actual', activeAssessment)
  }, [holdings, mode, granularity, activeAssessment])

  const blendedPoint = useMemo(
    () => computeBlendedPortfolioPoint(holdings, mode, activeAssessment),
    [holdings, mode, activeAssessment]
  )

  const yDomain = useMemo(() => {
    const all = blendedPoint ? [...rawBubblePoints, blendedPoint] : rawBubblePoints
    return computeYAxisDomain(all, mode)
  }, [rawBubblePoints, blendedPoint, mode])

  const bubblePoints = useMemo(
    () => layoutBubblePoints(rawBubblePoints, yDomain, blendedPoint ? [blendedPoint] : []),
    [rawBubblePoints, yDomain, blendedPoint]
  )

  const isHoldingView = mode === 'actual' && granularity === 'holding'
  const chartTitle =
    view === 'radar'
      ? '5-Factor Portfolio Profile'
      : mode === 'guide'
      ? 'Risk vs. Return — Asset-Class Guide'
      : isHoldingView
      ? 'Risk vs. Return by Holding'
      : 'Risk vs. Return by Asset Type'

  const quadrantMidY = mode === 'guide' ? 6 : 0

  const radarResult = useMemo(
    () => buildRadarProfileData(holdings, compareTypes, activeAssessment),
    [holdings, compareTypes, activeAssessment]
  )

  const toggleCompareType = (assetType: string) => {
    setCompareTypes(prev => {
      if (prev.includes(assetType)) {
        return prev.filter(t => t !== assetType)
      }
      if (prev.length >= 2) {
        return [prev[1], assetType]
      }
      return [...prev, assetType]
    })
  }

  return (
    <div className="card">
      <div className="card-header flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div>
          <div className="flex items-center gap-2">
            <h2 className="font-semibold text-slate-800 dark:text-slate-200">{chartTitle}</h2>
            <span className="badge bg-indigo-100 text-indigo-700 dark:bg-indigo-900/40 dark:text-indigo-300">
              {view === 'bubble'
                ? mode === 'guide'
                  ? 'Asset-Class Guide'
                  : riskMode === 'dynamic'
                  ? 'Live Dynamic Risk'
                  : 'Static Risk'
                : riskMode === 'dynamic'
                ? 'Live Radar'
                : 'Static Radar'}
            </span>
          </div>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            {view === 'bubble'
              ? mode === 'actual'
                ? riskMode === 'dynamic'
                  ? 'Risk adjusts live from 90D volatility, Macro/VIX, domicile stress & news sentiment; non-market yields fall back to Expected APR.'
                  : 'Static baseline asset-tier risk vs. return; bubble size reflects your portfolio weight.'
                : 'Standardized long-term risk & expected annual return across all 9 asset classes (dashed rings = not currently held).'
              : 'Value-weighted trait profile (1–10 scale) with Capital Safety dynamically adjusted in Live mode.'}
          </p>
        </div>

        {/* View & Data Controls */}
        <div className="flex flex-wrap items-center gap-2">
          {/* Primary View Toggle */}
          <div className="flex bg-slate-100 dark:bg-slate-800 rounded-lg p-0.5">
            <button
              type="button"
              onClick={() => setView('bubble')}
              className={`inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-semibold rounded-md transition-colors ${
                view === 'bubble'
                  ? 'bg-white dark:bg-slate-700 text-blue-600 dark:text-blue-400 shadow-sm'
                  : 'text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200'
              }`}
            >
              <Target className="w-3.5 h-3.5" />
              Risk vs. Return
            </button>
            <button
              type="button"
              onClick={() => setView('radar')}
              className={`inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-semibold rounded-md transition-colors ${
                view === 'radar'
                  ? 'bg-white dark:bg-slate-700 text-blue-600 dark:text-blue-400 shadow-sm'
                  : 'text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200'
              }`}
            >
              <Compass className="w-3.5 h-3.5" />
              5-Factor Radar
            </button>
          </div>

          {(view === 'radar' || mode === 'actual') && portfolioId && (
            <div className="flex bg-slate-100 dark:bg-slate-800 rounded-lg p-0.5">
              <button
                type="button"
                onClick={() => setRiskMode('dynamic')}
                className={`inline-flex items-center gap-1 px-2.5 py-1 text-xs font-semibold rounded-md transition-colors ${
                  riskMode === 'dynamic'
                    ? 'bg-white dark:bg-slate-700 text-emerald-600 dark:text-emerald-400 shadow-sm'
                    : 'text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200'
                }`}
              >
                <Activity className="w-3 h-3" />
                Dynamic
              </button>
              <button
                type="button"
                onClick={() => setRiskMode('static')}
                className={`px-2.5 py-1 text-xs font-semibold rounded-md transition-colors ${
                  riskMode === 'static'
                    ? 'bg-white dark:bg-slate-700 text-slate-900 dark:text-white shadow-sm'
                    : 'text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200'
                }`}
              >
                Static
              </button>
            </div>
          )}

          {view === 'bubble' && (
            <>
              <div className="flex bg-slate-100 dark:bg-slate-800 rounded-lg p-0.5">
                <button
                  type="button"
                  onClick={() => setMode('actual')}
                  className={`px-2.5 py-1 text-xs font-semibold rounded-md transition-colors ${
                    mode === 'actual'
                      ? 'bg-white dark:bg-slate-700 text-slate-900 dark:text-white shadow-sm'
                      : 'text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200'
                  }`}
                >
                  My Actual Return
                </button>
                <button
                  type="button"
                  onClick={() => setMode('guide')}
                  className={`px-2.5 py-1 text-xs font-semibold rounded-md transition-colors ${
                    mode === 'guide'
                      ? 'bg-white dark:bg-slate-700 text-slate-900 dark:text-white shadow-sm'
                      : 'text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200'
                  }`}
                >
                  Asset-Class Guide
                </button>
              </div>

              {mode === 'actual' && (
                <div className="flex bg-slate-100 dark:bg-slate-800 rounded-lg p-0.5">
                  <button
                    type="button"
                    onClick={() => setGranularity('assetType')}
                    className={`px-2.5 py-1 text-xs font-semibold rounded-md transition-colors ${
                      granularity === 'assetType'
                        ? 'bg-white dark:bg-slate-700 text-slate-900 dark:text-white shadow-sm'
                        : 'text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200'
                    }`}
                  >
                    By Asset Type
                  </button>
                  <button
                    type="button"
                    onClick={() => setGranularity('holding')}
                    className={`inline-flex items-center gap-1 px-2.5 py-1 text-xs font-semibold rounded-md transition-colors ${
                      granularity === 'holding'
                        ? 'bg-white dark:bg-slate-700 text-slate-900 dark:text-white shadow-sm'
                        : 'text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200'
                    }`}
                  >
                    <Layers className="w-3 h-3" />
                    By Holding
                  </button>
                </div>
              )}
            </>
          )}
        </div>
      </div>

      {/* Live Risk Climate Strip (Dynamic mode) */}
      {riskMode === 'dynamic' &&
        (view === 'radar' || mode === 'actual') &&
        portfolioId &&
        holdings.length > 0 && (
          <div className="px-5 py-2.5 border-b border-slate-100 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/40 flex flex-wrap items-center justify-between gap-2 text-xs">
            {assessment ? (
              <>
                <div className="flex flex-wrap items-center gap-2">
                  <span className="inline-flex items-center gap-1 font-semibold text-slate-700 dark:text-slate-200">
                    <Activity className="w-3.5 h-3.5 text-blue-500" />
                    Macro: {assessment.macroRegime.label}
                  </span>
                  {assessment.macroRegime.vix != null && (
                    <span className="px-2 py-0.5 rounded-md bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 font-medium text-slate-600 dark:text-slate-300 tabular-nums">
                      VIX {assessment.macroRegime.vix.toFixed(1)}
                    </span>
                  )}
                  <span
                    className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md font-semibold ${
                      GEO_BADGE_STYLES[assessment.macroRegime.geopoliticalLevel]
                    }`}
                  >
                    <Globe className="w-3 h-3" />
                    Geo & News: {assessment.macroRegime.geopoliticalLevel}
                  </span>
                  <span className="text-[11px] text-slate-400 hidden sm:inline">
                    {assessment.scoringEngine === 'hybrid-ai'
                      ? 'Quant + AI Hybrid'
                      : 'Quant + News Lexicon'}
                  </span>
                </div>
                <div className="flex items-center gap-2">
                  <span className="text-[11px] text-slate-400">
                    {new Date(assessment.generatedAt).toLocaleTimeString([], {
                      hour: '2-digit',
                      minute: '2-digit',
                    })}
                  </span>
                  <button
                    type="button"
                    onClick={() => fetchAssessment(true)}
                    disabled={assessmentLoading}
                    className="inline-flex items-center gap-1 px-2 py-1 rounded-md bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-[11px] font-semibold text-slate-600 dark:text-slate-300 hover:border-slate-300 disabled:opacity-50"
                  >
                    <RefreshCw className={`w-3 h-3 ${assessmentLoading ? 'animate-spin' : ''}`} />
                    Refresh
                  </button>
                </div>
              </>
            ) : (
              <div className="flex items-center gap-2 text-slate-500 dark:text-slate-400">
                <RefreshCw className={`w-3.5 h-3.5 ${assessmentLoading ? 'animate-spin text-blue-500' : ''}`} />
                <span>
                  {assessmentLoading
                    ? 'Assessing live volatility, macro stress & geopolitical headlines...'
                    : 'Live dynamic risk unavailable — showing static baseline ratings.'}
                </span>
              </div>
            )}
          </div>
        )}

      <div className="card-body">
        {view === 'bubble' ? (
          holdings.length === 0 && mode === 'actual' ? (
            <div className="flex flex-col items-center justify-center h-[320px] gap-3 text-center">
              <p className="text-sm text-slate-500 dark:text-slate-400">
                Add holdings to plot your actual risk vs. return, or switch to the Asset-Class Guide.
              </p>
              <button type="button" onClick={() => setMode('guide')} className="btn-secondary text-xs">
                View Asset-Class Guide
              </button>
            </div>
          ) : (
            <>
              <div className="h-[360px] w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <ScatterChart margin={{ top: 24, right: 24, bottom: 16, left: 6 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.2)" />

                    {/* 4 Quadrant Shading Zones */}
                    <ReferenceArea
                      x1={0.5}
                      x2={3}
                      y1={quadrantMidY}
                      y2={yDomain[1]}
                      fill="rgba(16, 185, 129, 0.06)"
                      ifOverflow="hidden"
                      label={{
                        value: 'Sweet Spot',
                        position: 'insideTopLeft',
                        fill: '#10b981',
                        fontSize: 10,
                        fontWeight: 600,
                      }}
                    />
                    <ReferenceArea
                      x1={3}
                      x2={5.5}
                      y1={quadrantMidY}
                      y2={yDomain[1]}
                      fill="rgba(59, 130, 246, 0.05)"
                      ifOverflow="hidden"
                      label={{
                        value: 'High-Risk Growth',
                        position: 'insideTopRight',
                        fill: '#3b82f6',
                        fontSize: 10,
                        fontWeight: 600,
                      }}
                    />
                    <ReferenceArea
                      x1={0.5}
                      x2={3}
                      y1={yDomain[0]}
                      y2={quadrantMidY}
                      fill="rgba(148, 163, 184, 0.05)"
                      ifOverflow="hidden"
                      label={{
                        value: 'Defensive / Parking',
                        position: 'insideBottomLeft',
                        fill: '#64748b',
                        fontSize: 10,
                        fontWeight: 600,
                      }}
                    />
                    <ReferenceArea
                      x1={3}
                      x2={5.5}
                      y1={yDomain[0]}
                      y2={quadrantMidY}
                      fill="rgba(244, 63, 94, 0.05)"
                      ifOverflow="hidden"
                      label={{
                        value: 'Review Zone',
                        position: 'insideBottomRight',
                        fill: '#f43f5e',
                        fontSize: 10,
                        fontWeight: 600,
                      }}
                    />

                    <ReferenceLine x={3} stroke="rgba(148,163,184,0.45)" strokeDasharray="4 4" />
                    <ReferenceLine y={0} stroke="rgba(148,163,184,0.55)" />

                    <XAxis
                      type="number"
                      dataKey="plotRisk"
                      name="Risk Level"
                      domain={[0.5, 5.5]}
                      ticks={[1, 2, 3, 4, 5]}
                      tickFormatter={v => RISK_AXIS_LABELS[v] ?? String(v)}
                      tick={{ fontSize: 11, fill: '#94a3b8' }}
                      stroke="rgba(148,163,184,0.3)"
                    />
                    <YAxis
                      type="number"
                      dataKey="displayReturnPct"
                      name="Return"
                      domain={yDomain}
                      tickFormatter={v => `${v > 0 ? '+' : ''}${v}%`}
                      tick={{ fontSize: 11, fill: '#94a3b8' }}
                      stroke="rgba(148,163,184,0.3)"
                      width={54}
                    />
                    <ZAxis type="number" dataKey="bubbleSize" range={isHoldingView ? [130, 1150] : [160, 1450]} name="Weight" />

                    <Tooltip
                      cursor={{ strokeDasharray: '3 3', stroke: 'rgba(148,163,184,0.5)' }}
                      content={<BubbleTooltip currency={currency} />}
                    />

                    <Scatter
                      name={isHoldingView ? 'Holdings' : 'Asset Types'}
                      data={bubblePoints}
                      isAnimationActive={false}
                      shape={(shapeProps: any) => (
                        <BubbleShape
                          cx={shapeProps.cx}
                          cy={shapeProps.cy}
                          size={shapeProps.size}
                          payload={shapeProps.payload}
                          hoveredId={hoveredId}
                          onHover={setHoveredId}
                          isHoldingView={isHoldingView}
                        />
                      )}
                    />
                    {blendedPoint && (
                      <Scatter
                        name="My Portfolio"
                        data={[blendedPoint]}
                        isAnimationActive={false}
                        shape={(shapeProps: any) => (
                          <PortfolioDiamondShape
                            cx={shapeProps.cx}
                            cy={shapeProps.cy}
                            payload={shapeProps.payload}
                            dimmed={hoveredId !== null}
                          />
                        )}
                      />
                    )}
                  </ScatterChart>
                </ResponsiveContainer>
              </div>

              {/* Interactive Holdings Spotlight Strip (in By Holding view) */}
              {isHoldingView && bubblePoints.length > 0 && (
                <div className="mt-3 pt-3 border-t border-slate-100 dark:border-slate-800">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="text-[11px] font-medium text-slate-400 mr-1">
                      Hover to highlight:
                    </span>
                    {bubblePoints.map(pt => {
                      const active = hoveredId === pt.id
                      return (
                        <button
                          key={pt.id}
                          type="button"
                          onMouseEnter={() => setHoveredId(pt.id)}
                          onMouseLeave={() => setHoveredId(null)}
                          onFocus={() => setHoveredId(pt.id)}
                          onBlur={() => setHoveredId(null)}
                          className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded-md text-[11px] font-medium border transition-colors ${
                            active
                              ? 'bg-slate-900 text-white border-slate-900 dark:bg-white dark:text-slate-900 dark:border-white shadow-sm'
                              : 'bg-slate-50 dark:bg-slate-800/70 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:border-slate-300'
                          }`}
                        >
                          <span
                            className="w-2 h-2 rounded-full shrink-0"
                            style={{ backgroundColor: pt.color }}
                          />
                          <span>{pt.label}</span>
                          <span
                            className={`tabular-nums ${
                              active ? 'opacity-85' : getGainLossColor(pt.returnPct)
                            }`}
                          >
                            {formatPct(pt.returnPct, 1)}
                          </span>
                        </button>
                      )
                    })}
                  </div>
                </div>
              )}

              {/* Compact Footer Legend */}
              <div className="mt-3 pt-3 border-t border-slate-100 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500 dark:text-slate-400">
                <div className="flex flex-wrap items-center gap-4">
                  <span className="inline-flex items-center gap-1.5">
                    <span className="w-3 h-3 rounded-full bg-blue-500/70 border border-blue-500 inline-block" />
                    Bubble size = portfolio weight (%)
                  </span>
                  {blendedPoint && (
                    <span className="inline-flex items-center gap-1.5 font-medium text-indigo-600 dark:text-indigo-400">
                      ◆ My Portfolio ({blendedPoint.risk.toFixed(1)} Risk · {formatPct(blendedPoint.returnPct)})
                    </span>
                  )}
                  {mode === 'guide' && (
                    <span className="inline-flex items-center gap-1.5">
                      <span className="w-3 h-3 rounded-full border border-dashed border-slate-400 inline-block" />
                      Dashed ring = unowned asset class
                    </span>
                  )}
                </div>
                <span className="text-[11px] text-slate-400">
                  Hover any point for full metrics & asset role
                </span>
              </div>
            </>
          )
        ) : (
          <div className="space-y-4">
            {/* Asset Type Comparison Chips */}
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="text-xs font-medium text-slate-500 dark:text-slate-400 mr-1">
                Compare up to 2 asset types:
              </span>
              {ASSET_TYPES.map(assetType => {
                const profile = ASSET_TYPE_PROFILES[assetType]
                const active = compareTypes.includes(assetType)
                const owned = ownedTypeSet.has(assetType)
                return (
                  <button
                    key={assetType}
                    type="button"
                    onClick={() => toggleCompareType(assetType)}
                    className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-semibold border transition-colors ${
                      active
                        ? 'text-white border-transparent shadow-sm'
                        : 'bg-slate-50 dark:bg-slate-800/80 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:border-slate-300'
                    }`}
                    style={active ? { backgroundColor: profile.color } : undefined}
                  >
                    <span
                      className="w-2 h-2 rounded-full"
                      style={{ backgroundColor: active ? '#ffffff' : profile.color }}
                    />
                    {profile.label}
                    {owned && (
                      <span
                        title="Owned in your portfolio"
                        className={`text-[10px] ${active ? 'text-white/80' : 'text-emerald-600 dark:text-emerald-400'}`}
                      >
                        •
                      </span>
                    )}
                  </button>
                )
              })}
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-center">
              {/* Radar Polygon */}
              <div className="lg:col-span-7 h-[330px]">
                <ResponsiveContainer width="100%" height="100%">
                  <RadarChart cx="50%" cy="50%" outerRadius="74%" data={radarResult.data}>
                    <PolarGrid stroke="rgba(148,163,184,0.28)" />
                    <PolarAngleAxis
                      dataKey="shortFactor"
                      tick={{ fontSize: 12, fontWeight: 600, fill: '#94a3b8' }}
                    />
                    <PolarRadiusAxis
                      angle={90}
                      domain={[0, 10]}
                      tickCount={6}
                      tick={{ fontSize: 10, fill: '#94a3b8' }}
                    />
                    <Tooltip
                      content={({ active, payload }) => {
                        if (!active || !payload || payload.length === 0) return null
                        const datum = payload[0]?.payload as { factor: string }
                        return (
                          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl shadow-xl px-3 py-2 text-xs outline-none">
                            <p className="font-bold text-slate-900 dark:text-white mb-1">{datum.factor}</p>
                            {payload.map(entry => (
                              <p
                                key={String(entry.dataKey)}
                                className="flex items-center justify-between gap-4 tabular-nums"
                              >
                                <span style={{ color: entry.color }} className="font-semibold">
                                  {entry.name}
                                </span>
                                <span className="font-bold text-slate-900 dark:text-slate-100">
                                  {Number(entry.value).toFixed(1)} / 10
                                </span>
                              </p>
                            ))}
                          </div>
                        )
                      }}
                    />
                    {holdings.length > 0 && (
                      <Radar
                        name="My Portfolio"
                        dataKey="portfolio"
                        stroke="#3b82f6"
                        fill="#3b82f6"
                        fillOpacity={0.28}
                        strokeWidth={2.5}
                      />
                    )}
                    {compareTypes.map(type => {
                      const profile = ASSET_TYPE_PROFILES[type]
                      if (!profile) return null
                      return (
                        <Radar
                          key={type}
                          name={profile.label}
                          dataKey={type}
                          stroke={profile.color}
                          fill={profile.color}
                          fillOpacity={0.1}
                          strokeWidth={2}
                          strokeDasharray="4 3"
                        />
                      )
                    })}
                  </RadarChart>
                </ResponsiveContainer>
              </div>

              {/* 5-Factor Score Breakdown */}
              <div className="lg:col-span-5 space-y-3">
                {holdings.length > 0 ? (
                  <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-100 dark:border-slate-800 text-xs">
                    <p className="font-semibold text-slate-800 dark:text-slate-200">
                      Strongest trait:{' '}
                      <span className="text-emerald-600 dark:text-emerald-400">
                        {radarResult.strongest}
                      </span>
                    </p>
                    <p className="text-slate-500 dark:text-slate-400 mt-0.5">
                      Lowest exposure:{' '}
                      <span className="font-medium text-amber-600 dark:text-amber-400">
                        {radarResult.weakest}
                      </span>
                    </p>
                  </div>
                ) : (
                  <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-100 dark:border-slate-800 text-xs text-slate-500 dark:text-slate-400">
                    Add holdings to overlay your portfolio&apos;s weighted 5-factor profile against these asset benchmarks.
                  </div>
                )}

                <div className="space-y-2.5">
                  {RADAR_FACTOR_META.map(meta => {
                    const score = radarResult.portfolioScores[meta.key]
                    return (
                      <div key={meta.key}>
                        <div className="flex items-center justify-between text-xs mb-1">
                          <div>
                            <span className="font-semibold text-slate-700 dark:text-slate-200">
                              {meta.label}
                            </span>
                            {meta.key === 'safety' &&
                              riskMode === 'dynamic' &&
                              Math.abs(radarResult.safetyDelta) >= 0.1 && (
                                <span
                                  className={`ml-1.5 text-[11px] font-semibold tabular-nums ${
                                    radarResult.safetyDelta < 0
                                      ? 'text-amber-600 dark:text-amber-400'
                                      : 'text-emerald-600 dark:text-emerald-400'
                                  }`}
                                >
                                  ({radarResult.safetyDelta > 0 ? '+' : ''}
                                  {radarResult.safetyDelta.toFixed(1)} live)
                                </span>
                              )}
                            <span className="text-[11px] text-slate-400 ml-1.5 hidden sm:inline">
                              — {meta.description}
                            </span>
                          </div>
                          <span className="font-bold text-slate-900 dark:text-white tabular-nums shrink-0 ml-2">
                            {holdings.length > 0 ? `${score.toFixed(1)} / 10` : '—'}
                          </span>
                        </div>
                        <div className="h-2 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                          <div
                            className="h-full rounded-full bg-blue-500 transition-all duration-300"
                            style={{ width: `${Math.min(100, Math.max(0, score * 10))}%` }}
                          />
                        </div>
                      </div>
                    )
                  })}
                </div>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  )
}
