import { describe, expect, it } from 'vitest'
import { GREETINGS } from '../src/lib/i18n'
import {
  applyName, inSeason, isSeasonal, resolveGreeting, type CustomGreeting,
} from '../src/lib/greetings'

const greeting = (over: Partial<CustomGreeting>): CustomGreeting => ({
  id: 'g', language: 'en', part: 'morning', body: 'RISE UP', starts_on: null, ends_on: null, ...over,
})

describe('a season', () => {
  const season = greeting({ starts_on: '2026-09-27', ends_on: '2026-09-29' })

  it('includes both its first and last day, and nothing outside', () => {
    expect(inSeason(season, '2026-09-26')).toBe(false)
    expect(inSeason(season, '2026-09-27')).toBe(true)
    expect(inSeason(season, '2026-09-29')).toBe(true)
    expect(inSeason(season, '2026-09-30')).toBe(false)
  })

  it('is what has dates; a pool greeting has none', () => {
    expect(isSeasonal(season)).toBe(true)
    expect(isSeasonal(greeting({}))).toBe(false)
    expect(inSeason(greeting({}), '2026-09-27')).toBe(false)
  })
})

describe('putting the name in', () => {
  it('replaces the placeholder', () => {
    expect(applyName('RISE UP, {name}!', 'Danny', 'en')).toBe('RISE UP, Danny!')
  })

  it('appends the name to a phrase without one, in the way of the language', () => {
    expect(applyName('GOOD MORNING', 'Danny', 'en')).toBe('GOOD MORNING, Danny')
    expect(applyName('መልካም ጠዋት', 'ዳኒ', 'am')).toBe('መልካም ጠዋት፣ ዳኒ')
  })

  it('leaves a phrase alone for a member with no name, and tidies the placeholder away', () => {
    expect(applyName('GOOD MORNING', '  ', 'en')).toBe('GOOD MORNING')
    expect(applyName('RISE UP, {name}!', '', 'en')).toBe('RISE UP!')
    expect(applyName('{name}, WELCOME BACK', '', 'en')).toBe('WELCOME BACK')
    expect(applyName('እንኳን አደረሰህ {name}', '', 'am')).toBe('እንኳን አደረሰህ')
  })

  it('is not case sensitive about the placeholder', () => {
    expect(applyName('HELLO {NAME}', 'Dani', 'en')).toBe('HELLO Dani')
  })
})

describe('choosing the greeting', () => {
  const base = { part: 'morning' as const, language: 'en' as const, today: '2026-09-28', name: 'Dani' }

  it('is one of the built-in phrases when nothing is added', () => {
    const text = resolveGreeting(base)
    expect(GREETINGS.en.morning.map((g) => `${g}, Dani`)).toContain(text)
  })

  it('is the same all day, however often it is asked', () => {
    expect(resolveGreeting(base)).toBe(resolveGreeting(base))
  })

  it('draws on added pool phrases as well as the built-in ones', () => {
    const custom = Array.from({ length: 40 }, (_, i) =>
      greeting({ id: `g${i}`, body: `ADDED ${i} {name}` }))
    const seen = new Set<string>()
    for (let day = 1; day <= 28; day++) {
      seen.add(resolveGreeting({ ...base, today: `2026-09-${String(day).padStart(2, '0')}`, custom }))
    }
    expect([...seen].some((s) => s.startsWith('ADDED'))).toBe(true)
    expect([...seen].some((s) => !s.startsWith('ADDED'))).toBe(true)
  })

  it('uses only the seasonal greetings while one is in effect', () => {
    const custom = [
      greeting({ id: 'a', body: 'Happy Meskel {name}', starts_on: '2026-09-27', ends_on: '2026-09-29' }),
      greeting({ id: 'b', body: 'POOL ONE' }),
    ]
    expect(resolveGreeting({ ...base, today: '2026-09-28', custom })).toBe('HAPPY MESKEL Dani')
  })

  it('goes back to the usual greetings when the season is over', () => {
    const custom = [
      greeting({ body: 'Happy Meskel', starts_on: '2026-09-27', ends_on: '2026-09-29' }),
    ]
    expect(resolveGreeting({ ...base, today: '2026-09-30', custom })).not.toContain('MESKEL')
  })

  it('ignores a season for another language or another part of the day', () => {
    const custom = [
      greeting({ body: 'AMHARIC ONLY', language: 'am', starts_on: '2026-09-27', ends_on: '2026-09-29' }),
      greeting({ body: 'EVENING ONLY', part: 'evening', starts_on: '2026-09-27', ends_on: '2026-09-29' }),
    ]
    const text = resolveGreeting({ ...base, custom })
    expect(text).not.toContain('AMHARIC')
    expect(text).not.toContain('EVENING ONLY')
  })

  it('lets a season with no part apply to every part of the day', () => {
    const custom = [greeting({ body: 'ANY TIME', part: null, starts_on: '2026-09-27', ends_on: '2026-09-29' })]
    expect(resolveGreeting({ ...base, part: 'night', custom })).toBe('ANY TIME, Dani')
  })

  it('leaves Amharic text as it is written', () => {
    const custom = [
      greeting({ language: 'am', part: null, body: 'እንኳን አደረሰህ {name}', starts_on: '2026-09-27', ends_on: '2026-09-29' }),
    ]
    expect(resolveGreeting({ ...base, language: 'am', name: 'ዳኒ', custom })).toBe('እንኳን አደረሰህ ዳኒ')
  })
})
