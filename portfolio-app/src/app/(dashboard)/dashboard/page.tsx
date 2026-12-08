'use client'
// src/app/(dashboard)/dashboard/page.tsx
import { useCallback, useEffect, useState } from 'react'
import {
  AlertTriangle,
  Briefcase,
  DollarSign,
  PieChart,
  RefreshCw,
  TrendingDown,
  TrendingUp,
} from 'lucide-react'
import { formatCurrency, formatPct, getGainLossColor, CURRENCIES } from '@/lib/utils'
import AllocationChart from '@/components/charts/AllocationChart'
import CurrencyExposureChart from '@/components/charts/CurrencyExposureChart'
import RiskBreakdownGrid from '@/components/charts/RiskBreakdownGrid'
import RiskReturnProfileChart from '@/components/charts/RiskReturnProfileChart'
import HistoricalValueChart from '@/components/charts/HistoricalValueChart'
import TopHoldingsTable from '@/components/holdings/TopHoldingsTable'
import AiInsightsPanel from '@/components/AiInsightsPanel'
import PortfolioSelector from '@/components/PortfolioSelector'
import type { Currency, Portfolio, PortfolioAnalytics } from '@/types'

const RANGES = ['1M', '3M', '6M', '1Y', 'ALL'] as const
const BENCHMARKS = [
  { value: '', label: 'Value (No Benchmark)' },
  { value: 'SPY', label: 'vs S&P 500 (SPY)' },
  { value: 'QQQ', label: 'vs Nasdaq 100 (QQQ)' },
  { value: 'VT', label: 'vs FTSE All-World (VT)' },
  { value: '2800.HK', label: 'vs Hang Seng (2800.HK)' },
] as const

