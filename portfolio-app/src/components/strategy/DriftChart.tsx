import { DriftItem } from '@/types'
import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
  ReferenceLine,
  Cell
} from 'recharts'
import { formatCurrency } from '@/lib/utils'
import { buildSymmetricPercentTicks } from '@/lib/chart-ticks'

interface DriftChartProps {
  data: DriftItem[]
  currency: string
}

const CustomTooltip = ({ active, payload, label, currency }: any) => {
  if (active && payload && payload.length) {
    const item = payload[0].payload as DriftItem
    return (
      <div className="bg-white dark:bg-slate-900 p-3 rounded-xl shadow-xl border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-slate-100">
        <p className="font-bold text-slate-900 dark:text-white mb-2">{label}</p>
        <div className="space-y-1 text-xs">
          <p className="text-slate-600 dark:text-slate-300">Target: <span className="font-semibold text-slate-900 dark:text-white">{item.targetPct.toFixed(1)}%</span></p>
          <p className="text-slate-600 dark:text-slate-300">Actual: <span className="font-semibold text-slate-900 dark:text-white">{item.actualPct.toFixed(1)}%</span></p>
          <p className="text-slate-600 dark:text-slate-300">Drift: <span className={`font-bold ${item.driftPct > 0 ? 'text-emerald-600 dark:text-emerald-400' : item.driftPct < 0 ? 'text-rose-600 dark:text-rose-400' : 'text-slate-600 dark:text-slate-400'}`}>{(item.driftPct > 0 ? '+' : '')}{item.driftPct.toFixed(2)}%</span></p>
          <p className="text-slate-600 dark:text-slate-300">Value: <span className="font-semibold text-slate-900 dark:text-white">{formatCurrency(item.driftValue, currency)}</span></p>
        </div>
      </div>
    )
  }
  return null
}

export default function DriftChart({ data, currency }: DriftChartProps) {
  if (!data || data.length === 0) {
    return <div className="h-64 flex items-center justify-center text-slate-400">No drift data available</div>
  }

  const maxDrift = Math.max(...data.map(d => Math.abs(d.driftPct)), 5)
  const { domain, ticks } = buildSymmetricPercentTicks(maxDrift)

  return (
    <div className="h-[400px] w-full">
      <ResponsiveContainer width="100%" height="100%">
        <BarChart
          data={data}
          layout="vertical"
          margin={{ top: 20, right: 30, left: 40, bottom: 5 }}
        >
          <CartesianGrid strokeDasharray="3 3" horizontal={false} stroke="#334155" opacity={0.2} />
          <XAxis
            type="number"
            domain={domain}
            ticks={ticks}
            tickFormatter={(val) => `${Math.round(val)}%`}
            stroke="#64748b"
            fontSize={12}
          />
          <YAxis 
            dataKey="label" 
            type="category" 
            stroke="#64748b" 
            fontSize={12} 
            width={120} 
            tick={{ fill: '#64748b' }}
          />
          <Tooltip content={<CustomTooltip currency={currency} />} cursor={{ fill: 'transparent' }} />
          <ReferenceLine x={0} stroke="#94a3b8" />
          <Bar dataKey="driftPct" radius={[0, 4, 4, 0]}>
            {data.map((entry, index) => (
              <Cell key={`cell-${index}`} fill={entry.driftPct > 0 ? '#10b981' : '#f43f5e'} />
            ))}
          </Bar>
        </BarChart>
      </ResponsiveContainer>
    </div>
  )
}
