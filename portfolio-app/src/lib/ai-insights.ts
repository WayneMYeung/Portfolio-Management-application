// src/lib/ai-insights.ts
// Pluggable AI insights module — swap provider via AI_PROVIDER env var

import type { MacroSnapshot, PortfolioAnalytics } from '@/types'
import { buildPortfolioMacroFit } from './macro-analytics'

type Provider = 'mock' | 'openai' | 'anthropic'

const provider: Provider = (process.env.AI_PROVIDER as Provider) ?? 'mock'

/**
 * Main entry point — generates AI insights for a portfolio.
 * Dispatches to the appropriate provider based on AI_PROVIDER env var.
 */
export async function generateAiInsights(
  portfolioName: string,
  analytics: PortfolioAnalytics
): Promise<string> {
  const prompt = buildPrompt(portfolioName, analytics)

  switch (provider) {
    case 'openai':    return callOpenAI(prompt)
    case 'anthropic': return callAnthropic(prompt)
    default:          return mockInsights(portfolioName, analytics)
  }
}

// ─── Prompt Builder ───────────────────────────────────────────────
function buildPrompt(portfolioName: string, a: PortfolioAnalytics): string {
  const topHoldingNames = a.topHoldings.slice(0, 5).map(
    h => `${h.assetName} (${h.allocationPct.toFixed(1)}%)`
  ).join(', ')

  return `You are a financial advisor analyzing a personal investment portfolio.

Portfolio: ${portfolioName}
Total Value: $${a.totalValue.toLocaleString()}
Total Unrealized Gain/Loss: ${a.totalGainLossPct.toFixed(2)}%
Realized Gain/Loss: $${a.realizedGainLoss.toLocaleString()}
Dividends Received: $${a.totalDividends.toLocaleString()}
Annualized Volatility: ${a.volatility.toFixed(1)}%
Concentration Risk (top holding): ${a.concentrationRisk.toFixed(1)}%
Top Holdings: ${topHoldingNames}
Asset Allocation: ${a.allocationByType.map(t => `${t.name}: ${t.pct.toFixed(1)}%`).join(', ')}
Currency Exposure: ${a.currencyExposure.map(c => `${c.currency}: ${c.pct.toFixed(1)}%`).join(', ')}

Please provide:
1. A brief portfolio summary (2-3 sentences)
2. Diversification assessment
3. Concentration risk observations
4. Currency risk observations
5. 3 specific, actionable suggestions

Keep the response concise (under 400 words) and in plain text (no markdown headers).`
}

