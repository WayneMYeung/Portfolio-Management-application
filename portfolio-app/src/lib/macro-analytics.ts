// src/lib/macro-analytics.ts
// Pure macro math, FRED CSV parser, sector sentiment ratings, and regime playbook engine

import type {
  MacroRegime,
  MacroSnapshot,
  MacroSubScore,
  MacroTimePoint,
  PortfolioAnalytics,
  SectorSentimentItem,
} from '@/types'

/**
 * Parses a FRED CSV string (headers like DATE,VALUE or observation_date,SERIES),
 * skips missing '.' entries, sorts ascending, and keeps the last `maxDays`
 * relative to the latest observation date.
 */
export function parseFredCsv(csvText: string, maxDays: number): MacroTimePoint[] {
  const lines = csvText
    .split(/\r?\n/)
    .map(l => l.trim())
    .filter(Boolean)

  if (lines.length < 2) return []

  const points: MacroTimePoint[] = []
  for (let i = 1; i < lines.length; i++) {
    const parts = lines[i].split(',')
    if (parts.length < 2) continue
    const dateStr = parts[0].trim()
    const rawVal = parts[1].trim()
    if (!dateStr || !rawVal || rawVal === '.') continue
    const val = Number(rawVal)
    if (!Number.isFinite(val)) continue
    if (!/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) continue
    points.push({ date: dateStr, value: val })
  }

  if (points.length === 0) return []

  points.sort((a, b) => a.date.localeCompare(b.date))
  if (maxDays <= 0) return points

  const latestMs = new Date(`${points[points.length - 1].date}T00:00:00Z`).getTime()
  const cutoffMs = latestMs - maxDays * 24 * 60 * 60 * 1000
  return points.filter(pt => new Date(`${pt.date}T00:00:00Z`).getTime() >= cutoffMs)
}

/**
 * Computes standard 14-period Wilder RSI (0-100).
 * Returns 50 when insufficient history is available.
 */
export function computeRsi(prices: number[], period = 14): number {
  if (prices.length < period + 1 || period <= 0) return 50

  let gainSum = 0
  let lossSum = 0
  for (let i = 1; i <= period; i++) {
    const diff = prices[i] - prices[i - 1]
    if (diff >= 0) gainSum += diff
    else lossSum += Math.abs(diff)
  }

  let avgGain = gainSum / period
  let avgLoss = lossSum / period

  for (let i = period + 1; i < prices.length; i++) {
    const diff = prices[i] - prices[i - 1]
    const gain = diff > 0 ? diff : 0
    const loss = diff < 0 ? Math.abs(diff) : 0
    avgGain = (avgGain * (period - 1) + gain) / period
    avgLoss = (avgLoss * (period - 1) + loss) / period
  }

  if (avgLoss === 0 && avgGain === 0) return 50
  if (avgLoss === 0) return 100
  if (avgGain === 0) return 0

  const rs = avgGain / avgLoss
  return Number((100 - 100 / (1 + rs)).toFixed(1))
}

/**
 * Simple Moving Average over the trailing `window` bars.
 */
export function computeSma(prices: number[], window: number): number | null {
  if (window <= 0 || prices.length < window) return null
  const slice = prices.slice(prices.length - window)
  const sum = slice.reduce((acc, v) => acc + v, 0)
  return sum / window
}

/**
 * Percentage return over `lookbackBars` trading bars.
 */
export function computeReturnPct(prices: number[], lookbackBars: number): number {
  if (prices.length < 2 || lookbackBars <= 0) return 0
  const startIdx = Math.max(0, prices.length - 1 - lookbackBars)
  const startPrice = prices[startIdx]
  const endPrice = prices[prices.length - 1]
  if (!startPrice || startPrice <= 0) return 0
  return ((endPrice - startPrice) / startPrice) * 100
}

/**
 * Maps RSI-14, price vs 50D SMA (%), and 1M relative strength vs SPY (%)
 * into an objective sector sentiment rating.
 */
export function classifySectorRating(
  rsi14: number,
  pctVsSma50: number,
  relStrength1M: number
): SectorSentimentItem['rating'] {
  if (rsi14 >= 70) return 'Overheated'
  if (rsi14 <= 30) return 'Oversold'
  if (pctVsSma50 > 0 && relStrength1M >= 0.5) return 'Leading'
  if (pctVsSma50 < -1 && relStrength1M <= -1) return 'Cooling'
  return 'Neutral'
}

/**
 * Computes a normalized (first overlap = 100) ratio time series `numerator / denominator`
 * across sorted dates, carrying forward the last known denominator value on minor gaps.
 */
