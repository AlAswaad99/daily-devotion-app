import { describe, expect, it } from 'vitest'
import { seasonOn } from '../src/lib/seasons'

const key = (iso: string) => seasonOn(iso)?.key ?? null

describe('the holiday seasons', () => {
  it('are none on an ordinary day, or with no date', () => {
    expect(key('2026-10-14')).toBeNull()
    expect(key('2027-03-03')).toBeNull()
    expect(seasonOn(null)).toBeNull()
    expect(seasonOn(undefined)).toBeNull()
  })

  it('include Enkutatash, Meskerem 1, and the days either side', () => {
    expect(key('2026-09-10')).toBe('enkutatash')
    expect(key('2026-09-11')).toBe('enkutatash')
    expect(key('2026-09-12')).toBe('enkutatash')
    expect(key('2026-09-13')).toBeNull()
  })

  it('include Meskel, Meskerem 17', () => {
    expect(key('2026-09-26')).toBe('meskel')
    expect(key('2026-09-27')).toBe('meskel')
    expect(key('2026-09-28')).toBe('meskel')
    expect(key('2026-09-29')).toBeNull()
  })

  it('include Genna, Tahsas 29, in early January', () => {
    expect(key('2027-01-07')).toBe('gena')
    expect(key('2027-01-06')).toBe('gena')
    expect(key('2027-01-09')).toBeNull()
  })

  it('include Timkat, Tir 11', () => {
    expect(key('2027-01-19')).toBe('timket')
    expect(key('2027-01-20')).toBe('timket')
    expect(key('2027-01-22')).toBeNull()
  })

  it('follow Fasika, which moves, and not the same date every year', () => {
    expect(key('2027-05-02')).toBe('fasika')
    expect(key('2027-05-03')).toBe('fasika')
    expect(key('2027-05-05')).toBeNull()
    // A different year, a different day.
    expect(key('2027-05-02')).toBe('fasika')
    expect(key('2028-05-02')).toBeNull()
  })

  it('give Elfie a daisy for the new year and Meskel, a shamma for Genna and Timkat, a halo for Fasika', () => {
    expect(seasonOn('2026-09-11')?.accessory).toBe('daisy')
    expect(seasonOn('2026-09-27')?.accessory).toBe('daisy')
    expect(seasonOn('2027-01-07')?.accessory).toBe('shamma')
    expect(seasonOn('2027-01-19')?.accessory).toBe('shamma')
    expect(seasonOn('2027-05-02')?.accessory).toBe('halo')
  })
})