// ─── OpenAI ───────────────────────────────────────────────────────
async function callOpenAI(prompt: string): Promise<string> {
  const res = await fetch('https://api.openai.com/v1/chat/completions', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${process.env.OPENAI_API_KEY}`,
    },
    body: JSON.stringify({
      model: 'gpt-4o-mini', // cost-efficient
      messages: [{ role: 'user', content: prompt }],
      max_tokens: 600,
      temperature: 0.7,
    }),
  })
  if (!res.ok) throw new Error(`OpenAI error: ${res.statusText}`)
  const data = await res.json()
  return data.choices[0]?.message?.content ?? 'No insights generated.'
}

// ─── Anthropic Claude ─────────────────────────────────────────────
async function callAnthropic(prompt: string): Promise<string> {
  const res = await fetch('https://api.anthropic.com/v1/messages', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'x-api-key': process.env.ANTHROPIC_API_KEY ?? '',
      'anthropic-version': '2023-06-01',
    },
    body: JSON.stringify({
      model: 'claude-haiku-4-5-20251001',
      max_tokens: 600,
      messages: [{ role: 'user', content: prompt }],
    }),
  })
  if (!res.ok) throw new Error(`Anthropic error: ${res.statusText}`)
  const data = await res.json()
  return data.content[0]?.text ?? 'No insights generated.'
}

// ─── Mock (demo / no AI key) ──────────────────────────────────────
function mockInsights(portfolioName: string, a: PortfolioAnalytics): string {
  const riskLevel = a.concentrationRisk > 40 ? 'high' : a.concentrationRisk > 20 ? 'moderate' : 'low'
  const topAsset = a.topHoldings[0]?.assetName ?? 'your top holding'
  const currencies = a.currencyExposure.map(c => c.currency).join(', ')

  return `Portfolio Summary for "${portfolioName}":

Your portfolio currently holds ${a.holdings.length} positions with a total value of ${a.totalValue.toLocaleString()}, unrealized return of ${a.totalGainLossPct.toFixed(2)}%, realized P&L of ${a.realizedGainLoss.toLocaleString()}, dividends of ${a.totalDividends.toLocaleString()}, and estimated annualized volatility of ${a.volatility.toFixed(1)}%.

Diversification: ${a.allocationByType.map(t => `${t.name} represents ${t.pct.toFixed(0)}%`).join('; ')}.

Concentration Risk (${riskLevel}): ${topAsset} represents ${a.concentrationRisk.toFixed(1)}% of the portfolio. ${riskLevel === 'high' ? 'This is above the recommended 20-30% threshold for single-position risk.' : 'This is within acceptable concentration limits.'}

Currency Risk: Your portfolio has exposure to ${currencies}. ${a.currencyExposure.length > 3 ? 'Good multi-currency diversification.' : 'Consider diversifying currency exposure further.'}

Suggestions:
1. ${a.concentrationRisk > 30 ? `Consider trimming ${topAsset} to reduce concentration risk below 20%.` : 'Maintain current allocation — concentration is well managed.'}
2. ${a.holdings.some(h => h.assetType === 'CASH') ? 'Review idle cash allocation — consider deploying into income-generating assets.' : 'Consider adding a small cash reserve (3-5%) for rebalancing opportunities.'}
3. Review holdings with a loss of more than 15% and assess whether the original investment thesis still holds.

Note: These insights are AI-generated for informational purposes only. Please consult a licensed financial advisor before making investment decisions.`
}

export async function generateMacroPortfolioInsights(
  portfolioName: string,
  analytics: PortfolioAnalytics,
  macro: MacroSnapshot
): Promise<string> {
  const prompt = buildMacroPrompt(portfolioName, analytics, macro)

  switch (provider) {
    case 'openai':    return callOpenAI(prompt)
    case 'anthropic': return callAnthropic(prompt)
    default:          return mockMacroInsights(portfolioName, analytics, macro)
  }
}

function buildMacroPrompt(
  portfolioName: string,
  a: PortfolioAnalytics,
  m: MacroSnapshot
): string {
  const leading = m.sectors.filter(s => s.rating === 'Leading' || s.rating === 'Overheated').slice(0, 4)
  const cooling = m.sectors.filter(s => s.rating === 'Cooling' || s.rating === 'Oversold').slice(0, 4)

  return `You are a calm, disciplined portfolio strategist helping an individual investor interpret macro data and adjust (rebalance) gradually.

Macro Regime: ${m.regime.label} (${m.regime.score}/100)
Summary: ${m.regime.summary}
Stress Gauges: VIX=${m.stress.vix.current ?? 'n/a'}, MOVE=${m.stress.move.current ?? 'n/a'}, Financial Stress=${m.stress.financialStress.current ?? 'n/a'}
US Bonds: 10Y=${m.bonds.yield10Y.current ?? 'n/a'}%, 2Y=${m.bonds.yield2Y.current ?? 'n/a'}%, 10Y-2Y=${m.bonds.yieldCurve.current ?? 'n/a'}%, HY Spread=${m.bonds.highYieldSpread.current ?? 'n/a'}%
USD Index (DXY): ${m.dxy.current ?? 'n/a'} (${m.dxy.statusLabel})
Leading/Overheated Sectors: ${leading.map(s => `${s.ticker} (${s.rating}, 1M ${s.return1M.toFixed(1)}%)`).join(', ') || 'None'}
Cooling/Oversold Sectors: ${cooling.map(s => `${s.ticker} (${s.rating}, 1M ${s.return1M.toFixed(1)}%)`).join(', ') || 'None'}

Investor Portfolio: ${portfolioName}
Total Value: $${a.totalValue.toLocaleString()}
Allocation: ${a.allocationByType.map(t => `${t.name}: ${t.pct.toFixed(1)}%`).join(', ')}
Currency Exposure: ${a.currencyExposure.map(c => `${c.currency}: ${c.pct.toFixed(1)}%`).join(', ')}
Top Holdings: ${a.topHoldings.slice(0, 5).map(h => `${h.assetName} (${h.allocationPct.toFixed(1)}%)`).join(', ')}

Please provide:
1. Macro-to-Portfolio Alignment (how their current allocation fits this macro regime)
2. Bond/Cash vs Equity Risk Sizing (including duration thoughts from MOVE and 10Y-2Y curve)
3. Sector & Regional/Currency Tilt (US vs HK/Asia/USD)
4. 3 gradual, disciplined rebalancing actions (explicitly discouraging panic selling or all-in market timing)

Keep under 400 words in clear plain text.`
}

function mockMacroInsights(
  portfolioName: string,
  a: PortfolioAnalytics,
  m: MacroSnapshot
): string {
  const fit = buildPortfolioMacroFit(a, m)
  const leading = m.sectors.filter(s => s.rating === 'Leading').slice(0, 3).map(s => `${s.name} (${s.ticker})`)
  const overheated = m.sectors.filter(s => s.rating === 'Overheated').slice(0, 3).map(s => `${s.name} (${s.ticker})`)

  return `Macro & Portfolio Check for "${portfolioName}" — Regime: ${m.regime.label} (${m.regime.score}/100)

1. Macro-to-Portfolio Alignment:
${fit.bullets.map(b => `• ${b}`).join('\n')}

2. US Bonds & Cash Duration:
• VIX is ${m.stress.vix.current?.toFixed(1) ?? 'n/a'} (${m.stress.vix.statusLabel}), MOVE is ${m.stress.move.current?.toFixed(1) ?? 'n/a'} (${m.stress.move.statusLabel}), and HY Credit Spread is ${m.bonds.highYieldSpread.current != null ? `${m.bonds.highYieldSpread.current.toFixed(2)}%` : 'n/a'}.
• ${m.regime.playbook.find(p => p.area.includes('Bonds'))?.guidance ?? 'Maintain a balanced mix of short-term cash and intermediate Treasuries.'}

3. Sector & Regional Tilt:
• Leading sectors: ${leading.length > 0 ? leading.join(', ') : 'Broadly balanced across sectors'}.
• Stretched/Overheated sectors: ${overheated.length > 0 ? overheated.join(', ') : 'None currently above RSI 70'}.
• ${m.regime.playbook.find(p => p.area.includes('USD'))?.guidance ?? ''}

4. Disciplined Rebalancing Actions:
1. Use Strategy Lab to rebalance incrementally (e.g., 5–10% sleeve trims/adds) rather than making all-in macro bets.
2. Keep a 3–6 month cash / time-deposit buffer so short-term VIX spikes do not force selling.
3. Review any single holding above 25–30% concentration and redirect trims toward underweight Strategy Lab buckets.

Note: Generated from live macro indicators for educational guidance only — not licensed financial advice.`
}
