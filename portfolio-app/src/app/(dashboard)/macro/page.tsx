'use client'

import { useCallback, useEffect, useState } from 'react'
import { Globe, RefreshCw, AlertTriangle, Activity, Landmark, Layers, Compass } from 'lucide-react'
import type { Currency, MacroSeriesMetric, MacroSnapshot, Portfolio, PortfolioAnalytics } from '@/types'
import { CURRENCIES, formatPct, getGainLossColor } from '@/lib/utils'
import PortfolioSelector from '@/components/PortfolioSelector'
import MacroRegimeBanner from '@/components/macro/MacroRegimeBanner'
import MacroLineChart from '@/components/macro/MacroCharts'
import HowToReadTip from '@/components/macro/HowToReadTip'
import SectorSentimentSection from '@/components/macro/SectorSentimentSection'

type SectionTab = 'all' | 'stress' | 'bonds' | 'sectors' | 'regional'

const STATUS_BADGE: Record<MacroSeriesMetric['status'], string> = {
  calm: 'bg-emerald-100 text-emerald-700 dark:bg-emerald-900/40 dark:text-emerald-300',
  normal: 'bg-blue-100 text-blue-700 dark:bg-blue-900/40 dark:text-blue-300',
  caution: 'bg-amber-100 text-amber-800 dark:bg-amber-900/40 dark:text-amber-300',
  stress: 'bg-rose-100 text-rose-700 dark:bg-rose-900/40 dark:text-rose-300',
}

function formatMetricVal(m: MacroSeriesMetric): string {
  if (m.current == null) return 'N/A'
  if (m.unit === '%') return `${m.current.toFixed(2)}%`
  return m.current.toFixed(2)
}

function MetricCard({
  metric,
  color,
  thresholds,
  guide,
}: {
  metric: MacroSeriesMetric
  color: string
  thresholds?: { y: number; label: string; color: string }[]
  guide: { what: string; zones: string; action: string }
}) {
  return (
    <div className="card">
      <div className="card-header flex items-start justify-between gap-2">
        <div className="min-w-0">
          <h3 className="font-semibold text-sm text-slate-900 dark:text-white truncate">
            {metric.label}
          </h3>
          <div className="flex items-baseline gap-2 mt-1">
            <span className="text-xl font-black text-slate-900 dark:text-white tabular-nums">
              {formatMetricVal(metric)}
            </span>
            {metric.prevChange != null && (
              <span className="text-xs font-mono text-slate-500 dark:text-slate-400">
                ({metric.prevChange >= 0 ? '+' : ''}
                {metric.prevChange.toFixed(2)}
                {metric.unit === '%' ? '%' : ''})
              </span>
            )}
          </div>
        </div>
        <span className={`badge shrink-0 ${STATUS_BADGE[metric.status]}`}>
          {metric.statusLabel}
        </span>
      </div>
      <div className="card-body">
        <MacroLineChart
          series={metric.series}
          primaryLabel={metric.label}
          unit={metric.unit}
          color={color}
          thresholds={thresholds}
          height={200}
        />
        <p className="text-xs text-slate-600 dark:text-slate-300 mt-2 leading-relaxed">
          {metric.summary}
        </p>
        <HowToReadTip what={guide.what} zones={guide.zones} action={guide.action} />
      </div>
    </div>
  )
}