export function computeNormalizedRatioSeries(
  numerator: MacroTimePoint[],
  denominator: MacroTimePoint[]
): MacroTimePoint[] {
  if (numerator.length === 0 || denominator.length === 0) return []

  const numSorted = [...numerator].sort((a, b) => a.date.localeCompare(b.date))
  const denSorted = [...denominator].sort((a, b) => a.date.localeCompare(b.date))

  const denMap = new Map(denSorted.map(pt => [pt.date, pt.value]))
  const firstDenDate = denSorted[0].date

  const raw: MacroTimePoint[] = []
  let lastDen: number | null = null
  let denIdx = 0

  for (const pt of numSorted) {
    if (pt.date < firstDenDate) continue
    while (denIdx < denSorted.length && denSorted[denIdx].date <= pt.date) {
      lastDen = denSorted[denIdx].value
      denIdx++
    }
    const exactOrCarry = denMap.get(pt.date) ?? lastDen
    if (exactOrCarry != null && exactOrCarry > 0 && pt.value > 0) {
      raw.push({ date: pt.date, value: pt.value / exactOrCarry })
    }
  }

  if (raw.length === 0) return []
  const base = raw[0].value
  if (base <= 0) return []

  return raw.map(pt => ({
    date: pt.date,
    value: Number(((pt.value / base) * 100).toFixed(2)),
  }))
}

export interface MacroRegimeInputs {
  vix?: number | null
  move?: number | null
  hySpread?: number | null
  yieldCurve?: number | null
  spyPctVsSma200?: number | null
  offDefReturn3M?: number | null
  dxyReturn3M?: number | null
}

function clampScore(v: number): number {
  return Math.max(0, Math.min(100, Math.round(v)))
}

/**
 * Computes the transparent 0-100 Composite Macro Regime and tailored Playbook.
 * Weights normalize dynamically across non-null inputs so partial upstream data never emits NaN.
 */
