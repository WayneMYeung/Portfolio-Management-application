'use client'

import { useEffect, useState } from 'react'
import Link from 'next/link'
import { Compass, Sparkles, RefreshCw, ArrowRight, ShieldCheck, Clock } from 'lucide-react'
import type { MacroSnapshot, PortfolioAnalytics } from '@/types'
import { buildPortfolioMacroFit } from '@/lib/macro-analytics'

interface Props {
  macro: MacroSnapshot
  portfolioId: string | null
  portfolioAnalytics: PortfolioAnalytics | null
  baseCurrency: string
}

const REGIME_BADGE: Record<MacroSnapshot['regime']['label'], string> = {
  'Risk-On': 'bg-emerald-100 text-emerald-800 dark:bg-emerald-900/40 dark:text-emerald-300',
  Balanced: 'bg-blue-100 text-blue-800 dark:bg-blue-900/40 dark:text-blue-300',
  Cautious: 'bg-amber-100 text-amber-800 dark:bg-amber-900/40 dark:text-amber-300',
  'Risk-Off': 'bg-rose-100 text-rose-800 dark:bg-rose-900/40 dark:text-rose-300',
}

const SUB_BAR_COLOR: Record<'positive' | 'neutral' | 'caution' | 'negative', string> = {
  positive: 'bg-emerald-500',
  neutral: 'bg-blue-500',
  caution: 'bg-amber-500',
  negative: 'bg-rose-500',
}

const STANCE_BADGE: Record<'Overweight' | 'Neutral' | 'Defensive' | 'Watch', string> = {
  Overweight: 'bg-emerald-100 text-emerald-700 dark:bg-emerald-900/40 dark:text-emerald-300',
  Neutral: 'bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300',
  Defensive: 'bg-rose-100 text-rose-700 dark:bg-rose-900/40 dark:text-rose-300',
  Watch: 'bg-amber-100 text-amber-800 dark:bg-amber-900/40 dark:text-amber-300',
}

