'use client'
// src/app/(dashboard)/analytics/page.tsx
import { useCallback, useEffect, useState } from 'react'
import { AlertTriangle, TrendingUp, PieChart, DollarSign, Download } from 'lucide-react'
import { formatCurrency, formatPct, getGainLossColor, CHART_COLORS, CURRENCIES } from '@/lib/utils'
import type { Currency, Portfolio, PortfolioAnalytics } from '@/types'
import AllocationChart from '@/components/charts/AllocationChart'
import CurrencyExposureChart from '@/components/charts/CurrencyExposureChart'
import RiskBreakdownGrid from '@/components/charts/RiskBreakdownGrid'
import RiskReturnProfileChart from '@/components/charts/RiskReturnProfileChart'
import PortfolioSelector from '@/components/PortfolioSelector'
import AiInsightsPanel from '@/components/AiInsightsPanel'
import {
  BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer, Cell
} from 'recharts'

const STAT_TEXT_COLORS = {
  blue: 'text-blue-600 dark:text-blue-400',
  green: 'text-green-600 dark:text-green-400',
  red: 'text-red-600 dark:text-red-400',
  purple: 'text-purple-600 dark:text-purple-400',
  amber: 'text-amber-600 dark:text-amber-400',
} as const

export default function AnalyticsPage() {
  const [portfolios, setPortfolios] = useState<Portfolio[]>([])
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [displayCurrency, setDisplayCurrency] = useState<Currency>('USD')
  const [analytics, setAnalytics] = useState<PortfolioAnalytics | null>(null)
  const [loading, setLoading] = useState(true)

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
    fetch(`/api/analytics/${selectedId}?baseCurrency=${displayCurrency}`)
      .then(r => r.json())
      .then(({ data }) => setAnalytics(data))
  }, [selectedId, displayCurrency])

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
  const currency = displayCurrency

  // Prepare bar chart data for top holdings
  const barData =
    analytics?.topHoldings.slice(0, 10).map(h => ({
      name: h.ticker ?? h.assetName.slice(0, 12),
      fullName: h.assetName,
      value: h.marketValueBase,
      allocationPct: h.allocationPct,
      gainLossPct: h.gainLossPct,
    })) ?? []

  if (loading) {
    return <div className="p-8 text-center text-slate-500 animate-pulse">Loading Analytics...</div>
  }

  return (
    <div className="space-y-6 animate-fade-in">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 dark:text-white">Analytics</h1>
          <p className="text-sm text-slate-500">
            {selectedId === 'all' ? 'Consolidated multi-portfolio analysis' : 'Deep portfolio analysis'}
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

      {!analytics ? (
        <div className="flex items-center justify-center h-48 text-slate-400">
          Select a portfolio to view analytics
        </div>
      ) : (
        <>
          {/* Summary Stats */}
          {(() => {
            const statItems = [
              {
                label: 'Total Value',
                value: formatCurrency(analytics.totalValue, currency),
                icon: DollarSign,
                iconBg: 'bg-blue-100 text-blue-600 dark:bg-blue-900/30 dark:text-blue-400',
                color: 'blue' as const,
              },
              {
                label: 'Total Return',
                value: formatPct(analytics.totalReturnPct),
                icon: TrendingUp,
                iconBg:
                  analytics.totalReturn >= 0
                    ? 'bg-emerald-100 text-emerald-600 dark:bg-emerald-900/30 dark:text-emerald-400'
                    : 'bg-rose-100 text-rose-600 dark:bg-rose-900/30 dark:text-rose-400',
                color: (analytics.totalReturn >= 0 ? 'green' : 'red') as 'green' | 'red',
              },
              {
                label: 'Dividends',
                value: formatCurrency(analytics.totalDividends, currency),
                icon: DollarSign,
                iconBg: 'bg-blue-100 text-blue-600 dark:bg-blue-900/30 dark:text-blue-400',
                color: 'blue' as const,
              },
              {
                label: 'Positions',
                value: String(analytics.holdings.length),
                icon: PieChart,
                iconBg: 'bg-purple-100 text-purple-600 dark:bg-purple-900/30 dark:text-purple-400',
                color: 'purple' as const,
              },
              {
                label: 'Concentration',
                value: `${analytics.concentrationRisk.toFixed(1)}%`,
                icon: AlertTriangle,
                iconBg:
                  analytics.concentrationRisk > 30
                    ? 'bg-amber-100 text-amber-600 dark:bg-amber-900/30 dark:text-amber-400'
                    : 'bg-emerald-100 text-emerald-600 dark:bg-emerald-900/30 dark:text-emerald-400',
                color: (analytics.concentrationRisk > 30 ? 'amber' : 'green') as 'amber' | 'green',
              },
            ]

            const maxValLen = Math.max(...statItems.map(item => item.value.length))
            const unifiedValueSize =
              maxValLen > 14
                ? 'text-[17px] 2xl:text-xl'
                : maxValLen > 11
                ? 'text-lg 2xl:text-xl'
                : 'text-xl'

            return (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5 gap-4">
                {statItems.map(({ label, value, icon: Icon, iconBg, color }) => (
                  <div key={label} className="card p-4 flex flex-col">
                    <div className="h-8 flex items-center justify-between gap-2">
                      <p className="text-[11px] font-semibold text-slate-500 dark:text-slate-400 uppercase tracking-wider">
                        {label}
                      </p>
                      <div className={`w-8 h-8 rounded-xl flex items-center justify-center shrink-0 ${iconBg}`}>
                        <Icon className="w-4 h-4" />
                      </div>
                    </div>
                    <p
                      title={value}
                      className={`${unifiedValueSize} font-bold mt-2.5 tabular-nums tracking-tight leading-tight break-words ${STAT_TEXT_COLORS[color]}`}
                    >
                      {value}
                    </p>
                  </div>
                ))}
              </div>
            )
          })()}

          {/* Concentration Risk Alert */}
          {analytics.concentrationRisk > 30 && (
            <div className="flex items-start gap-3 p-4 bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800 rounded-xl">
              <AlertTriangle className="w-5 h-5 text-amber-500 shrink-0 mt-0.5" />
              <div>
                <p className="font-semibold text-amber-800 dark:text-amber-300 text-sm">High Concentration Risk</p>
                <p className="text-sm text-amber-700 dark:text-amber-400 mt-0.5">
                  Your top holding represents {analytics.concentrationRisk.toFixed(1)}% of the portfolio.
                  Consider diversifying to reduce single-asset risk.
                </p>
              </div>
            </div>
          )}

          {/* Risk vs. Return & 5-Factor Profile */}
          <RiskReturnProfileChart
            holdings={analytics.holdings}
            currency={currency}
            portfolioId={selectedId}
          />

          {/* Charts */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <div className="card">
              <div className="card-header">
                <h2 className="font-semibold text-slate-800 dark:text-slate-200">Asset Allocation</h2>
              </div>
              <div className="card-body">
                <AllocationChart data={analytics.allocationByType} currency={currency} />
              </div>
            </div>
            <div className="card">
              <div className="card-header">
                <h2 className="font-semibold text-slate-800 dark:text-slate-200">Currency Exposure</h2>
              </div>
              <div className="card-body">
                <CurrencyExposureChart data={analytics.currencyExposure} currency={currency} />
              </div>
            </div>
          </div>

          {/* Entity, Domicile & Personal Risk Tier Breakdowns */}
          <RiskBreakdownGrid analytics={analytics} currency={currency} />

          {/* Holdings Performance Bar Chart */}
          <div className="card">
            <div className="card-header">
              <h2 className="font-semibold text-slate-800 dark:text-slate-200">Top Holdings by Value ({currency})</h2>
            </div>
            <div className="card-body">
              <ResponsiveContainer width="100%" height={280}>
                <BarChart data={barData} margin={{ left: 10 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.2)" />
                  <XAxis dataKey="name" tick={{ fontSize: 12, fill: '#94a3b8' }} />
                  <YAxis tick={{ fontSize: 12, fill: '#94a3b8' }} tickFormatter={v => `${(v / 1000).toFixed(0)}k`} />
                  <Tooltip
                    cursor={{ fill: 'rgba(148,163,184,0.12)' }}
                    content={({ active, payload }) => {
                      if (!active || !payload || payload.length === 0) return null
                      const item = payload[0].payload as {
                        name: string
                        fullName: string
                        value: number
                        allocationPct: number
                        gainLossPct: number
                      }
                      return (
                        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl shadow-xl px-3 py-2.5 text-xs">
                          <p className="font-bold text-slate-900 dark:text-white">{item.fullName}</p>
                          <p className="text-sm font-bold text-blue-600 dark:text-blue-400 mt-0.5 tabular-nums">
                            {formatCurrency(item.value, currency)}
                          </p>
                          <p className="text-slate-600 dark:text-slate-300 mt-0.5">
                            Weight: <span className="font-semibold text-slate-900 dark:text-white">{item.allocationPct.toFixed(1)}%</span>
                            {' · '}
                            Return:{' '}
                            <span className={`font-semibold ${getGainLossColor(item.gainLossPct)}`}>
                              {formatPct(item.gainLossPct)}
                            </span>
                          </p>
                        </div>
                      )
                    }}
                  />
                  <Bar dataKey="value" radius={[4, 4, 0, 0]}>
                    {barData.map((_, i) => (
                      <Cell key={i} fill={CHART_COLORS[i % CHART_COLORS.length]} />
                    ))}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>

          {/* Income, Dividends & Maturities */}
          {(() => {
            const monthlyDivs = analytics.monthlyDividends ?? []
            const maturingHoldings = analytics.holdings
              .filter(h => h.maturityDate)
              .sort((a, b) => new Date(a.maturityDate!).getTime() - new Date(b.maturityDate!).getTime())
            const projectedIncome = analytics.projectedAnnualIncome ?? 0
            const portfolioYield = analytics.totalValue > 0 ? (projectedIncome / analytics.totalValue) * 100 : 0

            return (
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                <div className="card">
                  <div className="card-header flex items-center justify-between">
                    <div>
                      <h2 className="font-semibold text-slate-800 dark:text-slate-200">
                        Monthly Dividend Income ({currency})
                      </h2>
                      <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                        Projected Annual Income: <span className="font-semibold text-slate-800 dark:text-slate-200">{formatCurrency(projectedIncome, currency)}</span> ({portfolioYield.toFixed(2)}% yield)
                      </p>
                    </div>
                  </div>
                  <div className="card-body">
                    {monthlyDivs.length === 0 ? (
                      <div className="h-[220px] flex items-center justify-center text-sm text-slate-400">
                        Log DIVIDEND transactions to track monthly passive income.
                      </div>
                    ) : (
                      <ResponsiveContainer width="100%" height={220}>
                        <BarChart data={monthlyDivs}>
                          <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.2)" />
                          <XAxis dataKey="month" tick={{ fontSize: 11, fill: '#94a3b8' }} />
                          <YAxis tick={{ fontSize: 11, fill: '#94a3b8' }} />
                          <Tooltip
                            cursor={{ fill: 'rgba(148,163,184,0.12)' }}
                            content={({ active, payload }) => {
                              if (!active || !payload || payload.length === 0) return null
                              const pt = payload[0].payload as { month: string; amount: number }
                              return (
                                <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl shadow-xl px-3 py-2 text-xs">
                                  <p className="font-bold text-slate-900 dark:text-white">{pt.month}</p>
                                  <p className="text-sm font-bold text-emerald-600 dark:text-emerald-400 tabular-nums mt-0.5">
                                    {formatCurrency(pt.amount, currency)}
                                  </p>
                                </div>
                              )
                            }}
                          />
                          <Bar dataKey="amount" fill="#10b981" radius={[4, 4, 0, 0]} maxBarSize={36} />
                        </BarChart>
                      </ResponsiveContainer>
                    )}
                  </div>
                </div>

                <div className="card">
                  <div className="card-header">
                    <h2 className="font-semibold text-slate-800 dark:text-slate-200">
                      Upcoming Maturities & Fixed-Income Yield
                    </h2>
                    <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                      Time deposits, structured notes, and holdings with maturity dates.
                    </p>
                  </div>
                  <div className="card-body">
                    {maturingHoldings.length === 0 ? (
                      <div className="h-[220px] flex items-center justify-center text-sm text-slate-400 text-center">
                        Add a Maturity Date or Expected APR when editing a Time Deposit or Structured Product.
                      </div>
                    ) : (
                      <div className="space-y-2.5 max-h-[220px] overflow-y-auto">
                        {maturingHoldings.map(h => {
                          const daysLeft = Math.ceil(
                            (new Date(h.maturityDate!).getTime() - Date.now()) / (1000 * 60 * 60 * 24)
                          )
                          const soon = daysLeft <= 30
                          return (
                            <div
                              key={h.id}
                              className="p-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/50 flex items-center justify-between gap-3"
                            >
                              <div className="min-w-0">
                                <p className="text-sm font-semibold text-slate-900 dark:text-white truncate">
                                  {h.assetName}
                                </p>
                                <p className="text-xs text-slate-500 dark:text-slate-400">
                                  Matures {new Date(h.maturityDate!).toLocaleDateString()}
                                  {h.expectedApr != null ? ` · ${h.expectedApr}% APR` : ''}
                                </p>
                              </div>
                              <div className="text-right shrink-0">
                                <p className="text-sm font-bold text-slate-900 dark:text-white tabular-nums">
                                  {formatCurrency(h.marketValueBase, currency)}
                                </p>
                                <span
                                  className={`text-[11px] font-semibold ${
                                    daysLeft < 0
                                      ? 'text-rose-600 dark:text-rose-400'
                                      : soon
                                      ? 'text-amber-600 dark:text-amber-400'
                                      : 'text-emerald-600 dark:text-emerald-400'
                                  }`}
                                >
                                  {daysLeft < 0 ? 'Matured' : `${daysLeft}d left`}
                                </span>
                              </div>
                            </div>
                          )
                        })}
                      </div>
                    )}
                  </div>
                </div>
              </div>
            )
          })()}

          {/* Tax-Year Realized P&L & Dividends Summary */}
          <div className="card overflow-hidden">
            <div className="card-header flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="font-semibold text-slate-800 dark:text-slate-200">
                  Tax-Year Summary ({currency})
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  Realized capital gains/losses (weighted-average cost) and dividend income by calendar year.
                </p>
              </div>
              <a
                href={`/api/holdings/export?type=tax-report&baseCurrency=${currency}${selectedId && selectedId !== 'all' ? `&portfolioId=${selectedId}` : ''}`}
                className="btn-secondary text-xs py-1.5"
              >
                <Download className="w-3.5 h-3.5" /> Export Tax CSV
              </a>
            </div>
            {(analytics.taxYearSummary ?? []).length === 0 ? (
              <div className="p-6 text-center text-sm text-slate-400">
                No SELL or DIVIDEND transactions recorded yet.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="table">
                  <thead>
                    <tr>
                      <th className="text-left">Tax Year</th>
                      <th className="text-right">Sell Proceeds</th>
                      <th className="text-right">Cost Basis</th>
                      <th className="text-right">Realized P&L</th>
                      <th className="text-right">Dividends</th>
                      <th className="text-right">Taxable Total</th>
                    </tr>
                  </thead>
                  <tbody>
                    {(analytics.taxYearSummary ?? []).map(row => {
                      const total = row.realizedGainLoss + row.dividends
                      return (
                        <tr key={row.year}>
                          <td className="font-bold text-slate-900 dark:text-white">{row.year}</td>
                          <td className="text-right font-mono text-sm">
                            {formatCurrency(row.sellProceeds, currency)}
                          </td>
                          <td className="text-right font-mono text-sm">
                            {formatCurrency(row.sellCostBasis, currency)}
                          </td>
                          <td className={`text-right font-mono text-sm font-semibold ${getGainLossColor(row.realizedGainLoss)}`}>
                            {formatCurrency(row.realizedGainLoss, currency)}
                          </td>
                          <td className="text-right font-mono text-sm text-blue-600 dark:text-blue-400">
                            {formatCurrency(row.dividends, currency)}
                          </td>
                          <td className={`text-right font-mono text-sm font-bold ${getGainLossColor(total)}`}>
                            {formatCurrency(total, currency)}
                          </td>
                        </tr>
                      )
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          {/* Detailed Holdings Table */}
          <div className="card overflow-hidden">
            <div className="card-header">
              <h2 className="font-semibold text-slate-800 dark:text-slate-200">Full Holdings Performance</h2>
            </div>
            <div className="overflow-x-auto">
              <table className="table">
                <thead>
                  <tr>
                    <th>Asset</th>
                    <th className="text-right">Value ({currency})</th>
                    <th className="text-right">Allocation</th>
                    <th className="text-right">Unrealized P&L</th>
                    <th className="text-right">Return %</th>
                  </tr>
                </thead>
                <tbody>
                  {[...analytics.holdings]
                    .sort((a, b) => b.marketValueBase - a.marketValueBase)
                    .map(h => (
                      <tr key={h.id}>
                        <td>
                          <div>
                            <p className="font-medium text-sm">{h.assetName}</p>
                            {h.ticker && <p className="font-mono text-xs text-blue-500">{h.ticker}</p>}
                          </div>
                        </td>
                        <td className="text-right font-mono text-sm">{formatCurrency(h.marketValueBase, currency)}</td>
                        <td className="text-right">
                          <div className="flex items-center justify-end gap-2">
                            <div className="w-16 bg-slate-200 dark:bg-slate-700 rounded-full h-1.5">
                              <div className="bg-blue-500 h-1.5 rounded-full" style={{ width: `${Math.min(h.allocationPct, 100)}%` }} />
                            </div>
                            <span className="text-sm tabular-nums">{h.allocationPct.toFixed(1)}%</span>
                          </div>
                        </td>
                        <td className={`text-right text-sm font-mono ${getGainLossColor(h.gainLoss)}`}>
                          {formatCurrency(h.gainLoss, currency)}
                        </td>
                        <td className={`text-right text-sm font-medium ${getGainLossColor(h.gainLossPct)}`}>
                          {formatPct(h.gainLossPct)}
                        </td>
                      </tr>
                    ))}
                </tbody>
              </table>
            </div>
          </div>

          {/* AI Insights */}
          {selectedId && <AiInsightsPanel portfolioId={selectedId} baseCurrency={currency} />}
        </>
      )}
    </div>
  )
}