export default function MacroPage() {
  const [range, setRange] = useState<'3M' | '1Y'>('3M')
  const [activeTab, setActiveTab] = useState<SectionTab>('all')
  const [macro, setMacro] = useState<MacroSnapshot | null>(null)
  const [macroLoading, setMacroLoading] = useState(true)
  const [refreshing, setRefreshing] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const [portfolios, setPortfolios] = useState<Portfolio[]>([])
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [displayCurrency, setDisplayCurrency] = useState<Currency>('USD')
  const [analytics, setAnalytics] = useState<PortfolioAnalytics | null>(null)

  useEffect(() => {
    fetch('/api/portfolios')
      .then(r => (r.ok ? r.json() : null))
      .then(json => {
        const list: Portfolio[] = json?.data ?? []
        setPortfolios(list)
        if (list.length > 1) {
          setSelectedId('all')
          setDisplayCurrency(list[0].baseCurrency)
        } else if (list[0]) {
          setSelectedId(list[0].id)
          setDisplayCurrency(list[0].baseCurrency)
        }
      })
      .catch(() => {})
  }, [])

  const loadMacro = useCallback(
    async (forceRefresh = false) => {
      if (forceRefresh) setRefreshing(true)
      else setMacroLoading(true)
      setError(null)
      try {
        const res = await fetch(`/api/macro?range=${range}${forceRefresh ? '&refresh=1' : ''}`)
        const json = await res.json()
        if (!res.ok) throw new Error(json.error ?? 'Failed to load macro data')
        setMacro(json.data)
      } catch (err: any) {
        setError(err.message ?? 'Failed to load macro data')
      } finally {
        setMacroLoading(false)
        setRefreshing(false)
      }
    },
    [range]
  )

  useEffect(() => {
    loadMacro(false)
  }, [loadMacro])

  useEffect(() => {
    if (!selectedId) {
      setAnalytics(null)
      return
    }
    const params = new URLSearchParams({ range: '1M' })
    if (selectedId === 'all') params.set('baseCurrency', displayCurrency)
    fetch(`/api/analytics/${selectedId}?${params.toString()}`)
      .then(r => (r.ok ? r.json() : null))
      .then(json => setAnalytics(json?.data ?? null))
      .catch(() => {})
  }, [selectedId, displayCurrency])

  const selectedPortfolio = portfolios.find(p => p.id === selectedId)
  const activeCurrency =
    selectedId === 'all' ? displayCurrency : selectedPortfolio?.baseCurrency ?? 'USD'

  const showStress = activeTab === 'all' || activeTab === 'stress'
  const showBonds = activeTab === 'all' || activeTab === 'bonds'
  const showSectors = activeTab === 'all' || activeTab === 'sectors'
  const showRegional = activeTab === 'all' || activeTab === 'regional'

  return (
    <div className="space-y-6 animate-fade-in pb-16">
      {/* Header */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <div className="w-12 h-12 rounded-xl bg-blue-100 text-blue-600 dark:bg-blue-900/40 dark:text-blue-300 flex items-center justify-center shrink-0">
            <Globe className="w-6 h-6" />
          </div>
          <div>
            <h1 className="text-2xl font-bold text-slate-900 dark:text-white">Macro Radar</h1>
            <p className="text-sm text-slate-500 dark:text-slate-400">
              4-pillar macro dashboard to assess volatility, US bond safety, sector sentiment, and portfolio positioning
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {portfolios.length > 0 && (
            <PortfolioSelector
              portfolios={portfolios}
              selectedId={selectedId}
              onChange={setSelectedId}
              includeAllOption
            />
          )}
          {selectedId === 'all' && (
            <select
              className="input w-auto bg-white dark:bg-slate-900 font-medium"
              value={displayCurrency}
              onChange={e => setDisplayCurrency(e.target.value as Currency)}
              aria-label="Macro comparison display currency"
            >
              {CURRENCIES.map(c => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
          )}
          <div className="flex rounded-xl bg-slate-100 dark:bg-slate-800 p-1">
            {(['3M', '1Y'] as const).map(tf => (
              <button
                key={tf}
                type="button"
                onClick={() => setRange(tf)}
                className={`px-3 py-1.5 text-xs font-bold rounded-lg transition-colors ${
                  range === tf
                    ? 'bg-white dark:bg-slate-700 text-blue-600 dark:text-blue-400 shadow-sm'
                    : 'text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200'
                }`}
              >
                {tf}
              </button>
            ))}
          </div>
          <button
            type="button"
            onClick={() => loadMacro(true)}
            disabled={refreshing}
            className="btn-secondary text-xs"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${refreshing ? 'animate-spin' : ''}`} />
            Refresh
          </button>
        </div>
      </div>

      {/* Pillar Quick Filter */}
      <div className="flex flex-wrap gap-2">
        {(
          [
            { id: 'all', label: 'All 4 Pillars', icon: Compass },
            { id: 'stress', label: '1. Volatility & Stress', icon: Activity },
            { id: 'bonds', label: '2. US Bonds & Credit', icon: Landmark },
            { id: 'sectors', label: '3. Sector Sentiment', icon: Layers },
            { id: 'regional', label: '4. Asia & USD Pulse', icon: Globe },
          ] as const
        ).map(tab => {
          const Icon = tab.icon
          const active = activeTab === tab.id
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveTab(tab.id)}
              className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-bold border transition-colors ${
                active
                  ? 'bg-blue-600 text-white border-blue-600 shadow-sm'
                  : 'bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-800 hover:border-slate-300 dark:hover:border-slate-700'
              }`}
            >
              <Icon className="w-3.5 h-3.5" />
              {tab.label}
            </button>
          )
        })}
      </div>

      {error && (
        <div className="p-4 rounded-xl bg-rose-50 dark:bg-rose-950/30 border border-rose-200 dark:border-rose-800 text-rose-700 dark:text-rose-300 text-sm flex items-center gap-2">
          <AlertTriangle className="w-4 h-4 shrink-0" />
          {error}
        </div>
      )}

      {macroLoading && !macro ? (
        <div className="space-y-4 animate-pulse">
          <div className="card h-56 bg-slate-100 dark:bg-slate-800" />
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
            <div className="card h-72 bg-slate-100 dark:bg-slate-800" />
            <div className="card h-72 bg-slate-100 dark:bg-slate-800" />
            <div className="card h-72 bg-slate-100 dark:bg-slate-800" />
          </div>
        </div>
      ) : macro ? (
        <>
          {macro.warnings.length > 0 && (
            <div className="p-3 rounded-xl bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800 text-amber-800 dark:text-amber-300 text-xs flex items-start gap-2">
              <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>
                Some upstream feeds were temporarily unavailable ({macro.warnings.slice(0, 4).join(', ')}
                {macro.warnings.length > 4 ? ` +${macro.warnings.length - 4} more` : ''}). Remaining indicators are scored dynamically.
              </span>
            </div>
          )}

          {/* Composite Regime Banner + Portfolio Comparison + AI Commentary */}
          <MacroRegimeBanner
            macro={macro}
            portfolioId={selectedId}
            portfolioAnalytics={analytics}
            baseCurrency={activeCurrency}
          />

          {/* Pillar 1: Market Fear & Stress */}
          {showStress && (
            <section className="space-y-3">
              <div>
                <h2 className="text-lg font-bold text-slate-900 dark:text-white">
                  Pillar 1 · Market Fear & Stress
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Is the stock or bond market calm, cautious, or panicking?
                </p>
              </div>
              <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
                <MetricCard
                  metric={macro.stress.vix}
                  color="#ef4444"
                  thresholds={[
                    { y: 20, label: 'Caution (20)', color: '#f59e0b' },
                    { y: 30, label: 'Fear (30)', color: '#ef4444' },
                  ]}
                  guide={{
                    what: 'Expected 30-day volatility of the S&P 500 ("Wall Street fear gauge").',
                    zones: '< 15 calm/complacent · 15–20 normal · 20–30 elevated caution · > 30 fear/panic.',
                    action: 'Avoid chasing leveraged positions below 14. Extreme spikes (> 30) often mark gradual buying opportunities if credit spreads remain calm.',
                  }}
                />
                <MetricCard
                  metric={macro.stress.move}
                  color="#8b5cf6"
                  thresholds={[
                    { y: 90, label: 'Calm (90)', color: '#10b981' },
                    { y: 120, label: 'Stress (120)', color: '#ef4444' },
                  ]}
                  guide={{
                    what: 'Implied volatility of US Treasury yields — essentially the "VIX for US bonds".',
                    zones: '< 90 calm · 90–120 moderate Fed/rate uncertainty · > 120 bond market stress.',
                    action: 'When MOVE is above 120, long-term bonds (TLT) swing wildly. Short-term T-Bills, money market, or time deposits are steadier.',
                  }}
                />
                <MetricCard
                  metric={macro.stress.financialStress}
                  color="#06b6d4"
                  thresholds={[
                    { y: 0, label: 'Avg (0)', color: '#94a3b8' },
                    { y: 1, label: 'Stress (+1)', color: '#ef4444' },
                  ]}
                  guide={{
                    what: 'St. Louis Fed weekly composite measuring banking, funding, and credit stress across US markets.',
                    zones: '< 0 calmer than historical average · 0 to +1 normal · > +1 systemic liquidity stress.',
                    action: 'Confirms whether an equity dip is normal noise (< 0) or real plumbing stress (> 1) requiring extra cash buffers.',
                  }}
                />
              </div>
            </section>
          )}

          {/* Pillar 2: US Bonds, Rates & Credit Safety */}
          {showBonds && (
            <section className="space-y-3">
              <div>
                <h2 className="text-lg font-bold text-slate-900 dark:text-white">
                  Pillar 2 · US Bonds, Rates & Credit Safety
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Real-time bond market safety gauges (official Federal Reserve FRED data)
                </p>
              </div>
              <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
                {/* 10Y vs 2Y Dual Chart */}
                <div className="card">
                  <div className="card-header flex items-start justify-between gap-2">
                    <div>
                      <h3 className="font-semibold text-sm text-slate-900 dark:text-white">
                        US 10Y vs. 2Y Treasury Yields
                      </h3>
                      <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 tabular-nums">
                        10Y:{' '}
                        <span className="font-bold text-slate-900 dark:text-white">
                          {formatMetricVal(macro.bonds.yield10Y)}
                        </span>{' '}
                        · 2Y:{' '}
                        <span className="font-bold text-slate-900 dark:text-white">
                          {formatMetricVal(macro.bonds.yield2Y)}
                        </span>
                      </p>
                    </div>
                    <span className={`badge ${STATUS_BADGE[macro.bonds.yield10Y.status]}`}>
                      {macro.bonds.yield10Y.statusLabel}
                    </span>
                  </div>
                  <div className="card-body">
                    <MacroLineChart
                      series={macro.bonds.yield10Y.series}
                      primaryLabel="10Y Yield"
                      unit="%"
                      color="#3b82f6"
                      secondarySeries={macro.bonds.yield2Y.series}
                      secondaryLabel="2Y Yield"
                      secondaryColor="#f59e0b"
                      height={200}
                    />
                    <p className="text-xs text-slate-600 dark:text-slate-300 mt-2 leading-relaxed">
                      {macro.bonds.yield10Y.summary}
                    </p>
                    <HowToReadTip
                      what="2Y tracks near-term Fed policy rates; 10Y reflects long-term growth, inflation, and the risk-free hurdle rate."
                      zones="Rapidly rising 10Y yields (> 4.5%) pressure high-valuation growth/tech stocks. Falling yields boost bond prices."
                      action="Compare 2Y/10Y yields against your time deposits or bond ETF yields before locking in maturity dates."
                    />
                  </div>
                </div>

                <MetricCard
                  metric={macro.bonds.yieldCurve}
                  color="#10b981"
                  thresholds={[{ y: 0, label: 'Inversion (0%)', color: '#f59e0b' }]}
                  guide={{
                    what: '10-Year yield minus 2-Year yield (T10Y2Y). Shows whether locking money long-term pays more than short-term.',
                    zones: '< 0% inverted (tight Fed policy) · Steepening back above 0% after inversion often signals growth slowing & upcoming rate cuts.',
                    action: 'When inverted, short-term T-Bills/cash pay well with low duration risk; when steepening into rate cuts, intermediate Treasuries gain appeal.',
                  }}
                />

                <MetricCard
                  metric={macro.bonds.highYieldSpread}
                  color="#f43f5e"
                  thresholds={[
                    { y: 3.5, label: 'Watch (3.5%)', color: '#f59e0b' },
                    { y: 5.0, label: 'Stress (5.0%)', color: '#ef4444' },
                  ]}
                  guide={{
                    what: 'Extra yield risky corporate junk bonds must pay over US Treasuries — the #1 real-time credit safety alarm.',
                    zones: '< 3.5% healthy · 3.5%–5.0% tightening · > 5.0% credit stress / recession warning.',
                    action: 'If HY spreads surge above 4.5–5%, avoid speculative high-debt stocks and favor quality companies, Treasuries, or cash.',
                  }}
                />
              </div>
            </section>
          )}

          {/* Pillar 3: US Equities & 12-Sector Sentiment */}
          {showSectors && (
            <section className="space-y-3">
              <div>
                <h2 className="text-lg font-bold text-slate-900 dark:text-white">
                  Pillar 3 · Industry & Sector Sentiment
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Where is institutional capital rotating, and which industries are overheated or cooling?
                </p>
              </div>
              <SectorSentimentSection
                sectors={macro.sectors}
                offensiveDefensiveRatio={macro.offensiveDefensiveRatio}
              />
            </section>
          )}

          {/* Pillar 4: Asia / Greater China & USD Liquidity */}
          {showRegional && (
            <section className="space-y-3">
              <div>
                <h2 className="text-lg font-bold text-slate-900 dark:text-white">
                  Pillar 4 · Asia / Greater China & USD Liquidity
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Regional equity momentum alongside US Dollar strength (DXY)
                </p>
              </div>

              <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                <MetricCard
                  metric={macro.dxy}
                  color="#0ea5e9"
                  thresholds={[{ y: 100, label: '100 Pivot', color: '#94a3b8' }]}
                  guide={{
                    what: 'US Dollar Index (DXY) measures USD strength against major global currencies.',
                    zones: '> 106 tightens global liquidity (headwind for HK/Asia stocks & gold) · < 99 softer dollar (tailwind for non-USD assets).',
                    action: 'Useful for timing gradual currency conversions across USD, HKD, TWD, and CNY holdings.',
                  }}
                />

                <div className="card overflow-hidden">
                  <div className="card-header">
                    <h3 className="font-semibold text-sm text-slate-900 dark:text-white">
                      Regional Equities Momentum (US vs. HK / Taiwan / China)
                    </h3>
                    <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                      Cross-market trend check for multi-currency family portfolios
                    </p>
                  </div>
                  <div className="overflow-x-auto">
                    <table className="table">
                      <thead>
                        <tr>
                          <th className="text-left">Market</th>
                          <th className="text-right">1M</th>
                          <th className="text-right">3M</th>
                          <th className="text-right">vs 50D MA</th>
                        </tr>
                      </thead>
                      <tbody>
                        {macro.regional.map(r => (
                          <tr key={r.ticker}>
                            <td>
                              <p className="font-semibold text-sm text-slate-900 dark:text-white">
                                {r.region}
                              </p>
                              <p className="text-xs text-slate-500 dark:text-slate-400 font-mono">
                                {r.ticker} · {r.name}
                              </p>
                            </td>
                            <td className={`text-right font-mono text-sm ${getGainLossColor(r.return1M)}`}>
                              {formatPct(r.return1M)}
                            </td>
                            <td className={`text-right font-mono text-sm ${getGainLossColor(r.return3M)}`}>
                              {formatPct(r.return3M)}
                            </td>
                            <td className={`text-right font-mono text-sm ${getGainLossColor(r.pctVsSma50)}`}>
                              {formatPct(r.pctVsSma50)}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              </div>
            </section>
          )}

          <p className="text-[11px] text-slate-500 dark:text-slate-400 text-center pt-2">
            Data sourced from St. Louis Fed (FRED) & Yahoo Finance (updated {new Date(macro.fetchedAt).toLocaleString()}). Macro Radar is for educational portfolio planning only — use gradual rebalancing via Strategy Lab rather than short-term market timing.
          </p>
        </>
      ) : null}
    </div>
  )
}
