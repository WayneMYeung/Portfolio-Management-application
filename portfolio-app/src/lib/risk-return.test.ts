// src/lib/risk-return.test.ts
import { describe, expect, it } from 'vitest'
import { ASSET_TYPES } from '@/lib/utils'
import type { DynamicRiskAssessment } from '@/lib/dynamic-risk'
import {
  ASSET_TYPE_PROFILES,
  buildAssetTypeRiskReturnPoints,
  buildHoldingRiskReturnPoints,
  buildRadarProfileData,
  computeBlendedPortfolioPoint,
  getHoldingEffectiveReturn,
  layoutBubblePoints,
} from '@/lib/risk-return'
import type { HoldingWithAnalytics } from '@/types'

function makeHolding(overrides: Partial<HoldingWithAnalytics> = {}): HoldingWithAnalytics {
  return {
    id: 'h1',
    assetName: 'Sample Asset',
    ticker: 'AAPL',
    assetType: 'STOCK',
    quantity: 10,
    purchasePrice: 100,
    currency: 'USD',
    purchaseDate: '2024-01-01',
    isActive: true,
    portfolioId: 'p1',
    createdAt: '2024-01-01',
    updatedAt: '2024-01-01',
    effectivePrice: 110,
    marketValue: 1100,
    marketValueBase: 1100,
    costBasis: 1000,
    gainLoss: 100,
    gainLossPct: 10,
    allocationPct: 50,
    dividendsBase: 0,
    realizedGainLossBase: 0,
    ...overrides,
  }
}

describe('ASSET_TYPE_PROFILES', () => {
  it('covers all 9 asset types with valid risk (1-5) and radar factor (1-10) bounds', () => {
    for (const assetType of ASSET_TYPES) {
      const profile = ASSET_TYPE_PROFILES[assetType]
      expect(profile).toBeDefined()
      expect(profile.riskScore).toBeGreaterThanOrEqual(1)
      expect(profile.riskScore).toBeLessThanOrEqual(5)
      expect(profile.expectedReturnPct).toBeGreaterThan(0)
      for (const score of Object.values(profile.factors)) {
        expect(score).toBeGreaterThanOrEqual(1)
        expect(score).toBeLessThanOrEqual(10)
      }
    }
  })
})

describe('getHoldingEffectiveReturn & buildAssetTypeRiskReturnPoints', () => {
  it('uses expectedApr fallback for fixed/cash assets when market gain is 0', () => {
    const td = makeHolding({
      id: 'td1',
      assetName: 'RBC 6M GIC',
      ticker: null,
      assetType: 'TIME_DEPOSIT',
      effectivePrice: 1,
      marketValue: 1000,
      marketValueBase: 1000,
      costBasis: 1000,
      gainLoss: 0,
      gainLossPct: 0,
      expectedApr: 4.5,
    })

    expect(getHoldingEffectiveReturn(td)).toEqual({ returnPct: 4.5, source: 'apr' })

    const stock = makeHolding({
      id: 's1',
      assetType: 'STOCK',
      marketValueBase: 1000,
      costBasis: 1000,
      gainLoss: 120,
      dividendsBase: 30,
      realizedGainLossBase: 50,
    })

    const points = buildAssetTypeRiskReturnPoints([td, stock], 'actual')
    expect(points).toHaveLength(2)

    const tdPt = points.find(p => p.assetType === 'TIME_DEPOSIT')!
    expect(tdPt.returnSource).toBe('apr')
    expect(tdPt.returnPct).toBeCloseTo(4.5, 5)
    expect(tdPt.risk).toBeCloseTo(1.4, 5)
    expect(tdPt.allocationPct).toBeCloseTo(50, 5)

    const stockPt = points.find(p => p.assetType === 'STOCK')!
    expect(stockPt.returnSource).toBe('actual')
    expect(stockPt.returnPct).toBeCloseTo(20, 5) // (120+30+50)/1000
    expect(stockPt.risk).toBeCloseTo(4.1, 5)
  })

  it('returns all 9 asset types in guide mode and marks owned vs unowned', () => {
    const cash = makeHolding({
      id: 'c1',
      assetType: 'CASH',
      ticker: null,
      marketValueBase: 300,
      costBasis: 300,
      gainLoss: 0,
      expectedApr: 2.0,
    })
    const etf = makeHolding({
      id: 'e1',
      assetType: 'ETF',
      ticker: 'CSPX.L',
      marketValueBase: 700,
      costBasis: 600,
      gainLoss: 100,
    })

    const guidePoints = buildAssetTypeRiskReturnPoints([cash, etf], 'guide')
    expect(guidePoints).toHaveLength(ASSET_TYPES.length)

    const etfPt = guidePoints.find(p => p.assetType === 'ETF')!
    expect(etfPt.owned).toBe(true)
    expect(etfPt.allocationPct).toBeCloseTo(70, 5)
    expect(etfPt.actualReturnPct).toBeCloseTo((100 / 600) * 100, 3)

    const cryptoPt = guidePoints.find(p => p.assetType === 'CRYPTO')!
    expect(cryptoPt.owned).toBe(false)
    expect(cryptoPt.allocationPct).toBe(0)
    expect(cryptoPt.actualReturnPct).toBeUndefined()
  })
})

