// src/lib/dynamic-risk.test.ts
import { describe, expect, it } from 'vitest'
import {
  classifyGeopoliticalLevel,
  computeHoldingDynamicRisk,
  computeHoldingVolatilityMetrics,
  scoreHeadlineRisk,
} from '@/lib/dynamic-risk'
import type { MacroSnapshot } from '@/types'

function makeMacroSnapshot(overrides: Partial<{ vix: number; hy: number; stl: number; move: number; china1M: number }> = {}): MacroSnapshot {
  const { vix = 18, hy = 3.5, stl = 0.0, move = 95, china1M = 0 } = overrides
  return {
    range: '3M',
    fetchedAt: '2026-12-09T00:00:00Z',
    regime: {
      score: vix >= 28 ? 25 : 55,
      label: vix >= 28 ? 'Risk-Off' : 'Balanced',
      summary: 'Test regime',
      subScores: [],
      playbook: [],
    },
    stress: {
      vix: { id: 'vix', label: 'VIX', unit: 'pts', current: vix, prevChange: 0, status: 'normal', statusLabel: 'Normal', summary: '', series: [] },
      move: { id: 'move', label: 'MOVE', unit: 'pts', current: move, prevChange: 0, status: 'normal', statusLabel: 'Normal', summary: '', series: [] },
      financialStress: { id: 'stl', label: 'STLFSI4', unit: 'idx', current: stl, prevChange: 0, status: 'normal', statusLabel: 'Normal', summary: '', series: [] },
    },
    bonds: {
      yield10Y: { id: 'dgs10', label: '10Y', unit: '%', current: 4.2, prevChange: 0.02, status: 'normal', statusLabel: 'Normal', summary: '', series: [] },
      yield2Y: { id: 'dgs2', label: '2Y', unit: '%', current: 4.0, prevChange: 0.01, status: 'normal', statusLabel: 'Normal', summary: '', series: [] },
      yieldCurve: { id: 't10y2y', label: '10Y-2Y', unit: '%', current: 0.2, prevChange: 0, status: 'normal', statusLabel: 'Normal', summary: '', series: [] },
      highYieldSpread: { id: 'hy', label: 'HY', unit: '%', current: hy, prevChange: 0, status: 'normal', statusLabel: 'Normal', summary: '', series: [] },
    },
    sectors: [],
    offensiveDefensiveRatio: [],
    regional: [
      { ticker: 'MCHI', name: 'MSCI China', region: 'China', price: 45, return1M: china1M, return3M: china1M, pctVsSma50: china1M },
      { ticker: 'SPY', name: 'S&P 500', region: 'US Broad', price: 580, return1M: 2.0, return3M: 5.0, pctVsSma50: 1.5 },
    ],
    dxy: { id: 'dxy', label: 'DXY', unit: 'idx', current: 103, prevChange: 0, status: 'normal', statusLabel: 'Normal', summary: '', series: [] },
    warnings: [],
  }
}

describe('computeHoldingVolatilityMetrics', () => {
  it('returns null when fewer than 10 price points exist', () => {
    expect(computeHoldingVolatilityMetrics([{ date: '2026-12-01', price: 100 }])).toEqual({
      annualizedVolPct: null,
      drawdown90dPct: null,
    })
  })

  it('computes annualized volatility and drawdown accurately', () => {
    const prices = Array.from({ length: 20 }, (_, i) => ({
      date: `2026-11-${String(i + 1).padStart(2, '0')}`,
      price: i < 10 ? 100 + i * 2 : 118 - (i - 10) * 3,
    }))
    const metrics = computeHoldingVolatilityMetrics(prices)
    expect(metrics.annualizedVolPct).not.toBeNull()
    expect(metrics.annualizedVolPct!).toBeGreaterThan(20)
    // Peak at i=9 was 118, latest at i=19 is 118 - 27 = 91 -> (91-118)/118 = -22.88%
    expect(metrics.drawdown90dPct).toBeCloseTo(-22.88, 1)
  })
})