export default function DashboardPage() {
  const [portfolios, setPortfolios] = useState<Portfolio[]>([])
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [displayCurrency, setDisplayCurrency] = useState<Currency>('USD')
  const [range, setRange] = useState<(typeof RANGES)[number]>('1M')
  const [benchmark, setBenchmark] = useState<string>('')
  const [analytics, setAnalytics] = useState<PortfolioAnalytics | null>(null)
  const [loading, setLoading] = useState(true)
  const [analyticsLoading, setAnalyticsLoading] = useState(false)

  useEffect(() => {
    fetch('/api/portfolios')
      .then(r => r.json())
      .then(({ data }) => {
        const list: Portfolio[] = data ?? []
        setPortfolios(list)
        if (list.length > 1) {
          setSelectedId('all')
          setDisplayCurrency(list[0].baseCurrency)
        } else if (list[0]) {
          setSelectedId(list[0].id)
          setDisplayCurrency(list[0].baseCurrency)
        }
      })
      .finally(() => setLoading(false))
  }, [])

  const loadAnalytics = useCallback(() => {
    if (!selectedId) return
    setAnalyticsLoading(true)
    const params = new URLSearchParams({ range, baseCurrency: displayCurrency })
    if (benchmark) {
      params.set('benchmark', benchmark)
    }
    fetch(`/api/analytics/${selectedId}?${params.toString()}`)
      .then(r => r.json())
      .then(({ data }) => setAnalytics(data))
      .finally(() => setAnalyticsLoading(false))
  }, [selectedId, range, displayCurrency, benchmark])

  const handlePortfolioChange = (nextId: string) => {
    setSelectedId(nextId)
    if (nextId !== 'all') {
      const target = portfolios.find(p => p.id === nextId)
      if (target) setDisplayCurrency(target.baseCurrency)
    }
  }

  useEffect(() => {
    loadAnalytics()
  }, [loadAnalytics])

  useEffect(() => {
    const handler = () => loadAnalytics()
    window.addEventListener('wealthapp:prices-refreshed', handler)
    return () => window.removeEventListener('wealthapp:prices-refreshed', handler)
  }, [loadAnalytics])

  const selectedPortfolio = portfolios.find(p => p.id === selectedId)
  const activeCurrency = displayCurrency

  if (loading) return <DashboardSkeleton />

  if (portfolios.length === 0) {
    return (
      <div className="flex flex-col items-center justify-center h-64 gap-4">
        <Briefcase className="w-12 h-12 text-slate-400" />
        <div className="text-center">
          <p className="text-lg font-semibold text-slate-700 dark:text-slate-300">No portfolios yet</p>
          <p className="text-sm text-slate-500">Create your first portfolio to get started</p>
        </div>
        <a href="/portfolios" className="btn-primary">Create Portfolio</a>
      </div>
    )
  }

  return (
    <div className="space-y-6 animate-fade-in">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 dark:text-white">Dashboard</h1>
          <p className="text-sm text-slate-500 dark:text-slate-400">
            {selectedId === 'all'
              ? `Consolidated net worth across ${portfolios.length} portfolios`
              : `${selectedPortfolio?.ownerName}'s portfolio overview`}
          </p>
        </div>
        <div className="flex items-center gap-2">
          <PortfolioSelector
            portfolios={portfolios}
            selectedId={selectedId}
            onChange={handlePortfolioChange}
            includeAllOption
          />
          <select
            className="input w-auto bg-white dark:bg-slate-900 font-medium"
            value={displayCurrency}
            onChange={e => setDisplayCurrency(e.target.value as Currency)}
            aria-label="Display currency"
          >
            {CURRENCIES.map(c => (
              <option key={c} value={c}>{c}</option>
            ))}
          </select>
        </div>
      </div>

      {analyticsLoading && !analytics ? (
        <div className="flex items-center gap-2 text-slate-500">
          <RefreshCw className="w-4 h-4 animate-spin" /> Loading analytics...
        </div>
      ) : analytics ? (
        <>
          {/* KPI Cards */}
          {(() => {
            const kpiItems = [
              {
                label: 'Total Value',
                value: formatCurrency(analytics.totalValue, activeCurrency),
                subValue:
                  analytics.totalDividends > 0
                    ? `Div: ${formatCurrency(analytics.totalDividends, activeCurrency)}`
                    : `${analytics.holdings.length} ${analytics.holdings.length === 1 ? 'position' : 'positions'}`,
                subValueColor: 'text-slate-500 dark:text-slate-400',
                icon: DollarSign,
                iconColor: 'bg-blue-100 text-blue-600 dark:bg-blue-900/30 dark:text-blue-400',
              },
              {
                label: 'Daily Change',
                value: formatCurrency(analytics.dailyChange, activeCurrency),
                subValue: `${formatPct(analytics.dailyChangePct)} today`,
                subValueColor: getGainLossColor(analytics.dailyChange),
                icon: analytics.dailyChange >= 0 ? TrendingUp : TrendingDown,
                iconColor:
                  analytics.dailyChange >= 0
                    ? 'bg-emerald-100 text-emerald-600 dark:bg-emerald-900/30 dark:text-emerald-400'
                    : 'bg-rose-100 text-rose-600 dark:bg-rose-900/30 dark:text-rose-400',
                valueColor: getGainLossColor(analytics.dailyChange),
              },
              {
                label: 'Total Return',
                value: formatCurrency(analytics.totalReturn, activeCurrency),
                subValue:
                  analytics.realizedGainLoss !== 0 || analytics.totalDividends > 0
                    ? `${formatPct(analytics.totalReturnPct)} · Unrl. ${formatPct(analytics.totalGainLossPct)}`
                    : `${formatPct(analytics.totalReturnPct)} overall`,
                subValueColor: getGainLossColor(analytics.totalReturn),
                icon: analytics.totalReturn >= 0 ? TrendingUp : TrendingDown,
                iconColor:
                  analytics.totalReturn >= 0
                    ? 'bg-emerald-100 text-emerald-600 dark:bg-emerald-900/30 dark:text-emerald-400'
                    : 'bg-rose-100 text-rose-600 dark:bg-rose-900/30 dark:text-rose-400',
                valueColor: getGainLossColor(analytics.totalReturn),
              },
              {
                label: 'Annualized Vol',
                value: `${analytics.volatility.toFixed(1)}%`,
                subValue:
                  analytics.volatility > 25
                    ? 'High volatility'
                    : analytics.volatility > 15
                    ? 'Moderate volatility'
                    : 'Low volatility',
                subValueColor:
                  analytics.volatility > 25
                    ? 'text-rose-600 dark:text-rose-400'
                    : analytics.volatility > 15
                    ? 'text-amber-600 dark:text-amber-400'
                    : 'text-emerald-600 dark:text-emerald-400',
                icon: Briefcase,
                iconColor: 'bg-orange-100 text-orange-600 dark:bg-orange-900/30 dark:text-orange-400',
              },
              {
                label: 'Concentration',
                value: `${analytics.concentrationRisk.toFixed(1)}%`,
                subValue:
                  analytics.concentrationRisk > 30 ? 'High · Top holding' : 'Well diversified',
                subValueColor:
                  analytics.concentrationRisk > 30
                    ? 'text-amber-600 dark:text-amber-400'
                    : 'text-emerald-600 dark:text-emerald-400',
                icon: analytics.concentrationRisk > 30 ? AlertTriangle : PieChart,
                iconColor:
                  analytics.concentrationRisk > 30
                    ? 'bg-amber-100 text-amber-600 dark:bg-amber-900/30 dark:text-amber-400'
                    : 'bg-emerald-100 text-emerald-600 dark:bg-emerald-900/30 dark:text-emerald-400',
              },
            ]

            const maxValLen = Math.max(...kpiItems.map(item => item.value.length))
            const unifiedValueSize =
              maxValLen > 14
                ? 'text-[17px] 2xl:text-xl'
                : maxValLen > 11
                ? 'text-lg 2xl:text-xl'
                : 'text-xl'

            return (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5 gap-4">
                {kpiItems.map(item => (
                  <KpiCard key={item.label} {...item} valueSizeClass={unifiedValueSize} />
                ))}
              </div>
            )
          })()}

          {/* Historical Chart */}
          <div className="card">
            <div className="card-header border-b border-slate-100 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <h2 className="font-semibold text-slate-800 dark:text-slate-200">
                  Portfolio Performance ({range})
                </h2>
                {analyticsLoading && <RefreshCw className="w-3.5 h-3.5 animate-spin text-slate-400" />}
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <select
                  className="input w-auto py-1.5 px-3 text-xs font-medium"
                  value={benchmark}
                  onChange={e => setBenchmark(e.target.value)}
                  aria-label="Compare with benchmark"
                >
                  {BENCHMARKS.map(b => (
                    <option key={b.value} value={b.value}>{b.label}</option>
                  ))}
                </select>
                <div className="flex rounded-lg bg-slate-100 dark:bg-slate-800 p-0.5">
                  {RANGES.map(r => (
                    <button
                      key={r}
                      onClick={() => setRange(r)}
                      className={`px-2.5 py-1 text-xs font-semibold rounded-md transition-colors ${
                        range === r
                          ? 'bg-white dark:bg-slate-700 text-blue-600 dark:text-blue-400 shadow-sm'
                          : 'text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200'
                      }`}
                    >
                      {r}
                    </button>
                  ))}
                </div>
                {!benchmark && <span className="text-xs font-medium text-slate-400">in {activeCurrency}</span>}
              </div>
            </div>
            <div className="card-body">
              <HistoricalValueChart
                data={analytics.history}
                currency={activeCurrency}
                range={range}
                benchmarkSymbol={analytics.benchmarkSymbol}
                benchmarkData={analytics.benchmarkComparison}
              />
            </div>
          </div>

          {/* Charts Row */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <div className="card">
              <div className="card-header">
                <h2 className="font-semibold text-slate-800 dark:text-slate-200">Asset Allocation</h2>
              </div>
              <div className="card-body">
                <AllocationChart data={analytics.allocationByType} currency={activeCurrency} />
              </div>
            </div>
            <div className="card">
              <div className="card-header">
                <h2 className="font-semibold text-slate-800 dark:text-slate-200">Currency Exposure</h2>
              </div>
              <div className="card-body">
                <CurrencyExposureChart data={analytics.currencyExposure} currency={activeCurrency} />
              </div>
            </div>
          </div>

          {/* Entity, Domicile & Personal Risk Tier Breakdowns */}
          <RiskBreakdownGrid analytics={analytics} currency={activeCurrency} />

          {/* Risk vs. Return & 5-Factor Profile */}
          <RiskReturnProfileChart
            holdings={analytics.holdings}
            currency={activeCurrency}
            portfolioId={selectedId}
          />

          {/* Top Holdings */}
          <div className="card">
            <div className="card-header">
              <h2 className="font-semibold text-slate-800 dark:text-slate-200">Top Holdings</h2>
            </div>
            <div className="card-body p-0">
              <TopHoldingsTable holdings={analytics.topHoldings} currency={activeCurrency} />
            </div>
          </div>

          {/* AI Insights */}
          {selectedId && (
            <AiInsightsPanel portfolioId={selectedId} baseCurrency={activeCurrency} />
          )}
        </>
      ) : null}
    </div>
  )
}

function KpiCard({
  label,
  value,
  subValue,
  subValueColor,
  icon: Icon,
  iconColor,
  valueColor,
  valueSizeClass = 'text-xl',
}: {
  label: string
  value: string
  subValue?: string
  subValueColor?: string
  icon: React.ElementType
  iconColor: string
  valueColor?: string
  valueSizeClass?: string
}) {
  return (
    <div className="card p-4 flex flex-col">
      <div className="h-8 flex items-center justify-between gap-2">
        <p className="text-[11px] font-semibold text-slate-500 dark:text-slate-400 uppercase tracking-wider">
          {label}
        </p>
        <div className={`w-8 h-8 rounded-xl flex items-center justify-center shrink-0 ${iconColor}`}>
          <Icon className="w-4 h-4" />
        </div>
      </div>
      <div className="mt-2.5 min-w-0">
        <p
          title={value}
          className={`${valueSizeClass} font-bold tabular-nums tracking-tight leading-tight break-words ${valueColor ?? 'text-slate-900 dark:text-white'}`}
        >
          {value}
        </p>
        <p
          title={subValue}
          className={`text-xs font-medium mt-1.5 min-h-[16px] leading-snug truncate ${subValueColor ?? 'text-slate-500 dark:text-slate-400'}`}
        >
          {subValue ?? ''}
        </p>
      </div>
    </div>
  )
}

function DashboardSkeleton() {
  return (
    <div className="space-y-6 animate-pulse">
      <div className="h-8 w-48 bg-slate-200 dark:bg-slate-800 rounded" />
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5 gap-4">
        {[...Array(4)].map((_, i) => (
          <div key={i} className="card p-4 h-24 bg-slate-100 dark:bg-slate-800" />
        ))}
      </div>
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div className="card h-72 bg-slate-100 dark:bg-slate-800" />
        <div className="card h-72 bg-slate-100 dark:bg-slate-800" />
      </div>
    </div>
  )
}
