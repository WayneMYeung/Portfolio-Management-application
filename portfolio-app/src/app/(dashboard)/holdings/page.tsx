'use client'
// src/app/(dashboard)/holdings/page.tsx
import { Suspense, useCallback, useEffect, useMemo, useState } from 'react'
import { Plus, Search, Edit2, Trash2, RefreshCw, Upload, Download, List, Layers } from 'lucide-react'
import { formatCurrency, formatPct, getGainLossColor, getAssetTypeLabel, ASSET_TYPES } from '@/lib/utils'
import { inferRiskLevel, RISK_LEVELS } from '@/lib/classification'
import type { Holding, Portfolio } from '@/types'
import HoldingModal from '@/components/HoldingModal'
import TransactionModal from '@/components/TransactionModal'
import CsvImportModal from '@/components/CsvImportModal'
import { useSearchParams } from 'next/navigation'

function HoldingsContent() {
  const searchParams = useSearchParams()
  const defaultPortfolioId = searchParams.get('portfolio')

  const [portfolios, setPortfolios] = useState<Portfolio[]>([])
  const [holdings, setHoldings] = useState<Holding[]>([])
  const [loading, setLoading] = useState(true)
  const [filterPortfolio, setFilterPortfolio] = useState(defaultPortfolioId ?? '')
  const [filterType, setFilterType] = useState('')
  const [filterEntity, setFilterEntity] = useState('')
  const [groupByEntity, setGroupByEntity] = useState(false)
  const [search, setSearch] = useState('')
  const [modalOpen, setModalOpen] = useState(false)
  const [importOpen, setImportOpen] = useState(false)
  const [editingHolding, setEditingHolding] = useState<Holding | null>(null)
  const [transactionHolding, setTransactionHolding] = useState<Holding | null>(null)
  const [refreshing, setRefreshing] = useState(false)

  useEffect(() => {
    fetch('/api/portfolios')
      .then(r => r.json())
      .then(({ data }) => setPortfolios(data ?? []))
  }, [])

  const loadHoldings = useCallback(() => {
    const params = filterPortfolio ? `?portfolioId=${filterPortfolio}` : ''
    setLoading(true)
    fetch(`/api/holdings${params}`)
      .then(r => r.json())
      .then(({ data }) => setHoldings(data ?? []))
      .finally(() => setLoading(false))
  }, [filterPortfolio])

  useEffect(() => {
    loadHoldings()
  }, [loadHoldings])

  const handleDelete = async (id: string) => {
    if (!confirm('Remove this holding?')) return
    await fetch(`/api/holdings/${id}`, { method: 'DELETE' })
    setHoldings(h => h.filter(x => x.id !== id))
  }

  const refreshPrices = async () => {
    setRefreshing(true)
    await fetch('/api/market-data', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ portfolioId: filterPortfolio || undefined }),
    })
    loadHoldings()
    setRefreshing(false)
  }

  const getPortfolioName = (id: string) => portfolios.find(p => p.id === id)?.name ?? '-'
  const getEffectiveEntity = useCallback(
    (h: Holding) => h.entity?.trim() || 'Unassigned',
    []
  )

  const entities = useMemo(() => {
    const set = new Set<string>()
    for (const h of holdings) {
      set.add(getEffectiveEntity(h))
    }
    return Array.from(set).sort((a, b) => a.localeCompare(b))
  }, [holdings, getEffectiveEntity])

  const filtered = holdings.filter(h => {
    const matchSearch =
      !search ||
      h.assetName.toLowerCase().includes(search.toLowerCase()) ||
      h.ticker?.toLowerCase().includes(search.toLowerCase())
    const matchType = !filterType || h.assetType === filterType
    const matchEntity = !filterEntity || getEffectiveEntity(h) === filterEntity
    return matchSearch && matchType && matchEntity
  })

  const groupedHoldings = useMemo(() => {
    if (!groupByEntity) return [['All Holdings', filtered] as const]
    const map = new Map<string, Holding[]>()
    for (const h of filtered) {
      const key = getEffectiveEntity(h)
      map.set(key, [...(map.get(key) ?? []), h])
    }
    return Array.from(map.entries()).sort(([a], [b]) => a.localeCompare(b))
  }, [filtered, groupByEntity, getEffectiveEntity])

  const renderRows = (rows: Holding[]) =>
    rows.map(h => {
      const effectivePrice = h.manualPrice ?? h.currentPrice ?? h.purchasePrice
      const value = h.quantity * effectivePrice
      const costBasis = h.quantity * h.purchasePrice
      const gainLoss = value - costBasis
      const gainLossPct = costBasis > 0 ? (gainLoss / costBasis) * 100 : 0
      const entity = getEffectiveEntity(h)
      const riskLevel = h.riskLevel ?? inferRiskLevel(h.assetType, h.ticker, h.assetName)
      const riskInfo = RISK_LEVELS.find(r => r.level === riskLevel)
      const isCashLike =
        (h.assetType === 'CASH' || h.assetType === 'TIME_DEPOSIT') && h.purchasePrice === 1

      return (
        <tr key={h.id}>
          <td className="text-left">
            <div>
              <p className="font-semibold text-slate-900 dark:text-white text-sm">{h.assetName}</p>
              <div className="flex flex-wrap items-center gap-1 mt-0.5">
                {h.ticker && (
                  <span className="font-mono text-[11px] font-bold text-blue-600 dark:text-blue-400 bg-blue-50 dark:bg-blue-900/30 px-1 rounded">
                    {h.ticker}
                  </span>
                )}
                <span className={`badge badge-${h.assetType.toLowerCase()}`}>
                  {getAssetTypeLabel(h.assetType)}
                </span>
                {entity !== 'Unassigned' && (
                  <span className="badge bg-indigo-100 text-indigo-700 dark:bg-indigo-900/40 dark:text-indigo-300 text-[10px]">
                    {entity}
                  </span>
                )}
                {riskInfo && (
                  <span className="badge bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300 text-[10px]">
                    {riskInfo.short}
                  </span>
                )}
              </div>
            </div>
          </td>
          <td className="text-left text-sm text-slate-500 dark:text-slate-400 font-medium">
            {getPortfolioName(h.portfolioId)}
          </td>
          <td className="text-right text-sm font-mono tabular-nums">
            {isCashLike ? '—' : h.quantity.toLocaleString()}
          </td>
          <td className="text-right text-sm font-mono tabular-nums">
            {isCashLike ? '—' : formatCurrency(h.purchasePrice, h.currency)}
          </td>
          <td className="text-right text-sm font-mono tabular-nums">
            {isCashLike ? '—' : formatCurrency(effectivePrice, h.currency)}
            {h.manualPrice && !isCashLike && (
              <span className="text-[10px] bg-amber-100 text-amber-800 dark:bg-amber-900/40 dark:text-amber-300 px-1 rounded ml-1">
                M
              </span>
            )}
          </td>
          <td className="text-right text-sm font-bold tabular-nums">
            {formatCurrency(value, h.currency)}
          </td>
          <td className="text-right">
            <span className={`text-sm font-bold tabular-nums ${getGainLossColor(gainLoss)}`}>
              {isCashLike ? '0.00%' : formatPct(gainLossPct)}
            </span>
          </td>
          <td className="text-right">
            <div className="flex items-center justify-end gap-1">
              <button
                onClick={() => setTransactionHolding(h)}
                className="btn-ghost p-1.5 text-blue-600 dark:text-blue-400"
                title="Transactions"
              >
                <List className="w-3.5 h-3.5" />
              </button>
              <button
                onClick={() => {
                  setEditingHolding(h)
                  setModalOpen(true)
                }}
                className="btn-ghost p-1.5"
              >
                <Edit2 className="w-3.5 h-3.5" />
              </button>
              <button onClick={() => handleDelete(h.id)} className="btn-ghost p-1.5 text-red-500">
                <Trash2 className="w-3.5 h-3.5" />
              </button>
            </div>
          </td>
        </tr>
      )
    })

  return (
    <div className="space-y-6 animate-fade-in">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 dark:text-white">Holdings</h1>
          <p className="text-sm text-slate-500 dark:text-slate-400">{filtered.length} positions</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            onClick={() => setImportOpen(portfolios.length > 0)}
            disabled={portfolios.length === 0}
            className="btn-secondary"
          >
            <Upload className="w-4 h-4" /> Import CSV
          </button>
          <a
            href={`/api/holdings/export?type=holdings${filterPortfolio ? `&portfolioId=${filterPortfolio}` : ''}`}
            className="btn-secondary"
          >
            <Download className="w-4 h-4" /> Export Holdings
          </a>
          <a
            href={`/api/holdings/export?type=transactions${filterPortfolio ? `&portfolioId=${filterPortfolio}` : ''}`}
            className="btn-ghost text-xs"
          >
            <Download className="w-4 h-4" /> Ledger CSV
          </a>
          <button onClick={refreshPrices} disabled={refreshing} className="btn-secondary">
            <RefreshCw className={`w-4 h-4 ${refreshing ? 'animate-spin' : ''}`} /> Refresh Prices
          </button>
          <button
            onClick={() => {
              setEditingHolding(null)
              setModalOpen(portfolios.length > 0)
            }}
            className="btn-primary"
          >
            <Plus className="w-4 h-4" /> Add Holding
          </button>
        </div>
      </div>

      {/* Filters */}
      <div className="flex flex-col sm:flex-row flex-wrap gap-3">
        <div className="relative flex-1 min-w-[200px]">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
          <input
            className="input pl-9"
            placeholder="Search by name or ticker..."
            value={search}
            onChange={e => setSearch(e.target.value)}
          />
        </div>
        <select
          className="input w-auto"
          value={filterPortfolio}
          onChange={e => setFilterPortfolio(e.target.value)}
        >
          <option value="">All Portfolios</option>
          {portfolios.map(p => (
            <option key={p.id} value={p.id}>
              {p.name}
            </option>
          ))}
        </select>
        <select
          className="input w-auto"
          value={filterEntity}
          onChange={e => setFilterEntity(e.target.value)}
        >
          <option value="">All Entities</option>
          {entities.map(ent => (
            <option key={ent} value={ent}>
              {ent}
            </option>
          ))}
        </select>
        <select
          className="input w-auto"
          value={filterType}
          onChange={e => setFilterType(e.target.value)}
        >
          <option value="">All Types</option>
          {ASSET_TYPES.map(t => (
            <option key={t} value={t}>
              {getAssetTypeLabel(t)}
            </option>
          ))}
        </select>
        <button
          type="button"
          onClick={() => setGroupByEntity(g => !g)}
          className={`btn-secondary text-xs ${
            groupByEntity ? 'ring-2 ring-blue-500 text-blue-600 dark:text-blue-400' : ''
          }`}
        >
          <Layers className="w-3.5 h-3.5" /> Group by Entity
        </button>
      </div>

      {/* Table(s) */}
      {loading ? (
        <div className="card p-6 space-y-3 animate-pulse">
          {[...Array(5)].map((_, i) => (
            <div key={i} className="h-6 bg-slate-200 dark:bg-slate-800 rounded" />
          ))}
        </div>
      ) : filtered.length === 0 ? (
        <div className="card p-12 text-center text-slate-400">No holdings found</div>
      ) : (
        <div className="space-y-6">
          {groupedHoldings.map(([groupName, groupRows]) => (
            <div key={groupName} className="card overflow-hidden">
              {groupByEntity && (
                <div className="px-5 py-3 bg-slate-50 dark:bg-slate-800/60 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between">
                  <span className="text-sm font-bold text-slate-900 dark:text-white">
                    {groupName}
                  </span>
                  <span className="text-xs text-slate-500 dark:text-slate-400">
                    {groupRows.length} position(s)
                  </span>
                </div>
              )}
              <div className="overflow-x-auto">
                <table className="table">
                  <thead>
                    <tr>
                      <th className="text-left">Asset</th>
                      <th className="text-left">Portfolio</th>
                      <th className="text-right">Qty</th>
                      <th className="text-right">Avg Cost</th>
                      <th className="text-right">Current</th>
                      <th className="text-right">Value</th>
                      <th className="text-right">Gain/Loss</th>
                      <th className="text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody>{renderRows(groupRows)}</tbody>
                </table>
              </div>
            </div>
          ))}
        </div>
      )}

      {modalOpen && (
        <HoldingModal
          holding={editingHolding}
          portfolios={portfolios}
          defaultPortfolioId={filterPortfolio || portfolios[0]?.id || ''}
          onClose={() => setModalOpen(false)}
          onSaved={loadHoldings}
        />
      )}

      {transactionHolding && (
        <TransactionModal
          holding={transactionHolding}
          onClose={() => setTransactionHolding(null)}
          onUpdated={loadHoldings}
        />
      )}

      {importOpen && (
        <CsvImportModal
          portfolios={portfolios}
          defaultPortfolioId={filterPortfolio || portfolios[0]?.id || ''}
          onClose={() => setImportOpen(false)}
          onImported={loadHoldings}
        />
      )}
    </div>
  )
}

export default function HoldingsPage() {
  return (
    <Suspense fallback={<div className="animate-pulse h-64 bg-slate-100 dark:bg-slate-800 rounded-2xl" />}>
      <HoldingsContent />
    </Suspense>
  )
}