export default function MacroRegimeBanner({
  macro,
  portfolioId,
  portfolioAnalytics,
  baseCurrency,
}: Props) {
  const { regime } = macro
  const [aiContent, setAiContent] = useState<string | null>(null)
  const [aiGeneratedAt, setAiGeneratedAt] = useState<string | null>(null)
  const [aiLoading, setAiLoading] = useState(false)
  const [aiError, setAiError] = useState<string | null>(null)

  useEffect(() => {
    setAiContent(null)
    setAiGeneratedAt(null)
    setAiError(null)
  }, [portfolioId, baseCurrency])

  const fit = portfolioAnalytics ? buildPortfolioMacroFit(portfolioAnalytics, macro) : null

  const runAiMacroCheck = async (forceRefresh = false) => {
    if (!portfolioId) return
    setAiLoading(true)
    setAiError(null)
    try {
      const res = await fetch('/api/macro/insights', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ portfolioId, baseCurrency, forceRefresh }),
      })
      const json = await res.json()
      if (!res.ok) {
        throw new Error(typeof json.error === 'string' ? json.error : 'Failed to generate macro insights')
      }
      setAiContent(json.data.content)
      setAiGeneratedAt(json.data.generatedAt)
    } catch (err: any) {
      setAiError(err.message ?? 'Failed to generate macro insights')
    } finally {
      setAiLoading(false)
    }
  }

  return (
    <div className="space-y-6">
      {/* Composite Regime Score + 5 Sub-scores */}
      <div className="card">
        <div className="card-header flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-indigo-100 text-indigo-600 dark:bg-indigo-900/40 dark:text-indigo-300 flex items-center justify-center">
              <Compass className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-lg font-bold text-slate-900 dark:text-white">
                Composite Macro Regime
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Blends stock volatility, bond volatility, credit spreads, S&P trend, and sector rotation
              </p>
            </div>
          </div>

          <div className="flex items-center gap-3">
            <div className="text-right">
              <p className="text-2xl font-black text-slate-900 dark:text-white tabular-nums leading-none">
                {regime.score}
                <span className="text-xs font-semibold text-slate-400"> / 100</span>
              </p>
            </div>
            <span className={`px-3 py-1.5 rounded-xl text-xs font-bold ${REGIME_BADGE[regime.label]}`}>
              {regime.label}
            </span>
          </div>
        </div>

        <div className="card-body space-y-5">
          {/* Gauge Track */}
          <div>
            <div className="h-2.5 w-full rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
              <div
                className="h-full rounded-full bg-gradient-to-r from-rose-500 via-amber-400 to-emerald-500 transition-all duration-500"
                style={{ width: `${regime.score}%` }}
              />
            </div>
            <div className="flex justify-between text-[10px] font-semibold text-slate-400 mt-1">
              <span>0 · Risk-Off</span>
              <span>35 · Cautious</span>
              <span>50 · Balanced</span>
              <span>70+ · Risk-On</span>
            </div>
          </div>

          <p className="text-sm text-slate-700 dark:text-slate-200 leading-relaxed">
            {regime.summary}
          </p>

          {/* 5 Sub-Score Breakdown */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
            {regime.subScores.map(sub => (
              <div
                key={sub.id}
                className="p-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/50 space-y-1.5"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[11px] font-bold text-slate-700 dark:text-slate-200 truncate">
                    {sub.label}
                  </span>
                  <span className="text-xs font-mono font-bold text-slate-900 dark:text-white">
                    {sub.reading}
                  </span>
                </div>
                <div className="h-1.5 w-full rounded-full bg-slate-200 dark:bg-slate-700 overflow-hidden">
                  <div
                    className={`h-full rounded-full ${SUB_BAR_COLOR[sub.status]}`}
                    style={{ width: `${sub.score}%` }}
                  />
                </div>
                <p className="text-[11px] text-slate-500 dark:text-slate-400 leading-snug">
                  {sub.note}
                </p>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Playbook + Portfolio Fit */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {/* Macro Action Playbook */}
        <div className="card">
          <div className="card-header">
            <h3 className="font-semibold text-slate-900 dark:text-white">
              Macro Action Playbook (調動參考)
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Practical tilt guidelines — use gradual rebalancing rather than all-in timing.
            </p>
          </div>
          <div className="card-body space-y-3">
            {regime.playbook.map(item => (
              <div
                key={item.area}
                className="p-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-800/40 space-y-1"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-sm font-bold text-slate-900 dark:text-white">
                    {item.area}
                  </span>
                  <span className={`badge ${STANCE_BADGE[item.stance]}`}>{item.stance}</span>
                </div>
                <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                  {item.guidance}
                </p>
              </div>
            ))}
          </div>
        </div>

        {/* Portfolio vs Current Regime + AI Macro Commentary */}
        <div className="card flex flex-col justify-between">
          <div>
            <div className="card-header flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <ShieldCheck className="w-4 h-4 text-blue-600 dark:text-blue-400" />
                <h3 className="font-semibold text-slate-900 dark:text-white">
                  Your Portfolio vs. Macro Regime
                </h3>
              </div>
              <Link
                href="/strategies"
                className="inline-flex items-center gap-1 text-xs font-semibold text-blue-600 dark:text-blue-400 hover:underline"
              >
                Strategy Lab <ArrowRight className="w-3.5 h-3.5" />
              </Link>
            </div>
            <div className="card-body space-y-3">
              {fit ? (
                <>
                  <p className="text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                    {fit.headline}
                  </p>
                  <ul className="space-y-2">
                    {fit.bullets.map((b, i) => (
                      <li
                        key={i}
                        className="text-xs text-slate-700 dark:text-slate-200 bg-slate-50 dark:bg-slate-800/50 border border-slate-200 dark:border-slate-700 rounded-xl p-2.5 leading-relaxed"
                      >
                        {b}
                      </li>
                    ))}
                  </ul>
                </>
              ) : (
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Create or select a portfolio above to compare your actual allocation against the current macro regime.
                </p>
              )}

              {/* AI Macro Commentary */}
              {portfolioId && (
                <div className="pt-3 border-t border-slate-100 dark:border-slate-800 space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-bold text-slate-800 dark:text-slate-200 flex items-center gap-1.5">
                      <Sparkles className="w-3.5 h-3.5 text-purple-500" />
                      AI Macro + Portfolio Commentary
                    </span>
                    <button
                      type="button"
                      onClick={() => runAiMacroCheck(Boolean(aiContent))}
                      disabled={aiLoading}
                      className="btn-secondary text-xs py-1.5 px-3"
                    >
                      {aiLoading ? (
                        <>
                          <RefreshCw className="w-3.5 h-3.5 animate-spin" /> Analyzing...
                        </>
                      ) : aiContent ? (
                        <>
                          <RefreshCw className="w-3.5 h-3.5" /> Regenerate
                        </>
                      ) : (
                        <>
                          <Sparkles className="w-3.5 h-3.5" /> Analyze My Fit
                        </>
                      )}
                    </button>
                  </div>

                  {aiError && (
                    <p className="text-xs text-rose-600 dark:text-rose-400">{aiError}</p>
                  )}

                  {aiContent && (
                    <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 space-y-2">
                      <pre className="whitespace-pre-wrap font-sans text-xs text-slate-700 dark:text-slate-200 leading-relaxed">
                        {aiContent}
                      </pre>
                      {aiGeneratedAt && (
                        <p className="text-[10px] text-slate-400 flex items-center gap-1">
                          <Clock className="w-3 h-3" /> {new Date(aiGeneratedAt).toLocaleString()}
                        </p>
                      )}
                    </div>
                  )}
                </div>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  )
}
