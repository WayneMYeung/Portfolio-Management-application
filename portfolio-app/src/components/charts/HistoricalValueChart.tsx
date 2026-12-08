'use client'
// src/components/charts/HistoricalValueChart.tsx
import {
  AreaChart,
  Area,
  LineChart,
  Line,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
  ReferenceLine,
  Legend,
} from 'recharts'
import { formatCurrency, formatPct, getGainLossColor } from '@/lib/utils'
import { buildAdaptiveDateTicks, dateStrToUtcNoon } from '@/lib/chart-ticks'

interface DataPoint {
  date: string
  value: number
}

interface BenchmarkPoint {
  date: string
  portfolioPct: number
  benchmarkPct: number
}

interface Props {
  data: DataPoint[]
  currency: string
  range?: '1M' | '3M' | '6M' | '1Y' | 'ALL'
  benchmarkSymbol?: string
  benchmarkData?: BenchmarkPoint[]
}

export default function HistoricalValueChart({
  data,
  currency,
  range = '1M',
  benchmarkSymbol,
  benchmarkData,
}: Props) {
  const showBenchmark = Boolean(benchmarkSymbol && benchmarkData && benchmarkData.length > 0)

  if (showBenchmark && benchmarkData) {
    const chartData = benchmarkData.map(pt => ({
      ...pt,
      ts: dateStrToUtcNoon(pt.date),
    }))
    const { ticks, formatTick } = buildAdaptiveDateTicks(
      benchmarkData.map(pt => pt.date),
      range
    )

    return (
      <div className="h-[300px] w-full">
        <ResponsiveContainer width="100%" height="100%">
          <LineChart data={chartData} margin={{ top: 10, right: 12, left: 0, bottom: 0 }}>
            <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="rgba(148,163,184,0.2)" />
            <XAxis
              dataKey="ts"
              type="number"
              scale="time"
              domain={['dataMin', 'dataMax']}
              ticks={ticks}
              axisLine={false}
              tickLine={false}
              tick={{ fontSize: 11, fill: '#94a3b8' }}
              tickFormatter={formatTick}
            />
            <YAxis
              axisLine={false}
              tickLine={false}
              tick={{ fontSize: 11, fill: '#94a3b8' }}
              tickFormatter={v => `${v >= 0 ? '+' : ''}${Number(v).toFixed(0)}%`}
              width={48}
            />
            <ReferenceLine y={0} stroke="#94a3b8" strokeDasharray="3 3" />
            <Tooltip
              content={({ active, payload }) => {
                if (!active || !payload || payload.length === 0) return null
                const pt = payload[0].payload as BenchmarkPoint
                const spread = pt.portfolioPct - pt.benchmarkPct
                return (
                  <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 px-3 py-2.5 rounded-xl shadow-xl text-xs space-y-1">
                    <p className="text-[11px] font-bold uppercase text-slate-500 dark:text-slate-400">
                      {new Date(dateStrToUtcNoon(pt.date)).toLocaleDateString('en-US', {
                        month: 'short',
                        day: 'numeric',
                        year: 'numeric',
                        timeZone: 'UTC',
                      })}
                    </p>
                    <p className="font-semibold text-blue-600 dark:text-blue-400 tabular-nums">
                      Portfolio: {formatPct(pt.portfolioPct)}
                    </p>
                    <p className="font-semibold text-amber-600 dark:text-amber-400 tabular-nums">
                      {benchmarkSymbol}: {formatPct(pt.benchmarkPct)}
                    </p>
                    <p className={`font-bold tabular-nums pt-0.5 border-t border-slate-100 dark:border-slate-800 ${getGainLossColor(spread)}`}>
                      Alpha: {formatPct(spread)}
                    </p>
                  </div>
                )
              }}
            />
            <Legend
              formatter={val => (
                <span className="text-xs font-medium text-slate-600 dark:text-slate-300">{val}</span>
              )}
            />
            <Line
              type="monotone"
              dataKey="portfolioPct"
              name="Portfolio (%)"
              stroke="#3b82f6"
              strokeWidth={2.5}
              dot={false}
            />
            <Line
              type="monotone"
              dataKey="benchmarkPct"
              name={`${benchmarkSymbol} (%)`}
              stroke="#f59e0b"
              strokeWidth={2}
              strokeDasharray="5 4"
              dot={false}
            />
          </LineChart>
        </ResponsiveContainer>
      </div>
    )
  }

  if (!data || data.length === 0) {
    return (
      <div className="h-[300px] flex items-center justify-center text-slate-400 text-sm">
        No historical data available
      </div>
    )
  }

  const chartData = data.map(pt => ({
    ...pt,
    ts: dateStrToUtcNoon(pt.date),
  }))
  const { ticks, formatTick } = buildAdaptiveDateTicks(
    data.map(pt => pt.date),
    range
  )

  return (
    <div className="h-[300px] w-full">
      <ResponsiveContainer width="100%" height="100%">
        <AreaChart data={chartData} margin={{ top: 10, right: 10, left: 0, bottom: 0 }}>
          <defs>
            <linearGradient id="colorValue" x1="0" y1="0" x2="0" y2="1">
              <stop offset="5%" stopColor="#3b82f6" stopOpacity={0.3} />
              <stop offset="95%" stopColor="#3b82f6" stopOpacity={0} />
            </linearGradient>
          </defs>
          <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="rgba(148,163,184,0.2)" />
          <XAxis
            dataKey="ts"
            type="number"
            scale="time"
            domain={['dataMin', 'dataMax']}
            ticks={ticks}
            axisLine={false}
            tickLine={false}
            tick={{ fontSize: 11, fill: '#94a3b8' }}
            tickFormatter={formatTick}
          />
          <YAxis hide domain={['auto', 'auto']} />
          <Tooltip
            content={({ active, payload }) => {
              if (active && payload && payload.length) {
                const pt = payload[0].payload as DataPoint
                return (
                  <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 px-3 py-2.5 rounded-xl shadow-xl outline-none">
                    <p className="text-[11px] text-slate-500 dark:text-slate-400 uppercase font-bold mb-1">
                      {new Date(dateStrToUtcNoon(pt.date)).toLocaleDateString('en-US', {
                        month: 'long',
                        day: 'numeric',
                        year: 'numeric',
                        timeZone: 'UTC',
                      })}
                    </p>
                    <p className="text-sm font-bold text-slate-900 dark:text-white tabular-nums">
                      {formatCurrency(pt.value, currency)}
                    </p>
                  </div>
                )
              }
              return null
            }}
          />
          <Area
            type="monotone"
            dataKey="value"
            stroke="#3b82f6"
            strokeWidth={2}
            fillOpacity={1}
            fill="url(#colorValue)"
            animationDuration={800}
          />
        </AreaChart>
      </ResponsiveContainer>
    </div>
  )
}
