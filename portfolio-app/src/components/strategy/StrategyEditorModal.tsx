'use client'

import { useState } from 'react'
import { X, Plus, Trash2, Save } from 'lucide-react'
import { ASSET_TYPES, getAssetTypeLabel } from '@/lib/utils'
import { StrategyEvaluator } from '@/lib/strategy-evaluator'
import type { AssetType, InvestmentStrategy, StrategyBucket, StrategyLeaf } from '@/types'
import ModalPortal from '../ModalPortal'

interface EditableLeaf {
  id: string
  label: string
  weightPct: number
  assetType: AssetType | ''
  tickersText: string
  keywordsText: string
}

interface Props {
  portfolioId: string
  initialStrategy?: InvestmentStrategy | null
  mode: 'create' | 'edit' | 'clone'
  onClose: () => void
  onSaved: (saved: InvestmentStrategy) => void
}

function toEditableLeaves(strategy?: InvestmentStrategy | null): EditableLeaf[] {
  if (!strategy) {
    return [
      { id: 'equities', label: 'Equities', weightPct: 60, assetType: 'STOCK', tickersText: '', keywordsText: '' },
      { id: 'bonds', label: 'Bonds / ETFs', weightPct: 30, assetType: 'ETF', tickersText: 'BND, AGG', keywordsText: 'Bond' },
      { id: 'cash', label: 'Cash Reserve', weightPct: 10, assetType: 'CASH', tickersText: '', keywordsText: '' },
    ]
  }
  const leaves = StrategyEvaluator.flattenStrategy(strategy.tree)
  return leaves.map(leaf => ({
    id: leaf.id,
    label: leaf.label,
    weightPct: Number((leaf.weight * 100).toFixed(2)),
    assetType: leaf.assetType ?? '',
    tickersText: (leaf.tickers ?? (leaf.ticker ? [leaf.ticker] : [])).join(', '),
    keywordsText: (leaf.keywords ?? []).join(', '),
  }))
}

