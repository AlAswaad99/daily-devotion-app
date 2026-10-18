import { describe, expect, it } from 'vitest'
import { isStripLength, lastDays, weekdayOf } from '../src/lib/streak-days'

describe('the streak strip', () => {
  it('is the days up to and including today, oldest first', () => {
    expect(lastDays('2026-10-14', 3)).toEqual(['2026-10-12', '2026-10-13', '2026-10-14'])
    expect(lastDays('2026-10-14', 7)).toHaveLength(7)
    expect(lastDays('2026-10-14', 7)[6]).toBe('2026-10-14')
    expect(lastDays('2026-10-14', 7)[0]).toBe('2026-10-08')
  })

  it('crosses month and year ends', () => {
    expect(lastDays('2026-03-02', 3)).toEqual(['2026-02-28', '2026-03-01', '2026-03-02'])
    expect(lastDays('2027-01-02', 4)).toEqual(['2026-12-30', '2026-12-31', '2027-01-01', '2027-01-02'])
    // 2028 is a leap year.
    expect(lastDays('2028-03-01', 2)).toEqual(['2028-02-29', '2028-03-01'])
  })

  it('names the weekday, Sunday first', () => {
    expect(weekdayOf('2026-10-11')).toBe(0)
    expect(weekdayOf('2026-10-14')).toBe(3)
  })

  it('only offers 3, 7 or 30', () => {
    expect(isStripLength(3)).toBe(true)
    expect(isStripLength(7)).toBe(true)
    expect(isStripLength(30)).toBe(true)
    expect(isStripLength(5)).toBe(false)
    expect(isStripLength('7')).toBe(false)
    expect(isStripLength(14)).toBe(false)
  })
})