describe('buildHoldingRiskReturnPoints & computeBlendedPortfolioPoint', () => {
  it('honors manual risk overrides, clamps extreme outlier display returns, and computes blended portfolio', () => {
    const conservativeStock = makeHolding({
      id: 'h1',
      assetName: 'Utility Preferred',
      ticker: 'UTIL',
      assetType: 'STOCK',
      riskLevel: 2, // manual override (inferred STOCK is 4)
      marketValueBase: 500,
      costBasis: 500,
      gainLoss: 50,
    })
    const moonbag = makeHolding({
      id: 'h2',
      assetName: 'Bitcoin',
      ticker: 'BTC-USD',
      assetType: 'CRYPTO',
      marketValueBase: 500,
      costBasis: 100,
      gainLoss: 400, // +400% return -> clamped visually at 150%
    })

    const holdingPts = buildHoldingRiskReturnPoints([conservativeStock, moonbag])
    const utilPt = holdingPts.find(p => p.id === 'h1')!
    const btcPt = holdingPts.find(p => p.id === 'h2')!

    expect(utilPt.risk).toBe(2)
    expect(btcPt.returnPct).toBeCloseTo(400, 5)
    expect(btcPt.displayReturnPct).toBe(150)
    expect(btcPt.clamped).toBe(true)

    const blended = computeBlendedPortfolioPoint([conservativeStock, moonbag], 'actual')!
    expect(blended).not.toBeNull()
    expect(blended.isPortfolioMarker).toBe(true)
    // Risk = (2*500 + 4.8*500)/1000 = 3.4
    expect(blended.risk).toBeCloseTo(3.4, 5)
    // Total return = (50 + 400) / (500 + 100) = 75%
    expect(blended.returnPct).toBeCloseTo(75, 5)
    expect(computeBlendedPortfolioPoint([], 'actual')).toBeNull()
  })
})

describe('buildRadarProfileData', () => {
  it('computes value-weighted 5-factor portfolio scores and overlays selected asset types', () => {
    const cash = makeHolding({
      id: 'c1',
      assetType: 'CASH',
      ticker: null,
      marketValueBase: 500,
      costBasis: 500,
      gainLoss: 0,
    })
    const stock = makeHolding({
      id: 's1',
      assetType: 'STOCK',
      ticker: 'AAPL',
      marketValueBase: 500,
      costBasis: 500,
      gainLoss: 0,
    })

    const radar = buildRadarProfileData([cash, stock], ['FIXED_INCOME'])
    // 50% CASH (growth 1, safety 10) + 50% STOCK (growth 9, safety 4) => growth 5.0, safety 7.0
    expect(radar.portfolioScores.growth).toBeCloseTo(5, 5)
    expect(radar.portfolioScores.safety).toBeCloseTo(7, 5)

    const liquidityRow = radar.data.find(d => d.key === 'liquidity')!
    // 50% * 10 + 50% * 9 = 9.5
    expect(liquidityRow.portfolio).toBeCloseTo(9.5, 5)
    expect(liquidityRow.FIXED_INCOME).toBe(ASSET_TYPE_PROFILES.FIXED_INCOME.factors.liquidity)
    expect(radar.strongest).toBe('Liquidity')
  })
})

