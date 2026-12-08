'use client'
// src/components/HoldingModal.tsx
import { useState } from 'react'
import { X, Save, Search, Loader2 } from 'lucide-react'
import { CURRENCIES, ASSET_TYPES, getAssetTypeLabel } from '@/lib/utils'
import {
  DOMICILE_OPTIONS,
  ENTITY_PRESETS,
  RISK_LEVELS,
  inferDomicile,
  inferRiskLevel,
} from '@/lib/classification'
import type { Holding, Portfolio } from '@/types'
import ModalPortal from './ModalPortal'

interface Props {
  holding: Holding | null
  portfolios: Portfolio[]
  defaultPortfolioId?: string
  onClose: () => void
  onSaved: () => void
}

const blurOnWheel = (e: React.WheelEvent<HTMLInputElement>) => {
  e.currentTarget.blur()
}

export default function HoldingModal({
  holding,
  portfolios,
  defaultPortfolioId,
  onClose,
  onSaved,
}: Props) {
  const initialAssetType = holding?.assetType ?? 'STOCK'
  const initialCurrency = holding?.currency ?? 'USD'
  const initialCashOrPrincipal = holding
    ? holding.assetType === 'CASH' || holding.assetType === 'TIME_DEPOSIT'
      ? String(Number((holding.quantity * holding.purchasePrice).toFixed(4)))
      : String(holding.quantity)
    : ''

  const [form, setForm] = useState({
    portfolioId: holding?.portfolioId ?? (defaultPortfolioId || portfolios[0]?.id) ?? '',
    assetName: holding?.assetName ?? '',
    ticker: holding?.ticker ?? '',
    assetType: initialAssetType,
    quantity: holding ? String(holding.quantity) : '',
    purchasePrice: holding ? String(holding.purchasePrice) : '',
    cashAmount: initialCashOrPrincipal,
    currency: initialCurrency,
    purchaseDate: holding
      ? new Date(holding.purchaseDate).toISOString().split('T')[0]
      : new Date().toISOString().split('T')[0],
    manualPrice: holding?.manualPrice != null ? String(holding.manualPrice) : '',
    maturityDate: holding?.maturityDate
      ? new Date(holding.maturityDate).toISOString().split('T')[0]
      : '',
    expectedApr: holding?.expectedApr != null ? String(holding.expectedApr) : '',
    targetBuyPrice: holding?.targetBuyPrice != null ? String(holding.targetBuyPrice) : '',
    targetSellPrice: holding?.targetSellPrice != null ? String(holding.targetSellPrice) : '',
    entity: holding?.entity ?? '',
    domicile:
      holding?.domicile ??
      inferDomicile(holding?.ticker, initialCurrency, holding?.assetName),
    riskLevel:
      holding?.riskLevel ??
      inferRiskLevel(initialAssetType, holding?.ticker, holding?.assetName),
    notes: holding?.notes ?? '',
  })

  const [domicileManual, setDomicileManual] = useState(Boolean(holding?.domicile))
  const [riskManual, setRiskManual] = useState(Boolean(holding?.riskLevel))
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const [fetchingPrice, setFetchingPrice] = useState(false)
  const [fetchedPrice, setFetchedPrice] = useState<{ price: number; currency: string } | null>(null)
  const [tickerSuggestions, setTickerSuggestions] = useState<
    { symbol: string; name: string; exchange: string; quoteType: string }[]
  >([])
  const [lookupError, setLookupError] = useState<string | null>(null)

  const updateWithAutoClassify = (patch: Partial<typeof form>) => {
    setForm(prev => {
      const next = { ...prev, ...patch }
      if (!domicileManual) {
        next.domicile = inferDomicile(next.ticker, next.currency, next.assetName)
      }
      if (!riskManual) {
        next.riskLevel = inferRiskLevel(next.assetType, next.ticker, next.assetName)
      }
      return next
    })
  }

  const f =
    (key: keyof typeof form) =>
    (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>) => {
      const val = e.target.value
      if (key === 'assetType' || key === 'ticker' || key === 'currency' || key === 'assetName') {
        updateWithAutoClassify({ [key]: val } as Partial<typeof form>)
      } else {
        setForm(prev => ({ ...prev, [key]: val }))
      }
    }

  const lookupTicker = async (overrideTicker?: string) => {
    const query = (overrideTicker ?? form.ticker).trim()
    if (!query) return
    setFetchingPrice(true)
    setLookupError(null)
    setTickerSuggestions([])
    setFetchedPrice(null)
    try {
      const res = await fetch(`/api/market-data?ticker=${encodeURIComponent(query)}`)
      const json = await res.json()
      const data = json?.data
      if (data?.price) {
        const nextCurrency =
          data.currency && CURRENCIES.includes(data.currency) ? data.currency : form.currency
        setFetchedPrice({ price: data.price, currency: nextCurrency })
        updateWithAutoClassify({
          ticker: data.ticker ?? query.toUpperCase(),
          currency: nextCurrency,
          ...(!form.assetName.trim() && data.name ? { assetName: data.name } : {}),
        })
      } else if (Array.isArray(json?.suggestions) && json.suggestions.length > 0) {
        setTickerSuggestions(json.suggestions)
      } else {
        setLookupError(
          `No quote found for "${query}". For non-US exchanges include the suffix: .L (LSE), .HK (HKEX), .TO (TSX), .TW (TWSE).`
        )
      }
    } catch {
      setLookupError('Market data lookup failed. Check your connection or enter price manually.')
    } finally {
      setFetchingPrice(false)
    }
  }

  const isCash = form.assetType === 'CASH'
  const isTimeDeposit = form.assetType === 'TIME_DEPOSIT'
  const isFixedIncome = form.assetType === 'FIXED_INCOME'
  const isInsuranceOrStructured =
    form.assetType === 'WEALTH_INSURANCE' || form.assetType === 'STRUCTURED'
  const isMarketAsset = !isCash && !isTimeDeposit && !isFixedIncome && !isInsuranceOrStructured

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    setLoading(true)
    setError('')

    let quantity = parseFloat(form.quantity)
    let purchasePrice = parseFloat(form.purchasePrice)
    let ticker: string | null = form.ticker.trim() || null
    let manualPrice: number | null = form.manualPrice ? parseFloat(form.manualPrice) : null
    let maturityDate: string | null = form.maturityDate
      ? new Date(form.maturityDate).toISOString()
      : null
    let targetBuyPrice: number | null = form.targetBuyPrice ? parseFloat(form.targetBuyPrice) : null
    let targetSellPrice: number | null = form.targetSellPrice
      ? parseFloat(form.targetSellPrice)
      : null

    if (isCash) {
      quantity = parseFloat(form.cashAmount)
      purchasePrice = 1
      ticker = null
      manualPrice = null
      maturityDate = null
      targetBuyPrice = null
      targetSellPrice = null
    } else if (isTimeDeposit) {
      quantity = parseFloat(form.cashAmount)
      purchasePrice = 1
      ticker = null
      manualPrice = null
      targetBuyPrice = null
      targetSellPrice = null
    } else if (isFixedIncome) {
      quantity = parseFloat(form.cashAmount)
      purchasePrice = 1
      targetBuyPrice = null
      targetSellPrice = null
    } else if (isInsuranceOrStructured) {
      quantity = 1
      purchasePrice = parseFloat(form.purchasePrice)
      ticker = null
      targetBuyPrice = null
      targetSellPrice = null
    }

    const payload = {
      portfolioId: form.portfolioId,
      assetName: form.assetName.trim(),
      ticker,
      assetType: form.assetType,
      quantity,
      purchasePrice,
      currency: form.currency,
      purchaseDate: new Date(form.purchaseDate).toISOString(),
      manualPrice,
      maturityDate,
      expectedApr: form.expectedApr ? parseFloat(form.expectedApr) : null,
      targetBuyPrice,
      targetSellPrice,
      entity: form.entity.trim() || null,
      domicile: form.domicile || null,
      riskLevel: Number(form.riskLevel) || null,
      notes: form.notes.trim() || null,
    }

    try {
      const url = holding ? `/api/holdings/${holding.id}` : '/api/holdings'
      const method = holding ? 'PATCH' : 'POST'
      const res = await fetch(url, {
        method,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      })
      if (!res.ok) {
        const data = await res.json()
        throw new Error(typeof data.error === 'string' ? data.error : JSON.stringify(data.error) ?? 'Save failed')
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
      <div className="relative bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl shadow-2xl w-full max-w-lg max-h-[90vh] overflow-y-auto animate-slide-in">
        <div className="sticky top-0 bg-white dark:bg-slate-900 flex items-center justify-between p-5 border-b border-slate-200 dark:border-slate-800 z-10">
          <h2 className="font-semibold text-lg text-slate-900 dark:text-white">
            {holding ? 'Edit Holding' : 'Add Holding'}
          </h2>
          <button type="button" onClick={onClose} className="btn-ghost p-1.5">
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-5 space-y-4">
          {/* Portfolio */}
          <div>
            <label className="label">Portfolio *</label>
            <select className="input" value={form.portfolioId} onChange={f('portfolioId')} required>
              {portfolios.map(p => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </select>
          </div>

          <div className="grid grid-cols-2 gap-3">
            {/* Asset Type */}
            <div>
              <label className="label">Asset Type *</label>
              <select className="input" value={form.assetType} onChange={f('assetType')} required>
                {ASSET_TYPES.map(t => (
                  <option key={t} value={t}>
                    {getAssetTypeLabel(t)}
                  </option>
                ))}
              </select>
            </div>

            {/* Currency */}
            <div>
              <label className="label">Currency *</label>
              <select className="input" value={form.currency} onChange={f('currency')} required>
                {CURRENCIES.map(c => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* Asset Name */}
          <div>
            <label className="label">Asset Name *</label>
            <input
              className="input"
              placeholder={
                isCash
                  ? 'e.g. HSBC HKD Savings'
                  : isTimeDeposit
                  ? 'e.g. RBC 6-Month CAD GIC'
                  : isInsuranceOrStructured
                  ? 'e.g. AIA Savings Plan / ELN'
                  : 'e.g. Apple Inc.'
              }
              value={form.assetName}
              onChange={f('assetName')}
              required
            />
          </div>

          {/* Entity / Custodian */}
          <div>
            <label className="label">Entity / Custodian</label>
            <input
              className="input"
              placeholder="e.g. IBKR, RBC, HSBC"
              value={form.entity}
              onChange={f('entity')}
            />
            <div className="flex flex-wrap gap-1.5 mt-1.5">
              {ENTITY_PRESETS.map(preset => (
                <button
                  key={preset}
                  type="button"
                  onClick={() => setForm(prev => ({ ...prev, entity: preset }))}
                  className={`px-2 py-0.5 rounded-md text-[11px] font-semibold border transition-colors ${
                    form.entity === preset
                      ? 'bg-blue-600 text-white border-blue-600'
                      : 'bg-slate-50 dark:bg-slate-800 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:border-slate-300'
                  }`}
                >
                  {preset}
                </button>
              ))}
            </div>
          </div>

          {/* Ticker (Market assets & Fixed Income) */}
          {(isMarketAsset || isFixedIncome) && (
            <div>
              <label className="label">Ticker Symbol {isFixedIncome ? '(optional)' : '(optional for Yahoo live price)'}</label>
              <div className="flex gap-2">
                <input
                  className="input"
                  placeholder="e.g. AAPL, CSPX.L, 0700.HK, RY.TO, BTC-USD"
                  value={form.ticker}
                  onChange={e => {
                    setTickerSuggestions([])
                    setLookupError(null)
                    f('ticker')(e)
                  }}
                />
                <button
                  type="button"
                  onClick={() => lookupTicker()}
                  disabled={!form.ticker || fetchingPrice}
                  className="btn-secondary shrink-0"
                  title="Look up current price or search exchanges"
                >
                  {fetchingPrice ? <Loader2 className="w-4 h-4 animate-spin" /> : <Search className="w-4 h-4" />}
                </button>
              </div>
              {fetchedPrice && (
                <p className="text-xs text-emerald-600 dark:text-emerald-400 mt-1">
                  ✓ Current price: {fetchedPrice.price.toFixed(2)} {fetchedPrice.currency}
                </p>
              )}
              {tickerSuggestions.length > 0 && (
                <div className="mt-2 p-2.5 rounded-xl bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700 space-y-1.5">
                  <p className="text-[11px] font-semibold text-slate-600 dark:text-slate-300">
                    Select matching exchange ticker:
                  </p>
                  <div className="flex flex-col gap-1">
                    {tickerSuggestions.map(s => (
                      <button
                        key={s.symbol}
                        type="button"
                        onClick={() => lookupTicker(s.symbol)}
                        className="text-left px-2.5 py-1.5 rounded-lg text-xs hover:bg-blue-50 dark:hover:bg-blue-900/30 flex items-center justify-between gap-2 transition-colors"
                      >
                        <span className="truncate">
                          <span className="font-mono font-bold text-blue-600 dark:text-blue-400">
                            {s.symbol}
                          </span>{' '}
                          <span className="text-slate-700 dark:text-slate-200">{s.name}</span>
                        </span>
                        <span className="text-[10px] font-semibold text-slate-500 dark:text-slate-400 shrink-0">
                          {s.exchange}
                        </span>
                      </button>
                    ))}
                  </div>
                </div>
              )}
              {lookupError && (
                <p className="text-xs text-amber-700 dark:text-amber-300 mt-1.5">{lookupError}</p>
              )}
            </div>
          )}

          {/* Asset-Type Tailored Amount / Quantity / Cost Inputs */}
          {isCash ? (
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="label">Cash Balance ({form.currency}) *</label>
                <input
                  className="input"
                  type="number"
                  step="any"
                  min="0"
                  onWheel={blurOnWheel}
                  placeholder="e.g. 3360"
                  value={form.cashAmount}
                  onChange={f('cashAmount')}
                  required
                />
              </div>
              <div>
                <label className="label">Interest APR (%)</label>
                <input
                  className="input"
                  type="number"
                  step="0.01"
                  min="0"
                  onWheel={blurOnWheel}
                  placeholder="Optional"
                  value={form.expectedApr}
                  onChange={f('expectedApr')}
                />
              </div>
            </div>
          ) : isTimeDeposit || isFixedIncome ? (
            <>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="label">Principal / Face Value ({form.currency}) *</label>
                  <input
                    className="input"
                    type="number"
                    step="any"
                    min="0"
                    onWheel={blurOnWheel}
                    placeholder="e.g. 50000"
                    value={form.cashAmount}
                    onChange={f('cashAmount')}
                    required
                  />
                </div>
                <div>
                  <label className="label">Expected APR / Coupon (%)</label>
                  <input
                    className="input"
                    type="number"
                    step="0.01"
                    min="0"
                    onWheel={blurOnWheel}
                    placeholder="e.g. 4.5"
                    value={form.expectedApr}
                    onChange={f('expectedApr')}
                  />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="label">Maturity Date</label>
                  <input
                    className="input"
                    type="date"
                    value={form.maturityDate}
                    onChange={f('maturityDate')}
                  />
                </div>
                {isFixedIncome && (
                  <div>
                    <label className="label">Current Unit Price (optional)</label>
                    <input
                      className="input"
                      type="number"
                      step="any"
                      min="0"
                      onWheel={blurOnWheel}
                      placeholder="1.00 = par"
                      value={form.manualPrice}
                      onChange={f('manualPrice')}
                    />
                  </div>
                )}
              </div>
            </>
          ) : isInsuranceOrStructured ? (
            <>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="label">Total Premium / Cost ({form.currency}) *</label>
                  <input
                    className="input"
                    type="number"
                    step="any"
                    min="0"
                    onWheel={blurOnWheel}
                    placeholder="0.00"
                    value={form.purchasePrice}
                    onChange={f('purchasePrice')}
                    required
                  />
                </div>
                <div>
                  <label className="label">Current Value ({form.currency})</label>
                  <input
                    className="input"
                    type="number"
                    step="any"
                    min="0"
                    onWheel={blurOnWheel}
                    placeholder="Defaults to cost"
                    value={form.manualPrice}
                    onChange={f('manualPrice')}
                  />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="label">Expected APR / Yield (%)</label>
                  <input
                    className="input"
                    type="number"
                    step="0.01"
                    min="0"
                    onWheel={blurOnWheel}
                    placeholder="e.g. 4.2"
                    value={form.expectedApr}
                    onChange={f('expectedApr')}
                  />
                </div>
                <div>
                  <label className="label">Maturity Date</label>
                  <input
                    className="input"
                    type="date"
                    value={form.maturityDate}
                    onChange={f('maturityDate')}
                  />
                </div>
              </div>
            </>
          ) : (
            <>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="label">Quantity *</label>
                  <input
                    className="input"
                    type="number"
                    step="any"
                    min="0"
                    onWheel={blurOnWheel}
                    placeholder="0"
                    value={form.quantity}
                    onChange={f('quantity')}
                    required
                  />
                </div>
                <div>
                  <label className="label">Purchase Price ({form.currency}) *</label>
                  <input
                    className="input"
                    type="number"
                    step="any"
                    min="0"
                    onWheel={blurOnWheel}
                    placeholder="0.00"
                    value={form.purchasePrice}
                    onChange={f('purchasePrice')}
                    required
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="label">Manual Price Override</label>
                  <input
                    className="input"
                    type="number"
                    step="any"
                    min="0"
                    onWheel={blurOnWheel}
                    placeholder="Leave blank for live"
                    value={form.manualPrice}
                    onChange={f('manualPrice')}
                  />
                </div>
                <div>
                  <label className="label">Expected Yield / APR (%)</label>
                  <input
                    className="input"
                    type="number"
                    step="0.01"
                    min="0"
                    onWheel={blurOnWheel}
                    placeholder="Optional"
                    value={form.expectedApr}
                    onChange={f('expectedApr')}
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="label">Buy Target Alert ({form.currency})</label>
                  <input
                    className="input"
                    type="number"
                    step="any"
                    min="0"
                    onWheel={blurOnWheel}
                    placeholder="Alert when price ≤"
                    value={form.targetBuyPrice}
                    onChange={f('targetBuyPrice')}
                  />
                </div>
                <div>
                  <label className="label">Sell Target Alert ({form.currency})</label>
                  <input
                    className="input"
                    type="number"
                    step="any"
                    min="0"
                    onWheel={blurOnWheel}
                    placeholder="Alert when price ≥"
                    value={form.targetSellPrice}
                    onChange={f('targetSellPrice')}
                  />
                </div>
              </div>
            </>
          )}

          {/* Purchase Date + Domicile + Risk Tier */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="label">Purchase Date *</label>
              <input
                className="input text-sm"
                type="date"
                value={form.purchaseDate}
                onChange={f('purchaseDate')}
                required
              />
            </div>
            <div>
              <label className="label">Domicile Risk</label>
              <select
                className="input text-sm"
                value={form.domicile}
                onChange={e => {
                  setDomicileManual(true)
                  setForm(prev => ({ ...prev, domicile: e.target.value }))
                }}
              >
                {DOMICILE_OPTIONS.map(d => (
                  <option key={d} value={d}>
                    {d}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="label">Asset Risk Tier</label>
              <select
                className="input text-sm"
                value={form.riskLevel}
                onChange={e => {
                  setRiskManual(true)
                  setForm(prev => ({ ...prev, riskLevel: Number(e.target.value) }))
                }}
              >
                {RISK_LEVELS.map(r => (
                  <option key={r.level} value={r.level}>
                    {r.label}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* Notes */}
          <div>
            <label className="label">Notes</label>
            <textarea
              className="input resize-none"
              rows={2}
              placeholder="Optional notes..."
              value={form.notes}
              onChange={f('notes')}
            />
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
            <button type="submit" disabled={loading} className="btn-primary flex-1">
              <Save className="w-4 h-4" />
              {loading ? 'Saving...' : holding ? 'Update' : 'Add Holding'}
            </button>
          </div>
        </form>
      </div>
      </div>
    </ModalPortal>
  )
}
