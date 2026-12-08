'use client'

import { useState, useMemo } from 'react'
import { X, Check } from 'lucide-react'
import { formatCurrency } from '@/lib/utils'
import type { HoldingWithAnalytics, TradeOrder } from '@/types'
import ModalPortal from '../ModalPortal'

interface Props {
  order: TradeOrder
  baseCurrency: string
  onClose: () => void
  onExecuted: (summary: string) => void
}

function estimateQuantity(order: TradeOrder, holding: HoldingWithAnalytics): number {
  if (!holding || holding.effectivePrice <= 0) return 0
  const fxRatio =
    holding.marketValueBase > 0 ? holding.marketValue / holding.marketValueBase : 1
  const amountInHoldingCcy = order.amount * fxRatio
  let qty = amountInHoldingCcy / holding.effectivePrice
  if (order.action === 'SELL') {
    qty = Math.min(qty, holding.quantity)
  }
  return Number(Math.max(0, qty).toFixed(4))
}

export default function RebalanceTradeModal({
  order,
  baseCurrency,
  onClose,
  onExecuted,
}: Props) {
  const [holdingId, setHoldingId] = useState(order.holdings[0]?.id ?? '')
  const selectedHolding = useMemo(
    () => order.holdings.find(h => h.id === holdingId) ?? order.holdings[0],
    [holdingId, order.holdings]
  )

  const [quantity, setQuantity] = useState<number>(() =>
    selectedHolding ? estimateQuantity(order, selectedHolding) : 0
  )
  const [price, setPrice] = useState<number>(() => selectedHolding?.effectivePrice ?? 0)
  const [fees, setFees] = useState<number>(0)
  const [date, setDate] = useState(() => new Date().toISOString().split('T')[0])
  const [notes, setNotes] = useState(`Rebalance: ${order.label}`)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const handleHoldingChange = (newId: string) => {
    setHoldingId(newId)
    const h = order.holdings.find(x => x.id === newId)
    if (h) {
      setPrice(h.effectivePrice)
      setQuantity(estimateQuantity(order, h))
    }
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!selectedHolding) return
    setSaving(true)
    setError(null)
    try {
      const res = await fetch(`/api/holdings/${selectedHolding.id}/transactions`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          type: order.action,
          quantity,
          price,
          fees,
          date,
          notes: notes || null,
        }),
      })
      const json = await res.json()
      if (!res.ok) {
        throw new Error(typeof json.error === 'string' ? json.error : 'Failed to log trade')
      }
      onExecuted(
        `Logged ${order.action} ${quantity} ${selectedHolding.ticker || selectedHolding.assetName}`
      )
      onClose()
    } catch (err: any) {
      setError(err.message ?? 'Failed to log trade')
    } finally {
      setSaving(false)
    }
  }

  if (!selectedHolding) return null

  const isBuy = order.action === 'BUY'

  return (
    <ModalPortal>
      <div className="modal-overlay">
      <div className="modal-container max-w-lg">
        <div className="flex items-center justify-between mb-4">
          <div className="flex items-center gap-2.5">
            <span
              className={`px-2.5 py-1 rounded-md text-xs font-black uppercase tracking-wider ${
                isBuy
                  ? 'bg-emerald-100 text-emerald-700 dark:bg-emerald-900/40 dark:text-emerald-300'
                  : 'bg-rose-100 text-rose-700 dark:bg-rose-900/40 dark:text-rose-300'
              }`}
            >
              {order.action}
            </span>
            <div>
              <h2 className="text-lg font-bold text-slate-900 dark:text-white">Log Rebalance Trade</h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {order.label} · Target {formatCurrency(order.amount, baseCurrency)}
              </p>
            </div>
          </div>
          <button onClick={onClose} className="btn-ghost p-2">
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label className="label">Holding in Bucket</label>
            <select
              className="input"
              value={holdingId}
              onChange={e => handleHoldingChange(e.target.value)}
            >
              {order.holdings.map(h => (
                <option key={h.id} value={h.id}>
                  {h.assetName} {h.ticker ? `(${h.ticker})` : ''} — Qty {h.quantity.toLocaleString()}
                </option>
              ))}
            </select>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="label">Quantity *</label>
              <input
                type="number"
                step="any"
                min="0"
                onWheel={e => e.currentTarget.blur()}
                required
                className="input font-mono"
                value={quantity || ''}
                onChange={e => setQuantity(parseFloat(e.target.value) || 0)}
              />
            </div>
            <div>
              <label className="label">Price ({selectedHolding.currency}) *</label>
              <input
                type="number"
                step="any"
                min="0"
                onWheel={e => e.currentTarget.blur()}
                required
                className="input font-mono"
                value={price || ''}
                onChange={e => setPrice(parseFloat(e.target.value) || 0)}
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="label">Fees ({selectedHolding.currency})</label>
              <input
                type="number"
                step="any"
                min="0"
                onWheel={e => e.currentTarget.blur()}
                className="input font-mono"
                value={fees || ''}
                onChange={e => setFees(parseFloat(e.target.value) || 0)}
              />
            </div>
            <div>
              <label className="label">Trade Date *</label>
              <input
                type="date"
                required
                className="input"
                value={date}
                onChange={e => setDate(e.target.value)}
              />
            </div>
          </div>

          <div>
            <label className="label">Notes</label>
            <input
              className="input"
              value={notes}
              onChange={e => setNotes(e.target.value)}
            />
          </div>

          <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 flex items-center justify-between text-xs">
            <span className="text-slate-500 dark:text-slate-400">Estimated Trade Value</span>
            <span className="font-bold text-slate-900 dark:text-white tabular-nums">
              {formatCurrency(quantity * price + (isBuy ? fees : -fees), selectedHolding.currency)}
            </span>
          </div>

          {error && (
            <p className="text-red-500 text-sm bg-red-50 dark:bg-red-950/30 px-3 py-2 rounded-lg">
              {error}
            </p>
          )}

          <div className="flex gap-3 pt-1">
            <button type="button" onClick={onClose} className="btn-secondary flex-1">
              Cancel
            </button>
            <button type="submit" disabled={saving || quantity <= 0} className="btn-primary flex-1">
              <Check className="w-4 h-4" />
              {saving ? 'Logging...' : `Confirm ${order.action}`}
            </button>
          </div>
        </form>
      </div>
      </div>
    </ModalPortal>
  )
}
