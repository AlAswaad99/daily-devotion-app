import { describe, expect, it } from 'vitest'
import type { StreakSummary } from '@abide/domain'
import { missedRun, streakStage } from '../src/lib/streak-stage'

const summary = (missedDates: string[], lastCountedDate: string | null): StreakSummary =>
  ({ missedDates, lastCountedDate }) as unknown as StreakSummary

describe('the run of missed days', () => {
  it('counts scheduled days missed since the last one that counted', () => {
    const s = summary(['2026-10-10', '2026-10-14', '2026-10-15'], '2026-10-12')
    expect(missedRun(s, '2026-10-16')).toBe(2)
  })

  it('is not stopped by a date with nothing scheduled', () => {
    // The 16th has no devotion, so the 17th's neighbour in the calendar is not a missed day,
    // but the run of missed scheduled days is still two.
    const s = summary(['2026-10-15', '2026-10-17'], '2026-10-14')
    expect(missedRun(s, '2026-10-18')).toBe(2)
  })

  it('counts every missed day for a member who has never read', () => {
    expect(missedRun(summary(['2026-10-01', '2026-10-02'], null), '2026-10-03')).toBe(2)
  })

  it('is zero with no summary', () => {
    expect(missedRun(null, '2026-10-03')).toBe(0)
  })
})

describe('when a streak counts as lost', () => {
  const lapsed = (best: number) =>
    ({ current: 0, run: 0, best, held: null, missedDates: ['2026-10-10'] }) as unknown as StreakSummary

  it('is only when there was a streak to lose', () => {
    expect(streakStage(lapsed(12))).toBe('out')
  })

  it('is not for a member who never reached seven days: they are at the beginning', () => {
    expect(streakStage(lapsed(0))).toBe('none')
  })
})
