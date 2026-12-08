import { describe, expect, it } from 'vitest'
import {
  buildPortfolioMacroFit,
  classifySectorRating,
  computeMacroRegime,
  computeNormalizedRatioSeries,
  computeRsi,
  parseFredCsv,
} from './macro-analytics'
import { computePortfolioAnalytics } from './analytics'
import type { Holding, MacroSnapshot } from '@/types'

describe('parseFredCsv', () => {
  it('parses observation_date rows, skips missing dots, and filters by maxDays', () => {
    const csv = [
      'observation_date,T10Y2Y',
      '2025-01-01,0.20',
      '2026-11-01,.',
      '2026-11-15,-0.10',
      '2026-12-01,0.35',
    ].join('\n')

    const pts = parseFredCsv(csv, 30)
    expect(pts).toEqual([
      { date: '2026-11-15', value: -0.1 },
      { date: '2026-12-01', value: 0.35 },
    ])
  })
})

describe('computeRsi', () => {
  it('returns 100 on strictly rising prices and 0 on strictly falling prices', () => {
    const up = Array.from({ length: 20 }, (_, i) => 100 + i)
    const down = Array.from({ length: 20 }, (_, i) => 200 - i)
    expect(computeRsi(up, 14)).toBe(100)
    expect(computeRsi(down, 14)).toBe(0)
    expect(computeRsi([100, 101], 14)).toBe(50)
  })
})

describe('classifySectorRating', () => {
  it('classifies Overheated, Oversold, Leading, Cooling, and Neutral', () => {
    expect(classifySectorRating(74, 5, 3)).toBe('Overheated')
    expect(classifySectorRating(28, -8, -4)).toBe('Oversold')
    expect(classifySectorRating(60, 3, 2)).toBe('Leading')
    expect(classifySectorRating(42, -3, -2)).toBe('Cooling')
    expect(classifySectorRating(52, 0.2, 0.1)).toBe('Neutral')
  })
})

describe('computeNormalizedRatioSeries', () => {
  it('aligns dates and normalizes base to 100', () => {
    const num = [
      { date: '2026-01-01', value: 100 },
      { date: '2026-01-02', value: 110 },
      { date: '2026-01-03', value: 120 },
    ]
    const den = [
      { date: '2026-01-01', value: 50 },
      { date: '2026-01-03', value: 50 },
    ]
    const ratio = computeNormalizedRatioSeries(num, den)
    expect(ratio).toEqual([
      { date: '2026-01-01', value: 100 },
      { date: '2026-01-02', value: 110 },
      { date: '2026-01-03', value: 120 },
    ])
  })
})

describe('computeMacroRegime', () => {
  it('scores Risk-On vs Risk-Off and handles partial null inputs gracefully', () => {
    const riskOn = computeMacroRegime({
      vix: 13.5,
      move: 80,
      hySpread: 3.0,
      yieldCurve: 0.4,
      spyPctVsSma200: 6.5,
      offDefReturn3M: 5.0,
      dxyReturn3M: -2.5,
    })
    expect(riskOn.label).toBe('Risk-On')
    expect(riskOn.score).toBeGreaterThanOrEqual(70)
    expect(riskOn.playbook).toHaveLength(4)

    const riskOff = computeMacroRegime({
      vix: 36,
      move: 135,
      hySpread: 6.2,
      yieldCurve: -0.5,
      spyPctVsSma200: -8,
      offDefReturn3M: -8,
      dxyReturn3M: 4.5,
    })
    expect(riskOff.label).toBe('Risk-Off')
    expect(riskOff.score).toBeLessThan(35)

    const partial = computeMacroRegime({ vix: 14, move: null, hySpread: null })
    expect(Number.isFinite(partial.score)).toBe(true)
    expect(partial.subScores).toHaveLength(1)
  })
})

describe('buildPortfolioMacroFit', () => {
  it('flags high equity exposure during a Risk-Off macro regime', () => {
    const now = '2026-12-01T00:00:00.000Z'
    const holdings: Holding[] = [
      {
        id: 'h1',
        assetName: 'Tech Stock',
        ticker: 'QQQ',
        assetType: 'ETF',
        quantity: 10,
        purchasePrice: 400,
        currency: 'USD',
        purchaseDate: now,
        currentPrice: 450,
        manualPrice: null,
        notes: null,
        isActive: true,
        portfolioId: 'p1',
        createdAt: now,
        updatedAt: now,
      },
    ]
    const analytics = computePortfolioAnalytics(holdings, { USD: 1 }, 'USD')
    const regime = computeMacroRegime({ vix: 35, hySpread: 6.0, spyPctVsSma200: -8 })
    const macro: MacroSnapshot = {
      range: '3M',
      fetchedAt: now,
      regime,
      stress: {
        vix: { id: 'vix', label: 'VIX', unit: 'pts', current: 35, prevChange: 5, status: 'stress', statusLabel: 'High Fear', summary: '', series: [] },
        move: { id: 'move', label: 'MOVE', unit: 'pts', current: 120, prevChange: 10, status: 'caution', statusLabel: 'Elevated', summary: '', series: [] },
        financialStress: { id: 'stlfsi', label: 'Stress', unit: 'idx', current: 1.2, prevChange: 0.4, status: 'stress', statusLabel: 'Stress', summary: '', series: [] },
      },
      bonds: {
        yield10Y: { id: 'dgs10', label: '10Y', unit: '%', current: 4.5, prevChange: 0.1, status: 'normal', statusLabel: 'Normal', summary: '', series: [] },
        yield2Y: { id: 'dgs2', label: '2Y', unit: '%', current: 4.8, prevChange: 0.1, status: 'normal', statusLabel: 'Normal', summary: '', series: [] },
        yieldCurve: { id: 't10y2y', label: 'Curve', unit: '%', current: -0.3, prevChange: -0.1, status: 'caution', statusLabel: 'Inverted', summary: '', series: [] },
        highYieldSpread: { id: 'hy', label: 'HY', unit: '%', current: 6.0, prevChange: 1.0, status: 'stress', statusLabel: 'Stress', summary: '', series: [] },
      },
      sectors: [],
      offensiveDefensiveRatio: [],
      regional: [],
      dxy: { id: 'dxy', label: 'DXY', unit: 'pts', current: 106, prevChange: 3, status: 'caution', statusLabel: 'Strong USD', summary: '', series: [] },
      warnings: [],
    }

    const fit = buildPortfolioMacroFit(analytics, macro)
    expect(fit.bullets.some(b => b.includes('Stocks/ETFs'))).toBe(true)
    expect(fit.bullets.some(b => b.includes('Concentration check'))).toBe(true)
  })
})