export default function StrategyEditorModal({
  portfolioId,
  initialStrategy,
  mode,
  onClose,
  onSaved,
}: Props) {
  const [name, setName] = useState(
    mode === 'edit'
      ? initialStrategy?.name ?? ''
      : mode === 'clone' && initialStrategy
      ? `${initialStrategy.name} (Custom)`
      : ''
  )
  const [description, setDescription] = useState(initialStrategy?.description ?? '')
  const [leaves, setLeaves] = useState<EditableLeaf[]>(() => toEditableLeaves(initialStrategy))
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const totalPct = leaves.reduce((sum, l) => sum + (Number.isFinite(l.weightPct) ? l.weightPct : 0), 0)
  const weightValid = Math.abs(totalPct - 100) <= 0.1

  const addLeaf = () => {
    setLeaves(prev => [
      ...prev,
      {
        id: `bucket_${Date.now()}`,
        label: 'New Bucket',
        weightPct: Math.max(0, Number((100 - totalPct).toFixed(2))),
        assetType: '',
        tickersText: '',
        keywordsText: '',
      },
    ])
  }

  const updateLeaf = (index: number, patch: Partial<EditableLeaf>) => {
    setLeaves(prev => prev.map((item, i) => (i === index ? { ...item, ...patch } : item)))
  }

  const removeLeaf = (index: number) => {
    if (leaves.length <= 1) return
    setLeaves(prev => prev.filter((_, i) => i !== index))
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!weightValid) {
      setError(`Target weights must sum to 100% (currently ${totalPct.toFixed(1)}%).`)
      return
    }

    setSaving(true)
    setError(null)

    const children: StrategyLeaf[] = leaves.map((l, idx) => {
      const tickers = l.tickersText
        .split(',')
        .map(s => s.trim().toUpperCase())
        .filter(Boolean)
      const keywords = l.keywordsText
        .split(',')
        .map(s => s.trim())
        .filter(Boolean)

      return {
        id: l.id.trim() || `bucket_${idx + 1}`,
        label: l.label.trim() || `Bucket ${idx + 1}`,
        weight: l.weightPct / 100,
        ...(l.assetType ? { assetType: l.assetType as AssetType } : {}),
        ...(tickers.length > 0 ? { tickers } : {}),
        ...(keywords.length > 0 ? { keywords } : {}),
      }
    })

    const tree: StrategyBucket = {
      id: 'root',
      label: name.trim(),
      weight: 1.0,
      children,
    }

    try {
      const isEdit = mode === 'edit' && initialStrategy
      const res = await fetch(isEdit ? `/api/strategies/${initialStrategy.id}` : '/api/strategies', {
        method: isEdit ? 'PUT' : 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ...(isEdit ? {} : { portfolioId }),
          name: name.trim(),
          description: description.trim() || null,
          tree,
        }),
      })
      const json = await res.json()
      if (!res.ok) {
        throw new Error(typeof json.error === 'string' ? json.error : 'Failed to save strategy')
      }
      onSaved(json.data)
      onClose()
    } catch (err: any) {
      setError(err.message ?? 'Failed to save strategy')
    } finally {
      setSaving(false)
    }
  }

  return (
    <ModalPortal>
      <div className="modal-overlay">
      <div className="modal-container max-w-3xl max-h-[90vh] overflow-y-auto">
        <div className="flex items-center justify-between mb-4">
          <h2 className="text-xl font-bold text-slate-900 dark:text-white">
            {mode === 'edit' ? 'Edit Custom Strategy' : mode === 'clone' ? 'Clone & Customize Strategy' : 'Create Custom Strategy'}
          </h2>
          <button onClick={onClose} className="btn-ghost p-2">
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="label">Strategy Name *</label>
              <input
                className="input"
                required
                placeholder="e.g. Family Growth 70/30"
                value={name}
                onChange={e => setName(e.target.value)}
              />
            </div>
            <div>
              <label className="label">Description</label>
              <input
                className="input"
                placeholder="Target allocation notes..."
                value={description}
                onChange={e => setDescription(e.target.value)}
              />
            </div>
          </div>

          <div className="flex items-center justify-between pt-2">
            <div>
              <h3 className="text-sm font-bold text-slate-800 dark:text-slate-200">Target Buckets</h3>
              <p className="text-xs text-slate-500">
                Match holdings by ticker, keyword, asset type fallback, or manual override.
              </p>
            </div>
            <div className="flex items-center gap-3">
              <span
                className={`text-xs font-bold px-2.5 py-1 rounded-full ${
                  weightValid
                    ? 'bg-emerald-100 text-emerald-700 dark:bg-emerald-900/30 dark:text-emerald-400'
                    : 'bg-amber-100 text-amber-700 dark:bg-amber-900/30 dark:text-amber-400'
                }`}
              >
                Total: {totalPct.toFixed(1)}%
              </span>
              <button type="button" onClick={addLeaf} className="btn-secondary text-xs py-1.5">
                <Plus className="w-3.5 h-3.5" /> Add Bucket
              </button>
            </div>
          </div>

          <div className="space-y-3">
            {leaves.map((leaf, index) => (
              <div
                key={leaf.id + index}
                className="p-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/40 space-y-2.5"
              >
                <div className="grid grid-cols-12 gap-2 items-end">
                  <div className="col-span-5">
                    <label className="label text-[11px]">Bucket Name *</label>
                    <input
                      className="input text-sm"
                      required
                      value={leaf.label}
                      onChange={e => updateLeaf(index, { label: e.target.value })}
                    />
                  </div>
                  <div className="col-span-3">
                    <label className="label text-[11px]">Target % *</label>
                    <input
                      type="number"
                      step="0.1"
                      min="0"
                      max="100"
                      onWheel={e => e.currentTarget.blur()}
                      className="input text-sm"
                      required
                      value={leaf.weightPct}
                      onChange={e =>
                        updateLeaf(index, { weightPct: parseFloat(e.target.value) || 0 })
                      }
                    />
                  </div>
                  <div className="col-span-3">
                    <label className="label text-[11px]">Asset Type Fallback</label>
                    <select
                      className="input text-sm"
                      value={leaf.assetType}
                      onChange={e => updateLeaf(index, { assetType: e.target.value as AssetType | '' })}
                    >
                      <option value="">None</option>
                      {ASSET_TYPES.map(t => (
                        <option key={t} value={t}>
                          {getAssetTypeLabel(t)}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div className="col-span-1 flex justify-end">
                    <button
                      type="button"
                      disabled={leaves.length <= 1}
                      onClick={() => removeLeaf(index)}
                      className="btn-ghost p-2 text-red-500 disabled:opacity-30"
                      title="Remove bucket"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  <div>
                    <label className="label text-[11px]">Tickers (comma-separated)</label>
                    <input
                      className="input text-xs font-mono"
                      placeholder="e.g. VOO, QQQ, 2800.HK"
                      value={leaf.tickersText}
                      onChange={e => updateLeaf(index, { tickersText: e.target.value })}
                    />
                  </div>
                  <div>
                    <label className="label text-[11px]">Keywords (comma-separated)</label>
                    <input
                      className="input text-xs"
                      placeholder="e.g. Gold, Treasury, Tech"
                      value={leaf.keywordsText}
                      onChange={e => updateLeaf(index, { keywordsText: e.target.value })}
                    />
                  </div>
                </div>
              </div>
            ))}
          </div>

          {error && (
            <p className="text-red-500 text-sm bg-red-50 dark:bg-red-950/30 px-3 py-2 rounded-lg">
              {error}
            </p>
          )}

          <div className="flex gap-3 pt-2">
            <button type="button" onClick={onClose} className="btn-secondary flex-1">
              Cancel
            </button>
            <button type="submit" disabled={saving || !weightValid} className="btn-primary flex-1">
              <Save className="w-4 h-4" />
              {saving ? 'Saving...' : mode === 'edit' ? 'Update Strategy' : 'Save Strategy'}
            </button>
          </div>
        </form>
      </div>
      </div>
    </ModalPortal>
  )
}
