// src/types/index.ts
// Shared TypeScript types across the application

export type Currency = 'USD' | 'HKD' | 'CAD' | 'TWD' | 'CNY' | 'EUR' | 'GBP' | 'JPY' | 'SGD'

export type AssetType =
  | 'STOCK'
  | 'ETF'
  | 'CASH'
  | 'FIXED_INCOME'
  | 'WEALTH_INSURANCE'
  | 'CRYPTO'
  | 'STRUCTURED'
  | 'TIME_DEPOSIT'
  | 'DERIVATIVE'

export interface AlertThresholds {
  concentrationPct: number
  driftPct: number
  drawdownPct: number
  maturityDays: number
}

export interface Portfolio {
  id: string
  name: string
  ownerName: string
  baseCurrency: Currency
  description?: string | null
  alertConfig?: string | null
  createdAt: string
  updatedAt: string
  holdings: Holding[]
}

export interface HoldingTransaction {
  id: string
  type: 'BUY' | 'SELL' | 'DIVIDEND' | string
  quantity: number
  price: number
  fees: number
  date: string
  notes?: string | null
  createdAt?: string
}

export interface Holding {
  id: string
  assetName: string
  ticker?: string | null
  assetType: AssetType
  quantity: number
  purchasePrice: number
  currency: Currency
  purchaseDate: string
  currentPrice?: number | null
  manualPrice?: number | null
  notes?: string | null
  entity?: string | null
  domicile?: string | null
  riskLevel?: number | null
  strategyBucketId?: string | null
  maturityDate?: string | null
  expectedApr?: number | null
  targetBuyPrice?: number | null
  targetSellPrice?: number | null
  isActive: boolean
  portfolioId: string
  createdAt: string
  updatedAt: string
  transactions?: HoldingTransaction[]
}

// Computed holding with analytics
export interface HoldingWithAnalytics extends Holding {
  effectivePrice: number      // manualPrice ?? currentPrice ?? purchasePrice
  marketValue: number         // quantity * effectivePrice (in holding currency)
  marketValueBase: number     // converted to portfolio base currency
  costBasis: number           // quantity * purchasePrice (in holding currency or base)
  gainLoss: number            // marketValue - costBasis
  gainLossPct: number         // gainLoss / costBasis * 100
  allocationPct: number       // marketValueBase / totalPortfolioValue * 100
  dividendsBase?: number      // total dividends received in base currency
  realizedGainLossBase?: number // realized P&L from sells in base currency
  effectiveEntity?: string
  effectiveDomicile?: string
  effectiveRiskLevel?: number
}

export interface PortfolioAnalytics {
  totalValue: number
  totalCost: number
  totalGainLoss: number
  totalGainLossPct: number
  totalDividends: number
  realizedGainLoss: number
  totalReturn: number         // unrealized + realized + dividends
  totalReturnPct: number
  dailyChange: number
  dailyChangePct: number
  volatility: number
  history: { date: string; value: number }[]
  benchmarkSymbol?: string
  benchmarkComparison?: { date: string; portfolioPct: number; benchmarkPct: number }[]
  holdings: HoldingWithAnalytics[]
  allocationByType: { name: string; value: number; pct: number }[]
  currencyExposure: { currency: string; value: number; pct: number }[]
  entityBreakdown: { name: string; value: number; pct: number }[]
  domicileBreakdown: { name: string; value: number; pct: number }[]
  riskLevelBreakdown: { level: number; name: string; value: number; pct: number }[]
  topHoldings: HoldingWithAnalytics[]
  concentrationRisk: number   // top holding % of portfolio
  monthlyDividends?: { month: string; amount: number }[]
  projectedAnnualIncome?: number
  taxYearSummary?: {
    year: number
    realizedGainLoss: number
    dividends: number
    sellProceeds: number
    sellCostBasis: number
    sellCount: number
    dividendCount: number
  }[]
}

export interface FxRates {
  base: Currency
  rates: Record<string, number>
  timestamp: number
}