describe('layoutBubblePoints', () => {
  it('separates overlapping same-tier holdings via beeswarm X-dodge and resolves non-colliding labels', () => {
    const holdings: HoldingWithAnalytics[] = [
      makeHolding({ id: 'c1', assetName: 'Cash', ticker: null, assetType: 'CASH', allocationPct: 22, marketValueBase: 2200, costBasis: 2200, gainLoss: 0 }),
      makeHolding({ id: 'c2', assetName: 'HK Cash', ticker: null, assetType: 'CASH', allocationPct: 8, marketValueBase: 800, costBasis: 800, gainLoss: 0 }),
      makeHolding({ id: 's1', assetName: 'Alphabet', ticker: 'GOOG', assetType: 'STOCK', allocationPct: 18, marketValueBase: 1800, costBasis: 1600, gainLoss: 200 }),
      makeHolding({ id: 's2', assetName: 'Taiwan Semi', ticker: 'TSM', assetType: 'STOCK', allocationPct: 15, marketValueBase: 1500, costBasis: 1350, gainLoss: 150 }),
      makeHolding({ id: 's3', assetName: 'Microsoft', ticker: 'MSFT', assetType: 'STOCK', allocationPct: 12, marketValueBase: 1200, costBasis: 1250, gainLoss: -50 }),
      makeHolding({ id: 's4', assetName: 'CSPX', ticker: 'CSPX.L', assetType: 'ETF', allocationPct: 25, marketValueBase: 2500, costBasis: 2450, gainLoss: 50 }),
    ]

    const pts = buildHoldingRiskReturnPoints(holdings)
    const laidOut = layoutBubblePoints(pts, [-20, 40])

    const c1 = laidOut.find(p => p.id === 'c1')!
    const c2 = laidOut.find(p => p.id === 'c2')!
    expect(c1.plotRisk).not.toBe(c2.plotRisk)
    expect(c1.plotRisk!).toBeLessThan(3)
    expect(c2.plotRisk!).toBeLessThan(3)

    const stocks = laidOut.filter(p => p.assetType === 'STOCK')
    const distinctX = new Set(stocks.map(s => s.plotRisk))
    expect(distinctX.size).toBeGreaterThanOrEqual(2)
    for (const s of stocks) {
      expect(s.risk).toBeCloseTo(4.1, 5)
      expect(s.plotRisk!).toBeGreaterThan(3)
    }

    // Highest-weight holdings always keep visible labels
    expect(c1.labelPlacement).not.toBe('hidden')
    expect(laidOut.find(p => p.id === 's4')!.labelPlacement).not.toBe('hidden')
  })
})

describe('dynamic risk integration in risk-return', () => {
  it('overlays dynamic risk deltas on bubbles and adjusts Radar Capital Safety', () => {
    const stock = makeHolding({
      id: 'h-stock',
      assetType: 'STOCK',
      ticker: 'NVDA',
      marketValueBase: 1000,
      costBasis: 800,
      gainLoss: 200,
    })

    const mockAssessment: DynamicRiskAssessment = {
      generatedAt: '2026-12-09T01:00:00Z',
      cached: false,
      scoringEngine: 'quantitative-lexicon',
      macroRegime: {
        label: 'Cautious',
        score: 40,
        vix: 25,
        creditSpread: 4.1,
        financialStress: 0.3,
        move: 105,
        geopoliticalLevel: 'Elevated',
      },
      topGeopoliticalHeadlines: [],
      byHoldingId: {
        'h-stock': {
          holdingId: 'h-stock',
          ticker: 'NVDA',
          assetType: 'STOCK',
          domicile: 'United States',
          baseRisk: 4.1,
          dynamicRisk: 4.65,
          delta: 0.55,
          sensitivity: 1.0,
          marketDelta: 0.3,
          macroDomicileDelta: 0.15,
          newsGeoDelta: 0.1,
          annualizedVolPct: 42,
          drawdown90dPct: -10,
          vectors: [],
          reasons: [],
          headlines: [],
        },
      },
    }

    const pts = buildHoldingRiskReturnPoints([stock], mockAssessment)
    expect(pts[0].risk).toBeCloseTo(4.65, 5)
    expect(pts[0].baseRisk).toBeCloseTo(4.1, 5)
    expect(pts[0].riskDelta).toBeCloseTo(0.55, 5)

    const radarStatic = buildRadarProfileData([stock], [])
    const radarDynamic = buildRadarProfileData([stock], [], mockAssessment)
    expect(radarDynamic.portfolioScores.safety).toBeLessThan(radarStatic.portfolioScores.safety)
    expect(radarDynamic.safetyDelta).toBeLessThan(0)
  })
})
