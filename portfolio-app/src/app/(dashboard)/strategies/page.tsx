'use client'

import { useCallback, useEffect, useState } from 'react'
import { InvestmentStrategy, DriftReport, Portfolio, TradeOrder } from '@/types'
import { Target, RefreshCw, AlertCircle, Plus, CheckCircle2 } from 'lucide-react'
import StrategyCard from '@/components/strategy/StrategyCard'
import StrategyEditorModal from '@/components/strategy/StrategyEditorModal'
import RebalanceTradeModal from '@/components/strategy/RebalanceTradeModal'
import DriftChart from '@/components/strategy/DriftChart'
import TradeOrdersTable from '@/components/strategy/TradeOrdersTable'
import PortfolioSelector from '@/components/PortfolioSelector'
import { formatCurrency } from '@/lib/utils'
import { StrategyEvaluator } from '@/lib/strategy-evaluator'

export default function StrategiesPage() {
  const [portfolios, setPortfolios] = useState<Portfolio[]>([])
  const [selectedPortfolioId, setSelectedPortfolioId] = useState<string | null>(null)

  const [strategies, setStrategies] = useState<InvestmentStrategy[]>([])
  const [activeStrategyId, setActiveStrategyId] = useState<string | null>(null)

  const [selectedStrategy, setSelectedStrategy] = useState<InvestmentStrategy | null>(null)
  const [driftReport, setDriftReport] = useState<DriftReport | null>(null)

  const [loading, setLoading] = useState(true)
  const [evaluating, setEvaluating] = useState(false)
  const [errorMessage, setErrorMessage] = useState<string | null>(null)
  const [statusMessage, setStatusMessage] = useState<string | null>(null)

  const [editorState, setEditorState] = useState<{
    open: boolean
    mode: 'create' | 'edit' | 'clone'
    strategy: InvestmentStrategy | null
  }>({ open: false, mode: 'create', strategy: null })
  const [tradeOrderToLog, setTradeOrderToLog] = useState<TradeOrder | null>(null)

  useEffect(() => {
    fetch('/api/portfolios')
      .then(r => r.json())
      .then(({ data }) => {
        setPortfolios(data ?? [])
        if (data?.[0]) setSelectedPortfolioId(data[0].id)
      })
      .finally(() => setLoading(false))
  }, [])

  const loadStrategies = useCallback(async (portfolioId: string, preferStrategyId?: string) => {
    try {
      setErrorMessage(null)
      const [res, activeRes] = await Promise.all([
        fetch(`/api/strategies?portfolioId=${portfolioId}`).then(r => r.json()),
        fetch(`/api/strategies/active?portfolioId=${portfolioId}`).then(r => r.json()),
      ])
      const allStrategies: InvestmentStrategy[] = [
        ...(res.data?.custom || []),
        ...(res.data?.presets || []),
      ]
      setStrategies(allStrategies)

      const activeStr = activeRes.data as InvestmentStrategy | null
      if (activeStr) {
        setActiveStrategyId(activeStr.id)
      } else {
        setActiveStrategyId(null)
      }

      if (preferStrategyId) {
        const preferred = allStrategies.find(s => s.id === preferStrategyId)
        if (preferred) {
          setSelectedStrategy(preferred)
          return
        }
      }

      if (activeStr) {
        const toSelect = allStrategies.find(s => s.id === activeStr.id) || activeStr
        setSelectedStrategy(toSelect)
      } else if (allStrategies.length > 0) {
        setSelectedStrategy(allStrategies[0])
      }
    } catch (e) {
      console.error('Failed to load strategies', e)
      setErrorMessage('Failed to load strategies.')
    }
  }, [])

  useEffect(() => {
    if (!selectedPortfolioId) return
    loadStrategies(selectedPortfolioId)
  }, [selectedPortfolioId, loadStrategies])

  const evaluateSelected = useCallback(async () => {
    if (!selectedPortfolioId || !selectedStrategy) return
    setEvaluating(true)
    setErrorMessage(null)
    try {
      const res = await fetch('/api/strategies/evaluate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          portfolioId: selectedPortfolioId,
          strategy: selectedStrategy,
        }),
      }).then(r => r.json())
      if (res.error) throw new Error(typeof res.error === 'string' ? res.error : 'Evaluation error')
      setDriftReport(res.data)
    } catch (e: any) {
      setErrorMessage(`Evaluation failed: ${e.message}`)
      setDriftReport(null)
    } finally {
      setEvaluating(false)
    }
  }, [selectedPortfolioId, selectedStrategy])

  useEffect(() => {
    evaluateSelected()
  }, [evaluateSelected])

  const showStatus = (msg: string) => {
    setStatusMessage(msg)
    setTimeout(() => setStatusMessage(null), 3500)
  }

  const handleActivateStrategy = async (strategy: InvestmentStrategy) => {
    if (!selectedPortfolioId) return
    try {
      setErrorMessage(null)
      const isPreset = strategy.portfolioId === 'PRESET'
      const res = await fetch('/api/strategies/active', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          portfolioId: selectedPortfolioId,
          strategyId: strategy.id,
          isPreset,
        }),
      })
      if (!res.ok) {
        const errorData = await res.json()
        throw new Error(errorData.error || 'Failed to activate strategy')
      }
      showStatus(`"${strategy.name}" is now active for this portfolio.`)
      loadStrategies(selectedPortfolioId)
    } catch (e: any) {
      setErrorMessage(e.message || 'Failed to update strategy')
    }
  }

  const handleDeleteStrategy = async (strategy: InvestmentStrategy) => {
    if (!selectedPortfolioId) return
    if (!confirm(`Delete custom strategy "${strategy.name}"?`)) return
    try {
      const res = await fetch(`/api/strategies/${strategy.id}`, { method: 'DELETE' })
      if (!res.ok) throw new Error('Failed to delete strategy')
      showStatus(`Deleted "${strategy.name}".`)
      loadStrategies(selectedPortfolioId)
    } catch (e: any) {
      setErrorMessage(e.message || 'Failed to delete strategy')
    }
  }

  const handleBucketOverride = async (holdingId: string, bucketId: string) => {
    try {
      const res = await fetch(`/api/holdings/${holdingId}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ strategyBucketId: bucketId || null }),
      })
      if (!res.ok) throw new Error('Failed to update holding bucket assignment')
      showStatus('Updated holding bucket assignment.')
      evaluateSelected()
    } catch (e: any) {
      setErrorMessage(e.message || 'Failed to assign holding')
    }
  }

  if (loading) {
    return <div className="p-8 text-center text-slate-500 animate-pulse">Loading Strategy Lab...</div>
  }

  const selectedPortfolio = portfolios.find(p => p.id === selectedPortfolioId)
  const targetLeaves = selectedStrategy ? StrategyEvaluator.flattenStrategy(selectedStrategy.tree) : []

  return (
    <div className="space-y-6 animate-fade-in pb-20">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <div className="w-12 h-12 rounded-xl bg-indigo-100 text-indigo-600 dark:bg-indigo-900/30 dark:text-indigo-400 flex items-center justify-center">
            <Target className="w-6 h-6" />
          </div>
          <div>
            <h1 className="text-2xl font-bold text-slate-900 dark:text-white">Strategy Lab</h1>
            <p className="text-sm text-slate-500 dark:text-slate-400">
              Design allocations, customize buckets, and calculate drift
            </p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <PortfolioSelector
            portfolios={portfolios}
            selectedId={selectedPortfolioId}
            onChange={setSelectedPortfolioId}
          />
          {selectedPortfolioId && (
            <button
              onClick={() => setEditorState({ open: true, mode: 'create', strategy: null })}
              className="btn-primary shrink-0"
            >
              <Plus className="w-4 h-4" /> New Strategy
            </button>
          )}
        </div>
      </div>

      {errorMessage && (
        <div className="p-3 rounded-xl bg-red-50 dark:bg-red-950/30 border border-red-200 dark:border-red-800 text-red-600 dark:text-red-400 text-sm flex items-center gap-2">
          <AlertCircle className="w-4 h-4 shrink-0" />
          {errorMessage}
        </div>
      )}

      {statusMessage && (
        <div className="p-3 rounded-xl bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-800 text-emerald-700 dark:text-emerald-400 text-sm flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          {statusMessage}
        </div>
      )}

      {!selectedPortfolioId ? (
        <div className="card p-8 text-center text-slate-500">Please create or select a portfolio.</div>
      ) : (
        <div className="grid grid-cols-1 xl:grid-cols-3 gap-6">
          {/* Left Column: Strategy Selection */}
          <div className="xl:col-span-1 space-y-4">
            <h2 className="text-lg font-bold text-slate-900 dark:text-white mb-2">Model Portfolios</h2>
            {strategies.map(s => (
              <StrategyCard
                key={s.id}
                strategy={s}
                isSelected={selectedStrategy?.id === s.id}
                isActive={activeStrategyId === s.id}
                onSelect={setSelectedStrategy}
                onActivate={handleActivateStrategy}
                onClone={strat => setEditorState({ open: true, mode: 'clone', strategy: strat })}
                onEdit={strat => setEditorState({ open: true, mode: 'edit', strategy: strat })}
                onDelete={handleDeleteStrategy}
              />
            ))}
          </div>

          {/* Right Column: Visualization & Trades */}
          <div className="xl:col-span-2 space-y-6">
            <div className="card">
              <div className="card-header border-b border-slate-100 dark:border-slate-800 flex items-center justify-between">
                <div>
                  <h2 className="font-semibold text-slate-800 dark:text-slate-200">
                    Portfolio Drift vs. Target
                  </h2>
                  {selectedStrategy && (
                    <p className="text-xs text-slate-500 mt-1">
                      If you switched to{' '}
                      <span className="font-bold text-slate-700 dark:text-slate-300">
                        {selectedStrategy.name}
                      </span>{' '}
                      today
                    </p>
                  )}
                </div>
                {evaluating && <RefreshCw className="w-4 h-4 text-slate-400 animate-spin" />}
              </div>
              <div className="card-body">
                {driftReport ? (
                  <DriftChart
                    data={driftReport.items}
                    currency={selectedPortfolio?.baseCurrency || 'USD'}
                  />
                ) : (
                  <div className="h-[400px] flex items-center justify-center text-slate-400 gap-2">
                    <AlertCircle className="w-5 h-5" /> Select a strategy to view drift
                  </div>
                )}
              </div>
            </div>

            <div className="card">
              <div className="card-header border-b border-slate-100 dark:border-slate-800">
                <h2 className="font-semibold text-slate-800 dark:text-slate-200">Rebalancing Trades</h2>
                <p className="text-xs text-slate-500 mt-1">
                  Suggested actions to align your current holdings with the target strategy.
                </p>
              </div>
              <div className="card-body p-0">
                {driftReport ? (
                  <TradeOrdersTable
                    orders={driftReport.tradeOrders}
                    currency={selectedPortfolio?.baseCurrency || 'USD'}
                    onLogTrade={setTradeOrderToLog}
                  />
                ) : (
                  <div className="p-8 text-center text-slate-400">Waiting for strategy selection...</div>
                )}
              </div>
            </div>

            {/* Holding Bucket Attribution & Manual Override */}
            {driftReport && (
              <div className="card">
                <div className="card-header border-b border-slate-100 dark:border-slate-800">
                  <h2 className="font-semibold text-slate-800 dark:text-slate-200">
                    Holding Attribution & Bucket Overrides
                  </h2>
                  <p className="text-xs text-slate-500 mt-1">
                    Pin any holding (including Unassigned Holdings) to a specific strategy bucket.
                  </p>
                </div>
                <div className="divide-y divide-slate-100 dark:divide-slate-800">
                  {driftReport.items.flatMap(item =>
                    item.holdings.map(h => (
                      <div
                        key={h.id}
                        className="px-5 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2"
                      >
                        <div>
                          <p className="text-sm font-semibold text-slate-800 dark:text-slate-200">
                            {h.assetName}{' '}
                            {h.ticker && (
                              <span className="font-mono text-xs text-blue-500">({h.ticker})</span>
                            )}
                          </p>
                          <p className="text-xs text-slate-500">
                            {formatCurrency(h.marketValueBase, selectedPortfolio?.baseCurrency || 'USD')} ·{' '}
                            Currently in <span className="font-medium">{item.label}</span>
                          </p>
                        </div>
                        <select
                          className="input w-full sm:w-56 text-xs"
                          value={h.strategyBucketId ?? ''}
                          onChange={e => handleBucketOverride(h.id, e.target.value)}
                        >
                          <option value="">Auto-detect ({item.label})</option>
                          {targetLeaves.map(leaf => (
                            <option key={leaf.id} value={leaf.id}>
                              Pin to: {leaf.label}
                            </option>
                          ))}
                        </select>
                      </div>
                    ))
                  )}
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {editorState.open && selectedPortfolioId && (
        <StrategyEditorModal
          portfolioId={selectedPortfolioId}
          initialStrategy={editorState.strategy}
          mode={editorState.mode}
          onClose={() => setEditorState({ open: false, mode: 'create', strategy: null })}
          onSaved={saved => {
            showStatus(`Saved strategy "${saved.name}".`)
            loadStrategies(selectedPortfolioId, saved.id)
          }}
        />
      )}

      {tradeOrderToLog && (
        <RebalanceTradeModal
          order={tradeOrderToLog}
          baseCurrency={selectedPortfolio?.baseCurrency || 'USD'}
          onClose={() => setTradeOrderToLog(null)}
          onExecuted={msg => {
            showStatus(msg)
            window.dispatchEvent(new CustomEvent('wealthapp:prices-refreshed'))
            evaluateSelected()
          }}
        />
      )}
    </div>
  )
}
