import { describe, expect, it } from 'vitest'
import { buildAdaptiveDateTicks, buildSymmetricPercentTicks } from './chart-ticks'

describe('buildAdaptiveDateTicks', () => {
  it('uses 5-day calendar intervals formatted as MMM d for 1M', () => {
    const { ticks, formatTick } = buildAdaptiveDateTicks(
      ['2026-11-01', '2026-11-15', '2026-12-01'],
      '1M'
    )
    expect(ticks.length).toBeGreaterThanOrEqual(5)
    expect(formatTick(ticks[0])).toBe('Nov 1')
    expect(formatTick(ticks[1])).toBe('Nov 6')
  })

  it('uses monthly ticks for 1Y and multi-month ticks with years for ALL', () => {
    const y1 = buildAdaptiveDateTicks(['2026-01-05', '2026-12-01'], '1Y')
    expect(y1.ticks).toHaveLength(11) // Feb..Dec 2026
    expect(y1.formatTick(y1.ticks[0])).toBe('Feb')

    const all = buildAdaptiveDateTicks(['2022-03-01', '2026-12-01'], 'ALL')
    expect(all.formatTick(all.ticks[0])).toMatch(/'22$/)
  })
})

describe('buildSymmetricPercentTicks', () => {
  it('rounds domain up to clean integer steps without decimals', () => {
    const res = buildSymmetricPercentTicks(27.58516481559097)
    expect(res.domain).toEqual([-30, 30])
    expect(res.ticks).toEqual([-30, -20, -10, 0, 10, 20, 30])

    const small = buildSymmetricPercentTicks(12.3)
    expect(small.domain).toEqual([-15, 15])
    expect(small.ticks).toEqual([-15, -10, -5, 0, 5, 10, 15])
  })
})