export interface MarketPrice {
  ticker: string
  price: number
  currency: string
  name?: string
  change?: number
  changePct?: number
  source: 'yahoo' | 'manual' | 'cache'
}

export interface AiInsight {
  portfolioId: string
  content: string
  generatedAt: string
}

// API response wrappers
export interface ApiResponse<T> {
  data?: T
  error?: string
  message?: string
}

// Strategy System Types
export interface StrategyLeaf {
  id: string
  label: string        // "US Equities", "Gold ETF", "TIPS"
  weight: number       // 0–1 (fraction of parent bucket)
  assetType?: AssetType
  ticker?: string      // legacy/simple target
  tickers?: string[]   // preferred for multi-asset mapping (e.g., ["IAU", "GLD"])
  keywords?: string[]  // text-based detection (e.g., ["Gold", "Silver"])
}

export interface StrategyBucket {
  id: string
  label: string
  weight: number       // fraction of parent (root sums to 1.0)
  children: (StrategyBucket | StrategyLeaf)[]
}

export type StrategyNode = StrategyBucket | StrategyLeaf

export interface InvestmentStrategy {
  id: string
  name: string
  description?: string | null
  isActive: boolean
  portfolioId: string
  tree: StrategyBucket
  createdAt: string
  updatedAt: string
}

export interface DriftItem {
  bucketId: string
  label: string
  targetPct: number
  actualPct: number
  driftPct: number
  driftValue: number
  holdings: HoldingWithAnalytics[] // Attribution for transparency
}

export interface TradeOrder {
  action: 'BUY' | 'SELL'
  label: string
  bucketId: string
  amount: number
  pct: number
  holdings: HoldingWithAnalytics[] // Added for transparency
}

export interface DriftReport {
  strategyId: string
  strategyName: string
  totalValue: number
  items: DriftItem[]
  tradeOrders: TradeOrder[]
  evaluatedAt: string
}

// Macro Radar Types
export interface MacroTimePoint {
  date: string
  value: number
}

export interface MacroSeriesMetric {
  id: string
  label: string
  unit: '%' | 'pts' | 'idx'
  current: number | null
  prevChange: number | null
  status: 'calm' | 'normal' | 'caution' | 'stress'
  statusLabel: string
  summary: string
  series: MacroTimePoint[]
}

export interface SectorSentimentItem {
  ticker: string
  name: string
  group: 'cyclical' | 'defensive'
  price: number
  return1M: number
  return3M: number
  relStrength1M: number
  rsi14: number
  pctVsSma50: number
  rating: 'Overheated' | 'Leading' | 'Neutral' | 'Cooling' | 'Oversold'
}

export interface RegionalPulseItem {
  ticker: string
  name: string
  region: string
  price: number
  return1M: number
  return3M: number
  pctVsSma50: number
}

export interface MacroSubScore {
  id: string
  label: string
  score: number
  weight: number
  reading: string
  status: 'positive' | 'neutral' | 'caution' | 'negative'
  note: string
}

export interface MacroRegime {
  score: number
  label: 'Risk-On' | 'Balanced' | 'Cautious' | 'Risk-Off'
  summary: string
  subScores: MacroSubScore[]
  playbook: {
    area: string
    stance: 'Overweight' | 'Neutral' | 'Defensive' | 'Watch'
    guidance: string
  }[]
}

export interface MacroSnapshot {
  range: '3M' | '1Y'
  fetchedAt: string
  regime: MacroRegime
  stress: {
    vix: MacroSeriesMetric
    move: MacroSeriesMetric
    financialStress: MacroSeriesMetric
  }
  bonds: {
    yield10Y: MacroSeriesMetric
    yield2Y: MacroSeriesMetric
    yieldCurve: MacroSeriesMetric
    highYieldSpread: MacroSeriesMetric
  }
  sectors: SectorSentimentItem[]
  offensiveDefensiveRatio: MacroTimePoint[]
  regional: RegionalPulseItem[]
  dxy: MacroSeriesMetric
  warnings: string[]
}
