'use client'
// src/components/PortfolioModal.tsx
import { useState } from 'react'
import { X, Save, ChevronDown, ChevronUp } from 'lucide-react'
import { CURRENCIES } from '@/lib/utils'
import { parseAlertThresholds } from '@/lib/alerts'
import type { Portfolio, Currency } from '@/types'
import ModalPortal from './ModalPortal'

interface Props {
  portfolio: Portfolio | null
  onClose: () => void
  onSaved: () => void
}

export default function PortfolioModal({ portfolio, onClose, onSaved }: Props) {
  const initialThresholds = parseAlertThresholds(portfolio?.alertConfig)
  const [form, setForm] = useState({
    name: portfolio?.name ?? '',
    ownerName: portfolio?.ownerName ?? '',
    baseCurrency: portfolio?.baseCurrency ?? 'USD',
    description: portfolio?.description ?? '',
  })
  const [thresholds, setThresholds] = useState(initialThresholds)
  const [showAlerts, setShowAlerts] = useState(Boolean(portfolio?.alertConfig))
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    setLoading(true)
    setError('')

    try {
      const url = portfolio ? `/api/portfolios/${portfolio.id}` : '/api/portfolios'
      const method = portfolio ? 'PATCH' : 'POST'
      const res = await fetch(url, {
        method,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ...form,
          alertConfig: JSON.stringify(thresholds),
        }),
      })
      if (!res.ok) {
        const data = await res.json()
        throw new Error(data.error?.toString() ?? 'Save failed')
      }
      onSaved()
      onClose()
    } catch (err: any) {
      setError(err.message)
    } finally {
      setLoading(false)
    }
  }

  return (
    <ModalPortal>
      <div className="fixed inset-0 !m-0 z-[100] flex items-center justify-center p-4">
      <div className="absolute inset-0 bg-black/55 backdrop-blur-sm" onClick={onClose} />
      <form
        onSubmit={handleSubmit}
        className="relative bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl shadow-2xl w-full max-w-lg max-h-[90vh] flex flex-col overflow-hidden animate-slide-in"
      >
        {/* Fixed Header */}
        <div className="shrink-0 flex items-center justify-between px-5 py-4 border-b border-slate-200 dark:border-slate-800">
          <h2 className="font-semibold text-lg text-slate-900 dark:text-white">
            {portfolio ? 'Edit Portfolio' : 'New Portfolio'}
          </h2>
          <button type="button" onClick={onClose} className="btn-ghost p-1.5">
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Scrollable Body */}
        <div className="flex-1 overflow-y-auto p-5 space-y-3.5">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="label">Portfolio Name *</label>
              <input
                className="input"
                placeholder="e.g. Growth Portfolio"
                value={form.name}
                onChange={e => setForm(f => ({ ...f, name: e.target.value }))}
                required
              />
            </div>
            <div>
              <label className="label">Owner Name *</label>
              <input
                className="input"
                placeholder="e.g. Wayne"
                value={form.ownerName}
                onChange={e => setForm(f => ({ ...f, ownerName: e.target.value }))}
                required
              />
            </div>
          </div>

          <div>
            <label className="label">Base Currency *</label>
            <select
              className="input"
              value={form.baseCurrency}
              onChange={e => setForm(f => ({ ...f, baseCurrency: e.target.value as Currency }))}
            >
              {CURRENCIES.map(c => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="label">Description</label>
            <textarea
              className="input resize-none"
              rows={2}
              placeholder="Optional notes about this portfolio..."
              value={form.description}
              onChange={e => setForm(f => ({ ...f, description: e.target.value }))}
            />
          </div>

          {/* Collapsible Alert Thresholds */}
          <div className="pt-2 border-t border-slate-100 dark:border-slate-800">
            <button
              type="button"
              onClick={() => setShowAlerts(v => !v)}
              className="w-full flex items-center justify-between py-1 text-left"
            >
              <div>
                <span className="text-xs font-bold uppercase tracking-wider text-slate-600 dark:text-slate-300">
                  Alert Thresholds
                </span>
                <span className="ml-2 text-[11px] text-slate-400">
                  ({thresholds.concentrationPct}% conc · {thresholds.driftPct}% drift · -{thresholds.drawdownPct}% drop)
                </span>
              </div>
              {showAlerts ? (
                <ChevronUp className="w-4 h-4 text-slate-400" />
              ) : (
                <ChevronDown className="w-4 h-4 text-slate-400" />
              )}
            </button>

            {showAlerts && (
              <div className="grid grid-cols-2 gap-2.5 mt-2.5">
                <div>
                  <label className="label text-[11px]">Max Concentration (%)</label>
                  <input
                    type="number"
                    min="1"
                    max="100"
                    onWheel={e => e.currentTarget.blur()}
                    className="input text-sm"
                    value={thresholds.concentrationPct}
                    onChange={e =>
                      setThresholds(t => ({ ...t, concentrationPct: parseFloat(e.target.value) || 30 }))
                    }
                  />
                </div>
                <div>
                  <label className="label text-[11px]">Strategy Drift (%)</label>
                  <input
                    type="number"
                    min="1"
                    max="100"
                    onWheel={e => e.currentTarget.blur()}
                    className="input text-sm"
                    value={thresholds.driftPct}
                    onChange={e =>
                      setThresholds(t => ({ ...t, driftPct: parseFloat(e.target.value) || 5 }))
                    }
                  />
                </div>
                <div>
                  <label className="label text-[11px]">Drawdown Alert (%)</label>
                  <input
                    type="number"
                    min="1"
                    max="100"
                    onWheel={e => e.currentTarget.blur()}
                    className="input text-sm"
                    value={thresholds.drawdownPct}
                    onChange={e =>
                      setThresholds(t => ({ ...t, drawdownPct: parseFloat(e.target.value) || 20 }))
                    }
                  />
                </div>
                <div>
                  <label className="label text-[11px]">Maturity Window (days)</label>
                  <input
                    type="number"
                    min="1"
                    max="365"
                    onWheel={e => e.currentTarget.blur()}
                    className="input text-sm"
                    value={thresholds.maturityDays}
                    onChange={e =>
                      setThresholds(t => ({ ...t, maturityDays: parseInt(e.target.value, 10) || 30 }))
                    }
                  />
                </div>
              </div>
            )}
          </div>

          {error && (
            <p className="text-red-500 text-sm bg-red-50 dark:bg-red-950/30 px-3 py-2 rounded-lg">
              {error}
            </p>
          )}
        </div>

        {/* Fixed Footer */}
        <div className="shrink-0 flex gap-3 px-5 py-4 border-t border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900">
          <button type="button" onClick={onClose} className="btn-secondary flex-1">
            Cancel
          </button>
          <button type="submit" disabled={loading} className="btn-primary flex-1">
            <Save className="w-4 h-4" />
            {loading ? 'Saving...' : portfolio ? 'Update' : 'Create'}
          </button>
        </div>
      </form>
      </div>
    </ModalPortal>
  )
}
