// src/lib/chart-ticks.ts
// Pure helpers for evenly-spaced adaptive time-series X-axis ticks and integer drift ticks

const MONTHS_SHORT = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
const DAY_MS = 24 * 60 * 60 * 1000

/**
 * Converts a YYYY-MM-DD date string to UTC noon timestamp so local timezone offsets never shift dates.
 */
export function dateStrToUtcNoon(dateStr: string): number {
  const parts = dateStr.split('-')
  if (parts.length !== 3) return new Date(dateStr).getTime()
  const y = Number(parts[0])
  const m = Number(parts[1])
  const d = Number(parts[2])
  return Date.UTC(y, m - 1, d, 12, 0, 0)
}

function formatUtcShortDate(ts: number): string {
  const d = new Date(ts)
  return `${MONTHS_SHORT[d.getUTCMonth()]} ${d.getUTCDate()}`
}

function formatUtcMonth(ts: number, includeYear: boolean): string {
  const d = new Date(ts)
  const mon = MONTHS_SHORT[d.getUTCMonth()]
  if (!includeYear) return mon
  const yr = String(d.getUTCFullYear()).slice(-2)
  return `${mon} '${yr}`
}

/**
 * Builds evenly-spaced, range-appropriate X-axis timestamps and formatter:
 * - 1M: ~5-day calendar steps (MMM d)
 * - 3M: ~14-day calendar steps (MMM d)
 * - 6M / 1Y: 1st of each month (MMM, with 'YY on Jan/first tick)
 * - ALL: every 3, 6, or 12 months depending on total span (MMM 'YY)
 */
export function buildAdaptiveDateTicks(
  dates: string[],
  range: '1M' | '3M' | '6M' | '1Y' | 'ALL' = '1M'
): { ticks: number[]; formatTick: (ts: number) => string } {
  if (dates.length === 0) {
    return { ticks: [], formatTick: formatUtcShortDate }
  }

  const timestamps = dates.map(dateStrToUtcNoon).sort((a, b) => a - b)
  const minTs = timestamps[0]
  const maxTs = timestamps[timestamps.length - 1]

  if (minTs === maxTs) {
    return { ticks: [minTs], formatTick: formatUtcShortDate }
  }

  if (range === '1M' || range === '3M') {
    const stepDays = range === '1M' ? 5 : 14
    const ticks: number[] = []
    for (let ts = minTs; ts <= maxTs; ts += stepDays * DAY_MS) {
      ticks.push(ts)
    }
    if (ticks[ticks.length - 1] < maxTs - 2 * DAY_MS) {
      ticks.push(maxTs)
    }
    return { ticks, formatTick: formatUtcShortDate }
  }

  // Month-aligned ticks for 6M, 1Y, ALL
  const start = new Date(minTs)
  const end = new Date(maxTs)
  const totalMonths =
    (end.getUTCFullYear() - start.getUTCFullYear()) * 12 +
    (end.getUTCMonth() - start.getUTCMonth())

  const stepMonths =
    range === '6M' || range === '1Y'
      ? 1
      : totalMonths <= 30
      ? 3
      : totalMonths <= 60
      ? 6
      : 12

  const ticks: number[] = []
  let y = start.getUTCFullYear()
  let m = start.getUTCMonth()
  // Advance to the first month boundary >= minTs
  let cursor = Date.UTC(y, m, 1, 12, 0, 0)
  if (cursor < minTs) {
    m += 1
    if (m > 11) {
      m = 0
      y += 1
    }
    cursor = Date.UTC(y, m, 1, 12, 0, 0)
  }

  while (cursor <= maxTs) {
    ticks.push(cursor)
    m += stepMonths
    while (m > 11) {
      m -= 12
      y += 1
    }
    cursor = Date.UTC(y, m, 1, 12, 0, 0)
  }

  if (ticks.length === 0) {
    ticks.push(minTs, maxTs)
  }

  const spansMultipleYears = start.getUTCFullYear() !== end.getUTCFullYear()
  return {
    ticks,
    formatTick: ts => {
      if (range === 'ALL') return formatUtcMonth(ts, true)
      const d = new Date(ts)
      const isJanOrFirst = d.getUTCMonth() === 0 || ts === ticks[0]
      return formatUtcMonth(ts, spansMultipleYears && isJanOrFirst)
    },
  }
}

/**
 * Computes clean symmetric integer domain & ticks (step 5, 10, or 20) for drift % bar charts.
 */
export function buildSymmetricPercentTicks(maxAbsPct: number): {
  domain: [number, number]
  ticks: number[]
} {
  const safeMax = Number.isFinite(maxAbsPct) && maxAbsPct > 0 ? maxAbsPct : 5
  const step = safeMax <= 25 ? 5 : safeMax <= 60 ? 10 : 20
  const bound = Math.max(step, Math.ceil(safeMax / step) * step)
  const ticks: number[] = []
  for (let v = -bound; v <= bound; v += step) {
    ticks.push(v)
  }
  return { domain: [-bound, bound], ticks }
}
