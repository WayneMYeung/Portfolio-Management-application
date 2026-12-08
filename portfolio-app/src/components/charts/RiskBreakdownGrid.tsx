'use client'

import BreakdownChart from '@/components/charts/BreakdownChart'
import { getRiskLevelColor } from '@/lib/classification'
import type { PortfolioAnalytics } from '@/types'

interface Props {
  analytics: PortfolioAnalytics
  currency: string
}

export default function RiskBreakdownGrid({ analytics, currency }: Props) {
  const riskData = (analytics.riskLevelBreakdown ?? []).map(r => ({
    name: r.name,
    value: r.value,
    pct: r.pct,
    color: getRiskLevelColor(r.level),
  }))

  const defensivePct = (analytics.riskLevelBreakdown ?? [])
    .filter(r => r.level <= 3)
    .reduce((s, r) => s + r.pct, 0)
  const growthPct = Math.max(0, 100 - defensivePct)

  return (
    <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
      <div className="card">
        <div className="card-header">
          <h2 className="font-semibold text-slate-800 dark:text-slate-200">Entity Breakdown</h2>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Custodian allocation (IBKR, RBC, HSBC)
          </p>
        </div>
        <div className="card-body">
          <BreakdownChart
            data={analytics.entityBreakdown ?? []}
            currency={currency}
            emptyLabel="Tag holdings with an entity"
          />
        </div>
      </div>

      <div className="card">
        <div className="card-header">
          <h2 className="font-semibold text-slate-800 dark:text-slate-200">Domicile Risk</h2>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Geographical exposure by asset domicile
          </p>
        </div>
        <div className="card-body">
          <BreakdownChart data={analytics.domicileBreakdown ?? []} currency={currency} />
        </div>
      </div>

      <div className="card">
        <div className="card-header flex items-start justify-between gap-2">
          <div>
            <h2 className="font-semibold text-slate-800 dark:text-slate-200">Asset Risk Tiers</h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              L1 Cash → L5 Derivatives
            </p>
          </div>
          <span className="badge bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300 text-[10px]">
            L1-3: {defensivePct.toFixed(0)}% · L4-5: {growthPct.toFixed(0)}%
          </span>
        </div>
        <div className="card-body">
          <BreakdownChart data={riskData} currency={currency} />
        </div>
      </div>
    </div>
  )
}