export function computeMacroRegime(inputs: MacroRegimeInputs): MacroRegime {
  const subScores: MacroSubScore[] = []

  if (inputs.vix != null && Number.isFinite(inputs.vix)) {
    const vix = inputs.vix
    const score =
      vix <= 15 ? 90 : vix <= 20 ? 72 : vix <= 25 ? 52 : vix <= 32 ? 32 : 12
    const status =
      vix <= 18 ? 'positive' : vix <= 24 ? 'neutral' : vix <= 30 ? 'caution' : 'negative'
    subScores.push({
      id: 'vix',
      label: 'Equity Volatility (VIX)',
      score,
      weight: 20,
      reading: vix.toFixed(1),
      status,
      note:
        vix <= 18
          ? 'Calm stock volatility'
          : vix <= 25
          ? 'Normal/elevated caution'
          : 'High equity fear',
    })
  }

  if (inputs.move != null && Number.isFinite(inputs.move)) {
    const move = inputs.move
    const score =
      move <= 85 ? 88 : move <= 105 ? 70 : move <= 125 ? 45 : 18
    const status =
      move <= 95 ? 'positive' : move <= 115 ? 'neutral' : move <= 130 ? 'caution' : 'negative'
    subScores.push({
      id: 'move',
      label: 'Bond Volatility (MOVE)',
      score,
      weight: 15,
      reading: move.toFixed(1),
      status,
      note:
        move <= 95
          ? 'Rates market is stable'
          : move <= 120
          ? 'Moderate Treasury rate swings'
          : 'High bond market stress',
    })
  }

  if (inputs.hySpread != null && Number.isFinite(inputs.hySpread)) {
    const hy = inputs.hySpread
    const score =
      hy <= 3.2 ? 92 : hy <= 4.0 ? 72 : hy <= 5.0 ? 45 : hy <= 6.5 ? 24 : 10
    const status =
      hy <= 3.5 ? 'positive' : hy <= 4.5 ? 'neutral' : hy <= 5.5 ? 'caution' : 'negative'
    subScores.push({
      id: 'hy_spread',
      label: 'US Credit Safety (HY OAS)',
      score,
      weight: 25,
      reading: `${hy.toFixed(2)}%`,
      status,
      note:
        hy <= 3.5
          ? 'Credit markets healthy'
          : hy <= 5.0
          ? 'Spread widening — watch credit risk'
          : 'Credit stress / recession warning',
    })
  }

  if (inputs.spyPctVsSma200 != null && Number.isFinite(inputs.spyPctVsSma200)) {
    const diff = inputs.spyPctVsSma200
    const score = clampScore(55 + diff * 4.5)
    const status =
      diff >= 3 ? 'positive' : diff >= 0 ? 'neutral' : diff >= -4 ? 'caution' : 'negative'
    subScores.push({
      id: 'spy_trend',
      label: 'S&P 500 Trend (vs 200D)',
      score,
      weight: 20,
      reading: `${diff >= 0 ? '+' : ''}${diff.toFixed(1)}%`,
      status,
      note:
        diff >= 0
          ? 'Primary equity uptrend intact'
          : 'Index trading below 200-day trend',
    })
  }

  if (inputs.offDefReturn3M != null && Number.isFinite(inputs.offDefReturn3M)) {
    const rot = inputs.offDefReturn3M
    const score = clampScore(55 + rot * 4)
    const status =
      rot >= 2 ? 'positive' : rot >= -2 ? 'neutral' : rot >= -6 ? 'caution' : 'negative'
    subScores.push({
      id: 'rotation',
      label: 'Offensive vs Defensive (3M)',
      score,
      weight: 20,
      reading: `${rot >= 0 ? '+' : ''}${rot.toFixed(1)}%`,
      status,
      note:
        rot >= 1
          ? 'Institutions rotating into cyclical growth'
          : rot <= -2
          ? 'Capital rotating into defensive staples'
          : 'Balanced sector leadership',
    })
  }

  const totalWeight = subScores.reduce((s, x) => s + x.weight, 0)
  const score =
    totalWeight > 0
      ? Math.round(subScores.reduce((s, x) => s + x.score * x.weight, 0) / totalWeight)
      : 50

  const label: MacroRegime['label'] =
    score >= 70
      ? 'Risk-On'
      : score >= 50
      ? 'Balanced'
      : score >= 35
      ? 'Cautious'
      : 'Risk-Off'

  const summaryMap: Record<MacroRegime['label'], string> = {
    'Risk-On':
      'Volatility is contained, credit spreads are healthy, and equity trends are supportive. Stay invested near target weights without over-concentrating.',
    Balanced:
      'Macro signals are mixed-to-steady. Stick to your Strategy Lab targets and rebalance gradually rather than making big directional bets.',
    Cautious:
      'Stress gauges or trend signals show friction. Prioritize quality balance sheets, keep adequate cash/short-term Treasuries, and avoid chasing stretched sectors.',
    'Risk-Off':
      'Elevated volatility and/or widening credit spreads signal defensive conditions. Protect capital with cash/short-term Treasuries and rebalance slowly into weakness.',
  }

  // Build transparent Playbook
  const equitiesStance: MacroRegime['playbook'][number]['stance'] =
    label === 'Risk-On' ? 'Overweight' : label === 'Balanced' ? 'Neutral' : 'Defensive'

  const move = inputs.move
  const curve = inputs.yieldCurve
  let bondStance: MacroRegime['playbook'][number]['stance'] = 'Neutral'
  let bondGuidance = 'Keep a balanced mix of short-term cash/T-bills and intermediate Treasury ETFs.'
  if (move != null && move > 115) {
    bondStance = 'Watch'
    bondGuidance =
      'Bond volatility (MOVE) is elevated. Favor short-term T-Bills, money market, or time deposits over long-duration bonds (TLT).'
  } else if (curve != null && curve < 0) {
    bondStance = 'Neutral'
    bondGuidance =
      'Yield curve (10Y-2Y) is inverted — short-term cash/T-Bills pay competitive yields with minimal duration risk.'
  } else if (label === 'Risk-Off' || label === 'Cautious') {
    bondStance = 'Overweight'
    bondGuidance =
      'Positive yield curve and calmer bond volatility support holding intermediate/high-grade Treasuries as equity ballast.'
  }

  const hy = inputs.hySpread
  const creditStance: MacroRegime['playbook'][number]['stance'] =
    hy == null ? 'Neutral' : hy <= 3.5 ? 'Neutral' : hy <= 5.0 ? 'Watch' : 'Defensive'
  const creditGuidance =
    hy == null
      ? 'Credit spread data unavailable; favor investment-grade holdings.'
      : hy <= 3.5
      ? `HY credit spread (${hy.toFixed(2)}%) is tight and calm — corporate default risk is low.`
      : hy <= 5.0
      ? `HY credit spread (${hy.toFixed(2)}%) is widening — prefer quality large-caps over speculative or heavily indebted companies.`
      : `HY credit spread (${hy.toFixed(2)}%) signals credit stress — trim high-yield/speculative exposure and favor Treasuries/cash.`

  const dxyRet = inputs.dxyReturn3M
  const fxStance: MacroRegime['playbook'][number]['stance'] =
    dxyRet == null ? 'Neutral' : dxyRet >= 3 ? 'Watch' : dxyRet <= -2 ? 'Overweight' : 'Neutral'
  const fxGuidance =
    dxyRet == null
      ? 'Watch USD strength when sizing non-USD (HKD/TWD/CNY) holdings.'
      : dxyRet >= 3
      ? `USD (DXY) jumped +${dxyRet.toFixed(1)}% over 3M — strong dollar tightens Asia/HK liquidity; size non-USD risk gradually.`
      : dxyRet <= -2
      ? `USD (DXY) softened ${dxyRet.toFixed(1)}% over 3M — supportive tailwind for HK/Asia equities and non-USD assets.`
      : `USD (DXY) is range-bound (${dxyRet >= 0 ? '+' : ''}${dxyRet.toFixed(1)}% over 3M) — currency impact is muted.`

  return {
    score,
    label,
    summary: summaryMap[label],
    subScores,
    playbook: [
      {
        area: 'Equities & Growth/Tech',
        stance: equitiesStance,
        guidance:
          label === 'Risk-On'
            ? 'Maintain full target equity allocation; trim any overheated sectors (RSI > 70) back toward target.'
            : label === 'Balanced'
            ? 'Hold core equity weights and add incrementally on pullbacks via Strategy Lab.'
            : 'Avoid margin or chasing rallies; tilt toward quality cash-generative companies and defensive sectors.',
      },
      {
        area: 'US Bonds & Cash Duration',
        stance: bondStance,
        guidance: bondGuidance,
      },
      {
        area: 'Corporate Credit Quality',
        stance: creditStance,
        guidance: creditGuidance,
      },
      {
        area: 'USD & Asia / HK Allocation',
        stance: fxStance,
        guidance: fxGuidance,
      },
    ],
  }
}

