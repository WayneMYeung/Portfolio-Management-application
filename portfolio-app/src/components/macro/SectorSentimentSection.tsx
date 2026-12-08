'use client'

import { useState } from 'react'
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ReferenceLine,
  Cell,
} from 'recharts'
import type { MacroTimePoint, SectorSentimentItem } from '@/types'
import { formatPct, getGainLossColor } from '@/lib/utils'
import MacroLineChart from './MacroCharts'
import HowToReadTip from './HowToReadTip'

interface Props {
  sectors: SectorSentimentItem[]
  offensiveDefensiveRatio: MacroTimePoint[]
}

const RATING_BADGE: Record<SectorSentimentItem['rating'], string> = {
  Overheated: 'bg-amber-100 text-amber-800 dark:bg-amber-900/40 dark:text-amber-300',
  Leading: 'bg-emerald-100 text-emerald-700 dark:bg-emerald-900/40 dark:text-emerald-300',
  Neutral: 'bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300',
  Cooling: 'bg-blue-100 text-blue-700 dark:bg-blue-900/40 dark:text-blue-300',
  Oversold: 'bg-rose-100 text-rose-700 dark:bg-rose-900/40 dark:text-rose-300',
}

export default function SectorSentimentSection({ sectors, offensiveDefensiveRatio }: Props) {
  const [lookback, setLookback] = useState<'1M' | '3M'>('1M')

  const sorted = [...sectors].sort((a, b) =>
    lookback === '1M' ? b.return1M - a.return1M : b.return3M - a.return3M
  )

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {/* Horizontal Bar Chart of Sector Returns */}
        <div className="card">
          <div className="card-header flex items-center justify-between gap-2">
            <div>
              <h3 className="font-semibold text-slate-900 dark:text-white">
                Industry Performance & Sentiment ({lookback})
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                12 US Sector & Semiconductor ETFs ranked by {lookback} return
              </p>
            </div>
            <div className="flex rounded-lg bg-slate-100 dark:bg-slate-800 p-0.5">
              {(['1M', '3M'] as const).map(tf => (
                <button
                  key={tf}
                  type="button"
                  onClick={() => setLookback(tf)}
                  className={`px-2.5 py-1 text-xs font-semibold rounded-md transition-colors ${
                    lookback === tf
                      ? 'bg-white dark:bg-slate-700 text-blue-600 dark:text-blue-400 shadow-sm'
                      : 'text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200'
                  }`}
                >
                  {tf}
                </button>
              ))}
            </div>
          </div>

          <div className="card-body">
            {sorted.length === 0 ? (
              <div className="h-[320px] flex items-center justify-center text-xs text-slate-400">
                Sector ETF data unavailable
              </div>
            ) : (
              <div className="h-[320px] w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={sorted} layout="vertical" margin={{ left: 10, right: 20 }}>
                    <CartesianGrid strokeDasharray="3 3" horizontal={false} stroke="rgba(148,163,184,0.2)" />
                    <XAxis
                      type="number"
                      tick={{ fontSize: 11, fill: '#94a3b8' }}
                      tickFormatter={v => `${Number(v).toFixed(0)}%`}
                    />
                    <YAxis
                      type="category"
                      dataKey="ticker"
                      width={52}
                      tick={{ fontSize: 11, fontWeight: 600, fill: '#94a3b8' }}
                    />
                    <ReferenceLine x={0} stroke="#94a3b8" />
                    <Tooltip
                      cursor={{ fill: 'rgba(148,163,184,0.12)' }}
                      content={({ active, payload }) => {
                        if (!active || !payload || payload.length === 0) return null
                        const s = payload[0].payload as SectorSentimentItem
                        const ret = lookback === '1M' ? s.return1M : s.return3M
                        return (
                          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl shadow-xl px-3 py-2.5 text-xs space-y-1">
                            <p className="font-bold text-slate-900 dark:text-white">
                              {s.name} ({s.ticker})
                            </p>
                            <p className={`font-bold tabular-nums ${getGainLossColor(ret)}`}>
                              {lookback} Return: {formatPct(ret)}
                            </p>
                            <p className="text-slate-600 dark:text-slate-300 tabular-nums">
                              RSI-14: <span className="font-semibold text-slate-900 dark:text-white">{s.rsi14.toFixed(1)}</span>
                              {' · '}Rating: <span className="font-semibold text-slate-900 dark:text-white">{s.rating}</span>
                            </p>
                          </div>
                        )
                      }}
                    />
                    <Bar dataKey={lookback === '1M' ? 'return1M' : 'return3M'} radius={[0, 4, 4, 0]}>
                      {sorted.map(entry => {
                        const val = lookback === '1M' ? entry.return1M : entry.return3M
                        return (
                          <Cell
                            key={entry.ticker}
                            fill={val >= 0 ? '#10b981' : '#f43f5e'}
                          />
                        )
                      })}
                    </Bar>
                  </BarChart>
                </ResponsiveContainer>
              </div>
            )}

            <HowToReadTip
              what="Compares short- and medium-term momentum across Technology (XLK), Semiconductors (SMH), Financials (XLF), Healthcare (XLV), Utilities (XLU), and 7 more sectors."
              zones="RSI ≥ 70 = Overheated (stretched); Leading = uptrending & beating SPY; Cooling = lagging SPY below 50D average; RSI ≤ 30 = Oversold."
              action="Avoid piling all at once into Overheated sectors. Rebalance incrementally toward target Strategy Lab weights."
            />
          </div>
        </div>

        {/* Offensive vs Defensive Rotation Chart */}
        <div className="card">
          <div className="card-header">
            <h3 className="font-semibold text-slate-900 dark:text-white">
              Offensive vs. Defensive Rotation (XLY / XLP)
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Consumer Discretionary vs. Consumer Staples (normalized to 100)
            </p>
          </div>
          <div className="card-body">
            <MacroLineChart
              series={offensiveDefensiveRatio}
              primaryLabel="XLY / XLP (Base 100)"
              unit="idx"
              color="#8b5cf6"
              thresholds={[{ y: 100, label: 'Start (100)', color: '#94a3b8' }]}
              height={320}
            />
            <HowToReadTip
              what="Measures whether big institutions favor cyclical growth (Consumer Discretionary XLY) or safe everyday necessities (Consumer Staples XLP)."
              zones="Rising above 100 = Risk-On appetite; Falling below 100 = institutions quietly rotating toward defensive shelter."
              action="Use as a confirmation check alongside credit spreads — rising ratio supports staying at full equity weight."
            />
          </div>
        </div>
      </div>

      {/* 12-Sector Sentiment Matrix Table */}
      <div className="card overflow-hidden">
        <div className="card-header">
          <h3 className="font-semibold text-slate-900 dark:text-white">
            Sector Sentiment & Momentum Scorecard
          </h3>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            Objective technical sentiment ratings (RSI-14, 50-Day Moving Average, and Relative Strength vs SPY)
          </p>
        </div>
        <div className="overflow-x-auto">
          <table className="table">
            <thead>
              <tr>
                <th className="text-left">Sector</th>
                <th className="text-left">Style</th>
                <th className="text-right">1M</th>
                <th className="text-right">3M</th>
                <th className="text-right">vs SPY (1M)</th>
                <th className="text-right">RSI-14</th>
                <th className="text-right">vs 50D MA</th>
                <th className="text-right">Rating</th>
              </tr>
            </thead>
            <tbody>
              {sorted.map(s => (
                <tr key={s.ticker}>
                  <td>
                    <p className="font-semibold text-sm text-slate-900 dark:text-white">{s.name}</p>
                    <p className="font-mono text-xs text-blue-600 dark:text-blue-400">{s.ticker}</p>
                  </td>
                  <td>
                    <span className="text-xs capitalize text-slate-600 dark:text-slate-300">
                      {s.group}
                    </span>
                  </td>
                  <td className={`text-right font-mono text-sm ${getGainLossColor(s.return1M)}`}>
                    {formatPct(s.return1M)}
                  </td>
                  <td className={`text-right font-mono text-sm ${getGainLossColor(s.return3M)}`}>
                    {formatPct(s.return3M)}
                  </td>
                  <td className={`text-right font-mono text-sm ${getGainLossColor(s.relStrength1M)}`}>
                    {formatPct(s.relStrength1M)}
                  </td>
                  <td className="text-right font-mono text-sm tabular-nums">
                    {s.rsi14.toFixed(1)}
                  </td>
                  <td className={`text-right font-mono text-sm ${getGainLossColor(s.pctVsSma50)}`}>
                    {formatPct(s.pctVsSma50)}
                  </td>
                  <td className="text-right">
                    <span className={`badge ${RATING_BADGE[s.rating]}`}>{s.rating}</span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  )
}
