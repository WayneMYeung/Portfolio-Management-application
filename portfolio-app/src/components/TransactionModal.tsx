// src/components/TransactionModal.tsx
import { useState, useEffect, useCallback } from 'react'
import { X, Plus, Trash2, Edit2 } from 'lucide-react'
import { formatCurrency, getGainLossColor } from '@/lib/utils'
import { getTransactionTotal, type ComputedPosition } from '@/lib/transactions'
import type { Holding } from '@/types'
import ModalPortal from './ModalPortal'

interface Transaction {
  id: string
  type: string
  quantity: number
  price: number
  fees: number
  date: string
  notes?: string | null
}

const emptyForm = () => ({
  type: 'BUY',
  quantity: 0,
  price: 0,
  fees: 0,
  date: new Date().toISOString().split('T')[0],
  notes: '',
})

export default function TransactionModal({
  holding,
  onClose,
  onUpdated,
}: {
  holding: Holding
  onClose: () => void
  onUpdated: () => void
}) {
  const [transactions, setTransactions] = useState<Transaction[]>([])
  const [summary, setSummary] = useState<ComputedPosition | null>(null)
  const [loading, setLoading] = useState(true)
  const [showForm, setShowForm] = useState(false)
  const [editingId, setEditingId] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [formData, setFormData] = useState(emptyForm)

  const loadTransactions = useCallback(async () => {
    setLoading(true)
    try {
      const res = await fetch(`/api/holdings/${holding.id}/transactions`)
      const json = await res.json()
      setTransactions(json.data ?? [])
      setSummary(json.summary ?? null)
    } finally {
      setLoading(false)
    }
  }, [holding.id])

  useEffect(() => {
    loadTransactions()
  }, [loadTransactions])

  const openAdd = () => {
    setEditingId(null)
    setFormData(emptyForm())
    setError(null)
    setShowForm(true)
  }

  const openEdit = (t: Transaction) => {
    setEditingId(t.id)
    setFormData({
      type: t.type,
      quantity: t.quantity,
      price: t.price,
      fees: t.fees,
      date: new Date(t.date).toISOString().split('T')[0],
      notes: t.notes ?? '',
    })
    setError(null)
    setShowForm(true)
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    setSaving(true)
    setError(null)
    try {
      const payload = {
        ...formData,
        quantity: formData.type === 'DIVIDEND' ? formData.quantity || 0 : formData.quantity,
        notes: formData.notes || null,
      }
      const url = editingId
        ? `/api/holdings/${holding.id}/transactions/${editingId}`
        : `/api/holdings/${holding.id}/transactions`
      const res = await fetch(url, {
        method: editingId ? 'PATCH' : 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      })
      const json = await res.json()
      if (!res.ok) {
        throw new Error(typeof json.error === 'string' ? json.error : 'Failed to save transaction')
      }
      setShowForm(false)
      setEditingId(null)
      setFormData(emptyForm())
      await loadTransactions()
      onUpdated()
    } catch (err: any) {
      setError(err.message ?? 'Failed to save transaction')
    } finally {
      setSaving(false)
    }
  }

  const handleDelete = async (txId: string) => {
    if (!confirm('Delete this transaction and recalculate holding cost basis?')) return
    setError(null)
    const res = await fetch(`/api/holdings/${holding.id}/transactions/${txId}`, {
      method: 'DELETE',
    })
    const json = await res.json()
    if (!res.ok) {
      setError(typeof json.error === 'string' ? json.error : 'Failed to delete transaction')
      return
    }
    await loadTransactions()
    onUpdated()
  }

  const isDividend = formData.type === 'DIVIDEND'

  return (
    <ModalPortal>
      <div className="modal-overlay">
      <div className="modal-container max-w-2xl">
        <div className="flex items-center justify-between mb-4">
          <div>
            <h2 className="text-xl font-bold text-slate-900 dark:text-white">Transaction History</h2>
            <p className="text-sm text-slate-500">
              {holding.assetName} {holding.ticker ? `(${holding.ticker})` : ''}
            </p>
          </div>
          <button onClick={onClose} className="btn-ghost p-2">
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Position summary bar */}
        {summary && (
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 mb-4 p-3 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-100 dark:border-slate-800 text-xs">
            <div>
              <p className="text-slate-400 uppercase font-semibold">Held Qty</p>
              <p className="font-bold text-slate-900 dark:text-white tabular-nums mt-0.5">
                {summary.quantity.toLocaleString()}
              </p>
            </div>
            <div>
              <p className="text-slate-400 uppercase font-semibold">Avg Cost</p>
              <p className="font-bold text-slate-900 dark:text-white tabular-nums mt-0.5">
                {formatCurrency(summary.purchasePrice, holding.currency)}
              </p>
            </div>
            <div>
              <p className="text-slate-400 uppercase font-semibold">Realized P&L</p>
              <p className={`font-bold tabular-nums mt-0.5 ${getGainLossColor(summary.realizedGainLoss)}`}>
                {formatCurrency(summary.realizedGainLoss, holding.currency)}
              </p>
            </div>
            <div>
              <p className="text-slate-400 uppercase font-semibold">Dividends</p>
              <p className="font-bold text-blue-600 dark:text-blue-400 tabular-nums mt-0.5">
                {formatCurrency(summary.totalDividends, holding.currency)}
              </p>
            </div>
          </div>
        )}

        {error && (
          <div className="mb-4 p-3 rounded-xl bg-red-50 dark:bg-red-950/30 border border-red-200 dark:border-red-800 text-red-600 dark:text-red-400 text-sm">
            {error}
          </div>
        )}

        {showForm ? (
          <form
            onSubmit={handleSubmit}
            className="bg-slate-50 dark:bg-slate-800/50 p-4 rounded-xl mb-6 border border-slate-100 dark:border-slate-800 space-y-4"
          >
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold uppercase tracking-wider text-slate-500">
                {editingId ? 'Edit Transaction' : 'New Transaction'}
              </span>
            </div>
            <div className="grid grid-cols-2 gap-4">
              <div>
                <label className="label">Type</label>
                <select
                  className="input"
                  value={formData.type}
                  onChange={e => setFormData({ ...formData, type: e.target.value })}
                >
                  <option value="BUY">BUY</option>
                  <option value="SELL">SELL</option>
                  <option value="DIVIDEND">DIVIDEND</option>
                </select>
              </div>
              <div>
                <label className="label">Date</label>
                <input
                  type="date"
                  className="input"
                  required
                  value={formData.date}
                  onChange={e => setFormData({ ...formData, date: e.target.value })}
                />
              </div>
            </div>

            <div className="grid grid-cols-3 gap-4">
              <div>
                <label className="label">{isDividend ? 'Shares (optional)' : 'Quantity'}</label>
                <input
                  type="number"
                  step="any"
                  min="0"
                  onWheel={e => e.currentTarget.blur()}
                  className="input"
                  required={!isDividend}
                  value={formData.quantity || ''}
                  placeholder={isDividend ? '0 for lump sum' : '0'}
                  onChange={e =>
                    setFormData({ ...formData, quantity: parseFloat(e.target.value) || 0 })
                  }
                />
              </div>
              <div>
                <label className="label">
                  {isDividend && formData.quantity <= 0
                    ? `Dividend (${holding.currency})`
                    : isDividend
                    ? `Per Share (${holding.currency})`
                    : `Price (${holding.currency})`}
                </label>
                <input
                  type="number"
                  step="any"
                  min="0"
                  onWheel={e => e.currentTarget.blur()}
                  className="input"
                  required
                  value={formData.price || ''}
                  onChange={e =>
                    setFormData({ ...formData, price: parseFloat(e.target.value) || 0 })
                  }
                />
              </div>
              <div>
                <label className="label">Fees</label>
                <input
                  type="number"
                  step="any"
                  min="0"
                  onWheel={e => e.currentTarget.blur()}
                  className="input"
                  value={formData.fees || ''}
                  onChange={e =>
                    setFormData({ ...formData, fees: parseFloat(e.target.value) || 0 })
                  }
                />
              </div>
            </div>

            <div>
              <label className="label">Notes (Optional)</label>
              <textarea
                className="input"
                rows={2}
                value={formData.notes}
                onChange={e => setFormData({ ...formData, notes: e.target.value })}
              />
            </div>

            <div className="flex gap-2 justify-end pt-2">
              <button
                type="button"
                onClick={() => {
                  setShowForm(false)
                  setEditingId(null)
                }}
                className="btn-secondary"
              >
                Cancel
              </button>
              <button type="submit" disabled={saving} className="btn-primary">
                {saving ? 'Saving...' : editingId ? 'Save Changes' : 'Add Transaction'}
              </button>
            </div>
          </form>
        ) : (
          <div className="mb-4">
            <button onClick={openAdd} className="btn-primary w-full justify-center">
              <Plus className="w-4 h-4" /> Add Transaction
            </button>
          </div>
        )}

        <div className="overflow-y-auto max-h-[360px] rounded-xl border border-slate-100 dark:border-slate-800">
          <table className="w-full text-sm">
            <thead className="bg-slate-50 dark:bg-slate-800 text-slate-500 uppercase text-[10px] tracking-wider font-bold">
              <tr>
                <th className="px-4 py-3 text-left">Date</th>
                <th className="px-4 py-3 text-left">Type</th>
                <th className="px-4 py-3 text-right">Qty</th>
                <th className="px-4 py-3 text-right">Price</th>
                <th className="px-4 py-3 text-right">Net Total</th>
                <th className="px-4 py-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {loading ? (
                <tr>
                  <td colSpan={6} className="text-center py-8 text-slate-400">
                    Loading...
                  </td>
                </tr>
              ) : transactions.length === 0 ? (
                <tr>
                  <td colSpan={6} className="text-center py-8 text-slate-400">
                    No transactions found
                  </td>
                </tr>
              ) : (
                transactions.map(t => {
                  const total = getTransactionTotal(t)
                  return (
                    <tr
                      key={t.id}
                      className="hover:bg-slate-50 dark:hover:bg-slate-800/50 transition-colors"
                    >
                      <td className="px-4 py-3 font-medium whitespace-nowrap">
                        {new Date(t.date).toLocaleDateString()}
                      </td>
                      <td className="px-4 py-3">
                        <span
                          className={`px-1.5 py-0.5 rounded text-[10px] font-bold ${
                            t.type === 'BUY'
                              ? 'bg-green-100 text-green-700 dark:bg-green-900/30 dark:text-green-400'
                              : t.type === 'SELL'
                              ? 'bg-red-100 text-red-700 dark:bg-red-900/30 dark:text-red-400'
                              : 'bg-blue-100 text-blue-700 dark:bg-blue-900/30 dark:text-blue-400'
                          }`}
                        >
                          {t.type}
                        </span>
                      </td>
                      <td className="px-4 py-3 text-right font-mono">
                        {t.quantity > 0 ? t.quantity.toLocaleString() : '—'}
                      </td>
                      <td className="px-4 py-3 text-right font-mono">
                        {formatCurrency(t.price, holding.currency)}
                      </td>
                      <td className="px-4 py-3 text-right font-bold tabular-nums">
                        {formatCurrency(total, holding.currency)}
                      </td>
                      <td className="px-4 py-3 text-right">
                        <div className="flex items-center justify-end gap-1">
                          <button
                            onClick={() => openEdit(t)}
                            className="btn-ghost p-1"
                            title="Edit transaction"
                          >
                            <Edit2 className="w-3.5 h-3.5" />
                          </button>
                          <button
                            onClick={() => handleDelete(t.id)}
                            className="btn-ghost p-1 text-red-500"
                            title="Delete transaction"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  )
                })
              )}
            </tbody>
          </table>
        </div>
      </div>
      </div>
    </ModalPortal>
  )
}
