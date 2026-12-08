'use client'

import { useState } from 'react'
import { X, Upload, Download, AlertCircle, CheckCircle2 } from 'lucide-react'
import {
  HOLDINGS_CSV_TEMPLATE,
  TRANSACTIONS_CSV_TEMPLATE,
  parseHoldingsCsv,
  parseTransactionsCsv,
  type CsvImportResult,
  type CsvTransactionImportResult,
} from '@/lib/csv'
import type { Portfolio } from '@/types'
import ModalPortal from './ModalPortal'

interface Props {
  portfolios: Portfolio[]
  defaultPortfolioId?: string
  onClose: () => void
  onImported: () => void
}

type ImportMode = 'holdings' | 'transactions'

export default function CsvImportModal({
  portfolios,
  defaultPortfolioId,
  onClose,
  onImported,
}: Props) {
  const [mode, setMode] = useState<ImportMode>('holdings')
  const [portfolioId, setPortfolioId] = useState(defaultPortfolioId || portfolios[0]?.id || '')
  const [csvText, setCsvText] = useState('')
  const [parsedHoldings, setParsedHoldings] = useState<CsvImportResult | null>(null)
  const [parsedTxs, setParsedTxs] = useState<CsvTransactionImportResult | null>(null)
  const [importing, setImporting] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const reparse = (text: string, targetMode: ImportMode) => {
    setError(null)
    if (!text.trim()) {
      setParsedHoldings(null)
      setParsedTxs(null)
      return
    }
    if (targetMode === 'holdings') {
      setParsedHoldings(parseHoldingsCsv(text))
      setParsedTxs(null)
    } else {
      setParsedTxs(parseTransactionsCsv(text))
      setParsedHoldings(null)
    }
  }

  const handleModeChange = (nextMode: ImportMode) => {
    setMode(nextMode)
    reparse(csvText, nextMode)
  }

  const handleTextChange = (text: string) => {
    setCsvText(text)
    reparse(text, mode)
  }

  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    if (!file) return
    const reader = new FileReader()
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        handleTextChange(reader.result)
      }
    }
    reader.readAsText(file)
  }

  const downloadTemplate = () => {
    const content = mode === 'holdings' ? HOLDINGS_CSV_TEMPLATE : TRANSACTIONS_CSV_TEMPLATE
    const filename =
      mode === 'holdings'
        ? 'wealthapp-holdings-template.csv'
        : 'wealthapp-transactions-template.csv'
    const blob = new Blob([content], { type: 'text/csv;charset=utf-8;' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = filename
    a.click()
    URL.revokeObjectURL(url)
  }

  const validCount =
    mode === 'holdings' ? parsedHoldings?.valid.length ?? 0 : parsedTxs?.valid.length ?? 0
  const errors = mode === 'holdings' ? parsedHoldings?.errors ?? [] : parsedTxs?.errors ?? []

  const handleImport = async () => {
    if (!portfolioId || validCount === 0) return
    setImporting(true)
    setError(null)
    try {
      const endpoint =
        mode === 'holdings' ? '/api/holdings/import' : '/api/holdings/import-transactions'
      const rows = mode === 'holdings' ? parsedHoldings?.valid : parsedTxs?.valid
      const res = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ portfolioId, rows }),
      })
      const json = await res.json()
      if (!res.ok) {
        throw new Error(typeof json.error === 'string' ? json.error : 'Import failed')
      }
      onImported()
      onClose()
    } catch (err: any) {
      setError(err.message ?? 'Import failed')
    } finally {
      setImporting(false)
    }
  }

  return (
    <ModalPortal>
      <div className="modal-overlay">
      <div className="modal-container max-w-3xl max-h-[90vh] overflow-y-auto">
        <div className="flex items-center justify-between mb-4">
          <div>
            <h2 className="text-xl font-bold text-slate-900 dark:text-white">Import CSV</h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Import either a holdings snapshot or a full BUY/SELL/DIVIDEND transaction ledger.
            </p>
          </div>
          <button onClick={onClose} className="btn-ghost p-2">
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Mode Switcher */}
        <div className="grid grid-cols-2 gap-2 p-1 rounded-xl bg-slate-100 dark:bg-slate-800 mb-4">
          <button
            type="button"
            onClick={() => handleModeChange('holdings')}
            className={`py-2 text-xs font-bold rounded-lg transition-colors ${
              mode === 'holdings'
                ? 'bg-white dark:bg-slate-700 text-blue-600 dark:text-blue-400 shadow-sm'
                : 'text-slate-600 dark:text-slate-400'
            }`}
          >
            Holdings Snapshot
          </button>
          <button
            type="button"
            onClick={() => handleModeChange('transactions')}
            className={`py-2 text-xs font-bold rounded-lg transition-colors ${
              mode === 'transactions'
                ? 'bg-white dark:bg-slate-700 text-blue-600 dark:text-blue-400 shadow-sm'
                : 'text-slate-600 dark:text-slate-400'
            }`}
          >
            Transaction Ledger (BUY/SELL/DIV)
          </button>
        </div>

        <div className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 items-end">
            <div>
              <label className="label">Target Portfolio *</label>
              <select
                className="input"
                value={portfolioId}
                onChange={e => setPortfolioId(e.target.value)}
              >
                {portfolios.map(p => (
                  <option key={p.id} value={p.id}>
                    {p.name} ({p.baseCurrency})
                  </option>
                ))}
              </select>
            </div>
            <div className="flex gap-2">
              <label className="btn-secondary flex-1 cursor-pointer">
                <Upload className="w-4 h-4" /> Choose .csv File
                <input type="file" accept=".csv,text/csv" className="hidden" onChange={handleFileUpload} />
              </label>
              <button type="button" onClick={downloadTemplate} className="btn-ghost text-xs">
                <Download className="w-4 h-4" /> Template
              </button>
            </div>
          </div>

          <div>
            <label className="label">Or Paste CSV Rows</label>
            <textarea
              className="input font-mono text-xs"
              rows={5}
              placeholder={
                mode === 'holdings'
                  ? 'assetName,ticker,assetType,quantity,purchasePrice,currency,purchaseDate,notes'
                  : 'date,ticker,assetName,type,quantity,price,fees,currency,notes'
              }
              value={csvText}
              onChange={e => handleTextChange(e.target.value)}
            />
          </div>

          {(parsedHoldings || parsedTxs) && (
            <div className="space-y-3">
              <div className="flex flex-wrap items-center gap-3 text-xs">
                <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-emerald-100 text-emerald-700 dark:bg-emerald-900/30 dark:text-emerald-300 font-semibold">
                  <CheckCircle2 className="w-3.5 h-3.5" /> {validCount} valid row(s)
                </span>
                {errors.length > 0 && (
                  <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-amber-100 text-amber-800 dark:bg-amber-900/30 dark:text-amber-300 font-semibold">
                    <AlertCircle className="w-3.5 h-3.5" /> {errors.length} skipped
                  </span>
                )}
              </div>

              {errors.length > 0 && (
                <div className="p-3 rounded-xl bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800 text-xs text-amber-800 dark:text-amber-300 space-y-1 max-h-28 overflow-y-auto">
                  {errors.map((e, i) => (
                    <p key={i}>
                      Row {e.row}: {e.reason}
                    </p>
                  ))}
                </div>
              )}

              {mode === 'holdings' && parsedHoldings && parsedHoldings.valid.length > 0 && (
                <div className="overflow-x-auto max-h-52 rounded-xl border border-slate-200 dark:border-slate-700">
                  <table className="w-full text-xs">
                    <thead className="bg-slate-50 dark:bg-slate-800 text-slate-600 dark:text-slate-300">
                      <tr>
                        <th className="px-3 py-2 text-left">Asset</th>
                        <th className="px-3 py-2 text-left">Type</th>
                        <th className="px-3 py-2 text-right">Qty</th>
                        <th className="px-3 py-2 text-right">Avg Cost</th>
                        <th className="px-3 py-2 text-left">Date</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                      {parsedHoldings.valid.slice(0, 25).map((r, i) => (
                        <tr key={i}>
                          <td className="px-3 py-2 font-medium text-slate-900 dark:text-slate-100">
                            {r.assetName}{' '}
                            {r.ticker && <span className="font-mono text-blue-600 dark:text-blue-400">({r.ticker})</span>}
                          </td>
                          <td className="px-3 py-2">{r.assetType}</td>
                          <td className="px-3 py-2 text-right font-mono">{r.quantity}</td>
                          <td className="px-3 py-2 text-right font-mono">
                            {r.purchasePrice} {r.currency}
                          </td>
                          <td className="px-3 py-2">{r.purchaseDate}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}

              {mode === 'transactions' && parsedTxs && parsedTxs.valid.length > 0 && (
                <div className="overflow-x-auto max-h-52 rounded-xl border border-slate-200 dark:border-slate-700">
                  <table className="w-full text-xs">
                    <thead className="bg-slate-50 dark:bg-slate-800 text-slate-600 dark:text-slate-300">
                      <tr>
                        <th className="px-3 py-2 text-left">Date</th>
                        <th className="px-3 py-2 text-left">Asset</th>
                        <th className="px-3 py-2 text-left">Action</th>
                        <th className="px-3 py-2 text-right">Qty</th>
                        <th className="px-3 py-2 text-right">Price</th>
                        <th className="px-3 py-2 text-right">Fees</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                      {parsedTxs.valid.slice(0, 25).map((r, i) => (
                        <tr key={i}>
                          <td className="px-3 py-2 whitespace-nowrap">{r.date}</td>
                          <td className="px-3 py-2 font-medium text-slate-900 dark:text-slate-100">
                            {r.assetName}{' '}
                            {r.ticker && <span className="font-mono text-blue-600 dark:text-blue-400">({r.ticker})</span>}
                          </td>
                          <td className="px-3 py-2 font-bold">{r.type}</td>
                          <td className="px-3 py-2 text-right font-mono">{r.quantity || '—'}</td>
                          <td className="px-3 py-2 text-right font-mono">
                            {r.price} {r.currency}
                          </td>
                          <td className="px-3 py-2 text-right font-mono">{r.fees}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          )}

          {error && (
            <p className="text-red-500 text-sm bg-red-50 dark:bg-red-950/30 px-3 py-2 rounded-lg">
              {error}
            </p>
          )}

          <div className="flex gap-3 pt-2">
            <button type="button" onClick={onClose} className="btn-secondary flex-1">
              Cancel
            </button>
            <button
              type="button"
              onClick={handleImport}
              disabled={importing || validCount === 0 || !portfolioId}
              className="btn-primary flex-1"
            >
              <Upload className="w-4 h-4" />
              {importing
                ? 'Importing...'
                : `Import ${validCount} ${mode === 'holdings' ? 'Holding(s)' : 'Transaction(s)'}`}
            </button>
          </div>
        </div>
      </div>
      </div>
    </ModalPortal>
  )
}
