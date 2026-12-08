'use client'
// src/components/charts/BreakdownChart.tsx
import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
  Cell,
} from 'recharts'
import { CHART_COLORS, formatCurrency } from '@/lib/utils'

export interface BreakdownItem {
  name: string
  value: number
  pct: number
  color?: string
}

interface Props {
  data: BreakdownItem[]
  currency: string
  emptyLabel?: string
  height?: number
}

export default function BreakdownChart({
  data,
  currency,
  emptyLabel = 'No breakdown data',
  height = 240,
}: Props) {
  if (!data || data.length === 0) {
    return (
      <div
        style={{ height }}
        className="flex items-center justify-center text-slate-400 text-sm"
      >
        {emptyLabel}
      </div>
    )
  }

  return (
    <div style={{ height }} className="w-full">
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={data} layout="vertical" margin={{ left: 10, right: 20 }}>
          <CartesianGrid strokeDasharray="3 3" horizontal={false} stroke="rgba(148,163,184,0.2)" />
          <XAxis
            type="number"
            domain={[0, 100]}
            tick={{ fontSize: 11, fill: '#94a3b8' }}
            tickFormatter={v => `${Number(v).toFixed(0)}%`}
          />
          <YAxis
            type="category"
            dataKey="name"
            width={120}
            tick={{ fontSize: 11, fontWeight: 600, fill: '#94a3b8' }}
          />
          <Tooltip
            cursor={{ fill: 'rgba(148,163,184,0.12)' }}
            content={({ active, payload }) => {
              if (!active || !payload || payload.length === 0) return null
              const item = payload[0].payload as BreakdownItem
              return (
                <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 px-3 py-2.5 rounded-xl shadow-xl outline-none">
                  <p className="text-xs font-bold text-slate-900 dark:text-white">{item.name}</p>
                  <p className="text-sm font-bold text-blue-600 dark:text-blue-400 mt-0.5 tabular-nums">
                    {formatCurrency(item.value, currency)}
                  </p>
                  <p className="text-xs text-slate-600 dark:text-slate-300 mt-0.5">
                    {item.pct.toFixed(1)}% of portfolio
                  </p>
                </div>
              )
            }}
          />
          <Bar dataKey="pct" radius={[0, 4, 4, 0]} maxBarSize={28}>
            {data.map((item, i) => (
              <Cell key={item.name} fill={item.color ?? CHART_COLORS[i % CHART_COLORS.length]} />
            ))}
          </Bar>
        </BarChart>
      </ResponsiveContainer>
    </div>
  )
}