/**
 * Compares the user's current portfolio allocation and currency exposure
 * against the active MacroSnapshot to produce concrete, non-alarmist notes.
 */
export function buildPortfolioMacroFit(
  analytics: PortfolioAnalytics,
  macro: MacroSnapshot
): { headline: string; bullets: string[] } {
  const bullets: string[] = []
  const total = analytics.totalValue

  if (total <= 0) {
    return {
      headline: 'Add holdings to compare your portfolio against the current macro regime.',
      bullets: ['Once you add positions, Macro Radar will highlight equity/cash balance, currency tilt, and sector risks.'],
    }
  }

  const pctFor = (names: string[]) =>
    analytics.allocationByType
      .filter(a => names.includes(a.name))
      .reduce((s, a) => s + a.pct, 0)

  const equityPct = pctFor(['Stocks', 'ETFs'])
  const cashPct = pctFor(['Cash', 'Time Deposits'])
  const cryptoPct = pctFor(['Crypto'])
  const nonUsdPct = analytics.currencyExposure
    .filter(c => c.currency !== 'USD')
    .reduce((s, c) => s + c.pct, 0)

  const regime = macro.regime.label

  if ((regime === 'Risk-Off' || regime === 'Cautious') && equityPct > 75) {
    bullets.push(
      `Your portfolio is ${equityPct.toFixed(0)}% in Stocks/ETFs while the Macro Regime is ${regime} (${macro.regime.score}/100). Consider raising cash or short-term Treasuries gradually via rebalancing.`
    )
  } else if (regime === 'Risk-On' && cashPct > 30) {
    bullets.push(
      `You hold ${cashPct.toFixed(0)}% in Cash/Time Deposits during a Risk-On regime (${macro.regime.score}/100). Consider dollar-cost averaging excess cash toward your Strategy Lab targets.`
    )
  } else {
    bullets.push(
      `Your ${equityPct.toFixed(0)}% Stocks/ETFs and ${cashPct.toFixed(0)}% Cash/Deposits mix fits reasonably well with today's ${regime} regime (${macro.regime.score}/100).`
    )
  }

  if (analytics.concentrationRisk > 30 && analytics.topHoldings[0]) {
    bullets.push(
      `Concentration check: ${analytics.topHoldings[0].assetName} is ${analytics.concentrationRisk.toFixed(1)}% of your portfolio — trimming above 25–30% reduces single-stock macro shock risk.`
    )
  }

  if (cryptoPct > 15 && (regime === 'Risk-Off' || regime === 'Cautious')) {
    bullets.push(
      `Crypto exposure is ${cryptoPct.toFixed(1)}% while macro conditions are ${regime}. Keep speculative satellite positions sized within your risk tolerance.`
    )
  }

  const dxyChange = macro.dxy.prevChange
  if (nonUsdPct > 35 && dxyChange != null && dxyChange > 2) {
    bullets.push(
      `${nonUsdPct.toFixed(0)}% of your assets are non-USD while the US Dollar Index is strengthening — monitor FX translation effects on HKD/TWD/CNY holdings.`
    )
  } else if (nonUsdPct > 0) {
    bullets.push(
      `Multi-currency exposure: ${nonUsdPct.toFixed(0)}% non-USD across your holdings helps diversify pure USD risk.`
    )
  }

  const overheated = macro.sectors.filter(s => s.rating === 'Overheated').map(s => s.ticker)
  if (overheated.length > 0) {
    bullets.push(
      `Overheated sectors (RSI ≥ 70): ${overheated.join(', ')}. Avoid lump-sum chasing there; rebalance into lagging target buckets instead.`
    )
  }

  return {
    headline: `Portfolio Check vs. ${regime} Macro Regime (${macro.regime.score}/100)`,
    bullets,
  }
}