describe('scoreHeadlineRisk', () => {
  it('scores risk headlines higher when recent and lowers delta on calming news', () => {
    const now = new Date('2026-12-09T12:00:00Z').getTime()
    const risky = scoreHeadlineRisk(
      [
        { title: 'New US tariffs and geopolitical conflict weigh on tech stocks', publishedAt: '2026-12-09T06:00:00Z' },
        { title: 'Antitrust probe threatens chipmakers', publishedAt: '2026-12-08T12:00:00Z' },
      ],
      now
    )
    expect(risky.delta).toBeGreaterThan(0.25)
    expect(risky.riskCount).toBe(2)

    const calm = scoreHeadlineRisk(
      [
        { title: 'Company beats earnings and raises guidance after trade deal', publishedAt: '2026-12-09T06:00:00Z' },
      ],
      now
    )
    expect(calm.delta).toBeLessThan(0)
    expect(calm.calmCount).toBe(1)
  })
})

describe('computeHoldingDynamicRisk', () => {
  it('keeps Cash anchored near 1.0 via damping while Stocks react strongly under stress', () => {
    const stressMacro = makeMacroSnapshot({ vix: 34, hy: 5.5, stl: 0.9, china1M: -10 })
    const now = new Date('2026-12-09T12:00:00Z').getTime()
    const badNews = scoreHeadlineRisk(
      [{ title: 'Tariff escalation and war fears rattle markets', publishedAt: '2026-12-09T06:00:00Z' }],
      now
    )

    const cashDyn = computeHoldingDynamicRisk({
      holdingId: 'c1',
      ticker: null,
      assetType: 'CASH',
      domicile: 'Hong Kong',
      baseRisk: 1.0,
      annualizedVolPct: null,
      drawdown90dPct: null,
      macro: stressMacro,
      tickerHeadlines: null,
      globalHeadlines: badNews,
    })

    const stockDyn = computeHoldingDynamicRisk({
      holdingId: 's1',
      ticker: '9988.HK',
      assetType: 'STOCK',
      domicile: 'China',
      baseRisk: 4.1,
      annualizedVolPct: 48,
      drawdown90dPct: -20,
      macro: stressMacro,
      tickerHeadlines: badNews,
      globalHeadlines: badNews,
    })

    expect(cashDyn.dynamicRisk).toBeLessThan(1.15)
    expect(stockDyn.dynamicRisk).toBeGreaterThan(4.6)
    expect(stockDyn.dynamicRisk).toBeLessThanOrEqual(5.0)
    expect(stockDyn.reasons.length).toBeGreaterThan(0)
    expect(classifyGeopoliticalLevel(badNews.delta, 34, 0.9)).toBe('High')
  })

  it('supports plugging custom extraVectors cleanly and respects clamping', () => {
    const calmMacro = makeMacroSnapshot({ vix: 12 })
    const noNews = scoreHeadlineRisk([])
    const dyn = computeHoldingDynamicRisk({
      holdingId: 'e1',
      ticker: 'CSPX.L',
      assetType: 'ETF',
      domicile: 'United States',
      baseRisk: 3.5,
      annualizedVolPct: 12,
      drawdown90dPct: 0,
      macro: calmMacro,
      tickerHeadlines: noNews,
      globalHeadlines: noNews,
      extraVectors: [
        {
          id: 'earnings',
          label: 'Earnings Proximity',
          rawDelta: 0.25,
          weightedDelta: 0.25,
          detail: 'Earnings in 3 days',
        },
      ],
    })

    expect(dyn.vectors.some(v => v.id === 'earnings')).toBe(true)
    expect(dyn.dynamicRisk).toBeGreaterThanOrEqual(1.0)
    expect(dyn.dynamicRisk).toBeLessThanOrEqual(5.0)
  })
})
