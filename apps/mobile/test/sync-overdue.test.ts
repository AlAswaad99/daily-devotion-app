import { describe, expect, it } from 'vitest'
import { isSyncOverdue, OVERDUE_AFTER_DAYS, unsyncedDays } from '../src/lib/sync-overdue'

const now = new Date('2026-10-20T12:00:00Z')

describe('how long changes have waited', () => {
  it('is zero when nothing is waiting', () => {
    expect(unsyncedDays(null, now)).toBe(0)
    expect(isSyncOverdue(0)).toBe(false)
  })

  it('counts whole days since the oldest unsent change', () => {
    expect(unsyncedDays('2026-10-19T13:00:00Z', now)).toBe(0)
    expect(unsyncedDays('2026-10-17T12:00:00Z', now)).toBe(3)
    expect(unsyncedDays('2026-10-16T11:00:00Z', now)).toBe(4)
  })

  it('becomes overdue at the threshold, not before', () => {
    expect(isSyncOverdue(OVERDUE_AFTER_DAYS - 1)).toBe(false)
    expect(isSyncOverdue(OVERDUE_AFTER_DAYS)).toBe(true)
  })

  it('ignores a date it cannot read, and a clock that moved backwards', () => {
    expect(unsyncedDays('not a date', now)).toBe(0)
    expect(unsyncedDays('2026-11-01T00:00:00Z', now)).toBe(0)
  })
})
