import { afterEach, describe, expect, it, vi } from 'vitest'
import { daysSinceIso, formatIsoDate } from './format'

describe('daysSinceIso', () => {
  afterEach(() => {
    vi.useRealTimers()
  })

  it('returns 0 for today, 1 for yesterday, null for a future or unparseable date', () => {
    vi.useFakeTimers()
    vi.setSystemTime(new Date(2026, 11, 10, 12, 0, 0))
    expect(daysSinceIso('2026-12-10')).toBe(0)
    expect(daysSinceIso('2026-12-09')).toBe(1)
    expect(daysSinceIso('2026-12-11')).toBeNull()
    expect(daysSinceIso('not-a-date')).toBeNull()
  })

  it('returns null for impossible calendar dates instead of rolling them over', () => {
    expect(daysSinceIso('2026-02-30')).toBeNull()
    expect(daysSinceIso('2026-04-31')).toBeNull()
    expect(daysSinceIso('2026-13-01')).toBeNull()
  })

  it('counts calendar days, not 24-hour periods, across a DST spring-forward', () => {
    // 2026-03-08 is the US spring-forward day (23 hours long). At 00:30
    // on 2026-03-09, yesterday is only 23.5 hours ago, so a 24-hour-period
    // count would say 0 days. Calendar days say 1.
    const prevTz = process.env.TZ
    process.env.TZ = 'America/New_York'
    try {
      vi.useFakeTimers()
      vi.setSystemTime(new Date(2026, 2, 9, 0, 30, 0))
      expect(daysSinceIso('2026-03-08')).toBe(1)
      expect(daysSinceIso('2026-03-09')).toBe(0)
    } finally {
      if (prevTz === undefined) delete process.env.TZ
      else process.env.TZ = prevTz
    }
  })
})

describe('formatIsoDate', () => {
  it('formats an ISO date as day month year', () => {
    expect(formatIsoDate('2026-12-04')).toBe('4 Dec 2026')
  })

  it('returns unparseable input unchanged', () => {
    expect(formatIsoDate('not-a-date')).toBe('not-a-date')
  })

  it('returns impossible calendar dates unchanged instead of rolling them over', () => {
    expect(formatIsoDate('2026-02-30')).toBe('2026-02-30')
    expect(formatIsoDate('2026-04-31')).toBe('2026-04-31')
  })
})
