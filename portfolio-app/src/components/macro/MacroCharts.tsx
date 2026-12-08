'use client'

import {
  ResponsiveContainer,
  AreaChart,
  Area,
  LineChart,
  Line,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ReferenceLine,
  Legend,
} from 'recharts'
import type { MacroTimePoint } from '@/types'

interface ThresholdLine {
  y: number
  label: string
  color: string
}

interface Props {
  series: MacroTimePoint[]
  primaryLabel: string
  unit?: '%' | 'pts' | 'idx'
  color?: string
  secondarySeries?: MacroTimePoint[]
  secondaryLabel?: string
  secondaryColor?: string
  thresholds?: ThresholdLine[]
  height?: number
}

function formatVal(val: number, unit: '%' | 'pts' | 'idx'): string {
  if (unit === '%') return `${val.toFixed(2)}%`
  return val.toFixed(2)
}

export default function MacroLineChart({
  series,
  primaryLabel,
  unit = 'pts',
  color = '#3b82f6',
  secondarySeries,
  secondaryLabel,
  secondaryColor = '#f59e0b',
  thresholds = [],
  height = 220,
}: Props) {
  if (!series || series.length === 0) {
    return (
      <div
        style={{ height }}
        className="flex items-center justify-center text-xs text-slate-500 dark:text-slate-400"
      >
        Data temporarily unavailable
      </div>
    )
  }

  const secMap = new Map((secondarySeries ?? []).map(pt => [pt.date, pt.value]))
  const merged = series.map(pt => ({
    date: pt.date,
    primary: pt.value,
    ...(secondarySeries ? { secondary: secMap.get(pt.date) ?? null } : {}),
  }))

  const hasSecondary = Boolean(secondarySeries && secondarySeries.length > 0 && secondaryLabel)

  const renderTooltip = ({ active, payload }: any) => {
    if (!active || !payload || payload.length === 0) return null
    const row = payload[0].payload as { date: string; primary: number; secondary?: number | null }
    return (
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 px-3 py-2 rounded-xl shadow-xl text-xs space-y-1">
        <p className="font-bold text-slate-500 dark:text-slate-400 uppercase text-[10px]">
          {new Date(row.date).toLocaleDateString('en-US', {
            month: 'short',
            day: 'numeric',
            year: 'numeric',
          })}
        </p>
        <p className="font-bold text-slate-900 dark:text-white tabular-nums">
          <span style={{ color }}>{primaryLabel}:</span> {formatVal(row.primary, unit)}
        </p>
        {hasSecondary && row.secondary != null && (
          <p className="font-bold text-slate-900 dark:text-white tabular-nums">
            <span style={{ color: secondaryColor }}>{secondaryLabel}:</span>{' '}
            {formatVal(row.secondary, unit)}
          </p>
        )}
      </div>
    )
  }

  const gradId = `macroGrad-${primaryLabel.replace(/[^a-zA-Z0-9]/g, '')}`

  if (hasSecondary) {
    return (
      <div style={{ height }} className="w-full">
        <ResponsiveContainer width="100%" height="100%">
          <LineChart data={merged} margin={{ top: 8, right: 12, left: 0, bottom: 0 }}>
            <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="rgba(148,163,184,0.2)" />
            <XAxis
              dataKey="date"
              axisLine={false}
              tickLine={false}
              minTickGap={28}
              tick={{ fontSize: 11, fill: '#94a3b8' }}
              tickFormatter={d =>
                new Date(d).toLocaleDateString('en-US', { month: 'short', day: 'numeric' })
              }
            />
            <YAxis
              axisLine={false}
              tickLine={false}
              domain={['auto', 'auto']}
              width={44}
              tick={{ fontSize: 11, fill: '#94a3b8' }}
              tickFormatter={v => (unit === '%' ? `${Number(v).toFixed(1)}%` : String(Number(v).toFixed(1)))}
            />
            {thresholds.map(t => (
              <ReferenceLine
                key={t.label}
                y={t.y}
                stroke={t.color}
                strokeDasharray="4 4"
                label={{ value: t.label, position: 'insideTopRight', fill: t.color, fontSize: 10 }}
              />
            ))}
            <Tooltip content={renderTooltip} />
            <Legend
              formatter={val => (
                <span className="text-xs text-slate-600 dark:text-slate-300">{val}</span>
              )}
            />
            <Line
              type="monotone"
              dataKey="primary"
              name={primaryLabel}
              stroke={color}
              strokeWidth={2}
              dot={false}
            />
            <Line
              type="monotone"
              dataKey="secondary"
              name={secondaryLabel}
              stroke={secondaryColor}
              strokeWidth={2}
              dot={false}
              connectNulls
            />
          </LineChart>
        </ResponsiveContainer>
      </div>
    )
  }

  return (
    <div style={{ height }} className="w-full">
      <ResponsiveContainer width="100%" height="100%">
        <AreaChart data={merged} margin={{ top: 8, right: 12, left: 0, bottom: 0 }}>
          <defs>
            <linearGradient id={gradId} x1="0" y1="0" x2="0" y2="1">
              <stop offset="5%" stopColor={color} stopOpacity={0.28} />
              <stop offset="95%" stopColor={color} stopOpacity={0} />
            </linearGradient>
          </defs>
          <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="rgba(148,163,184,0.2)" />
          <XAxis
            dataKey="date"
            axisLine={false}
            tickLine={false}
            minTickGap={28}
            tick={{ fontSize: 11, fill: '#94a3b8' }}
            tickFormatter={d =>
              new Date(d).toLocaleDateString('en-US', { month: 'short', day: 'numeric' })
            }
          />
          <YAxis
            axisLine={false}
            tickLine={false}
            domain={['auto', 'auto']}
            width={44}
            tick={{ fontSize: 11, fill: '#94a3b8' }}
            tickFormatter={v => (unit === '%' ? `${Number(v).toFixed(1)}%` : String(Number(v).toFixed(1)))}
          />
          {thresholds.map(t => (
            <ReferenceLine
              key={t.label}
              y={t.y}
              stroke={t.color}
              strokeDasharray="4 4"
              label={{ value: t.label, position: 'insideTopRight', fill: t.color, fontSize: 10 }}
            />
          ))}
          <Tooltip content={renderTooltip} />
          <Area
            type="monotone"
            dataKey="primary"
            name={primaryLabel}
            stroke={color}
            strokeWidth={2}
            fill={`url(#${gradId})`}
          />
        </AreaChart>
      </ResponsiveContainer>
    </div>
  )
}
