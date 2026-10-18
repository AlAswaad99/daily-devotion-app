import { describe, expect, it } from 'vitest'
import { effectiveToday, eatMinuteOfDay, todayIsAhead } from '../src/lib/ministry-day'

describe('today on the phone', () => {
  it('is the server date while the phone has not passed it', () => {
    const now = new Date('2026-10-18T10:00:00Z') // 13:00 in Addis Ababa
    expect(effectiveToday('2026-10-18', now)).toBe('2026-10-18')
    expect(todayIsAhead('2026-10-18', now)).toBe(false)
  })

  it('rolls over at midnight in Addis Ababa, not in the phone zone', () => {
    // 21:30 UTC is 00:30 the next day in Addis Ababa, whatever zone the phone is set to.
    const now = new Date('2026-10-18T21:30:00Z')
    expect(effectiveToday('2026-10-18', now)).toBe('2026-10-19')
    expect(todayIsAhead('2026-10-18', now)).toBe(true)
  })

  it('moves forward after several days offline', () => {
    expect(effectiveToday('2026-10-18', new Date('2026-10-21T05:00:00Z'))).toBe('2026-10-21')
  })

  it('never goes back when the phone clock is behind the server', () => {
    const now = new Date('2026-10-10T10:00:00Z')
    expect(effectiveToday('2026-10-18', now)).toBe('2026-10-18')
    expect(todayIsAhead('2026-10-18', now)).toBe(false)
  })

  it('stays null until the first sync', () => {
    expect(effectiveToday(null)).toBeNull()
    expect(todayIsAhead(null)).toBe(false)
  })
})

describe('the minute of the day in Addis Ababa', () => {
  it('is three hours ahead of UTC, whatever zone the phone is in', () => {
    expect(eatMinuteOfDay(new Date('2026-10-18T03:00:00Z'))).toBe(6 * 60)
    expect(eatMinuteOfDay(new Date('2026-10-18T21:30:00Z'))).toBe(30)
    expect(eatMinuteOfDay(new Date('2026-10-18T20:59:00Z'))).toBe(23 * 60 + 59)
  })
})
