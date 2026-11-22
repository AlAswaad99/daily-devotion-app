import { existsSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import {
  buildVocabulary, distance, highlight, idRange, matchesPlan, planSearch, splitId, toMatch, tolerance,
  verseId, wordsOf, type SearchSpec,
} from '../src/lib/bible-search'

const spec = (over: Partial<SearchSpec> = {}): SearchSpec => ({
  query: 'love', mode: 'all', whole: false, fuzzy: false, ...over,
})

describe('the plan', () => {
  it('folds and splits the query', () => {
    expect(wordsOf("God's Love, and  PEACE")).toEqual(['god', 's', 'love', 'and', 'peace'])
    expect(planSearch(spec({ query: '  ' }))).toBeNull()
    expect(planSearch(spec({ query: 'a' }))).toBeNull()
  })

  it('writes the modes as full-text expressions', () => {
    expect(toMatch(planSearch(spec({ query: 'faith love' }))!)).toBe('"faith"* "love"*')
    expect(toMatch(planSearch(spec({ query: 'faith love', mode: 'any' }))!)).toBe('"faith"* OR "love"*')
    expect(toMatch(planSearch(spec({ query: 'faith love', mode: 'phrase' }))!)).toBe('"faith love"')
    expect(toMatch(planSearch(spec({ query: 'love', whole: true }))!)).toBe('"love"')
  })

  it('matches whole words or beginnings, in any mode', () => {
    const verse = wordsOf('Greater love has no one than this; he was beloved')
    expect(matchesPlan(verse, planSearch(spec({ query: 'love' }))!)).toBe(true)
    expect(matchesPlan(verse, planSearch(spec({ query: 'bel' }))!)).toBe(true)
    expect(matchesPlan(verse, planSearch(spec({ query: 'bel', whole: true }))!)).toBe(false)
    expect(matchesPlan(verse, planSearch(spec({ query: 'love grace' }))!)).toBe(false)
    expect(matchesPlan(verse, planSearch(spec({ query: 'love grace', mode: 'any' }))!)).toBe(true)
    expect(matchesPlan(verse, planSearch(spec({ query: 'love has no', mode: 'phrase' }))!)).toBe(true)
    expect(matchesPlan(verse, planSearch(spec({ query: 'has love', mode: 'phrase' }))!)).toBe(false)
  })

  it('finds the Ethiopic variants of a letter', () => {
    expect(wordsOf('ሠላም')).toEqual(wordsOf('ሰላም'))
  })
})

describe('spelling', () => {
  it('measures slips, a swapped pair counting as one', () => {
    expect(distance('shepherd', 'shepherd', 2)).toBe(0)
    expect(distance('shepard', 'shepherd', 2)).toBe(2)
    expect(distance('form', 'from', 2)).toBe(1)
    expect(distance('abcdef', 'uvwxyz', 2)).toBe(3)
  })

  it('forgives more slips in longer words', () => {
    expect([tolerance('god'), tolerance('faith'), tolerance('righteousness')]).toEqual([0, 1, 2])
  })

  const vocabulary = buildVocabulary([
    ['heard', 500], ['shepherd', 40], ['shepherds', 25], ['sheep', 100], ['shepherded', 1], ['shame', 30], ['love', 300],
  ])

  it('offers the words that were probably meant, closest and commonest first', () => {
    expect(vocabulary.near('shepard')).toEqual(['shepherd'])
    expect(vocabulary.near('shepherdd')).toEqual(['shepherd', 'shepherds', 'shepherded'])
    expect(vocabulary.near('lov')).toEqual([])
  })

  it('puts them in the plan, only when asked, and never for a phrase', () => {
    const fuzzy = planSearch(spec({ query: 'shepard', fuzzy: true }), vocabulary)!
    expect(toMatch(fuzzy)).toBe('("shepard"* OR "shepherd")')
    expect(planSearch(spec({ query: 'shepard' }), vocabulary)!.terms[0]!.alts).toEqual([])
    expect(planSearch(spec({ query: 'shepard', fuzzy: true, mode: 'phrase' }), vocabulary)!.terms[0]!.alts).toEqual([])
  })
})

describe('highlighting', () => {
  it('marks the words that matched and leaves the rest', () => {
    const plan = planSearch(spec({ query: 'love' }))!
    expect(highlight('Love is patient; the beloved loves.', plan)).toEqual([
      { text: 'Love', hit: true },
      { text: ' is patient; the ', hit: false },
      { text: 'beloved', hit: false },
      { text: ' ', hit: false },
      { text: 'loves', hit: true },
      { text: '.', hit: false },
    ].reduce<Array<{ text: string; hit: boolean }>>((all, s) => {
      const tail = all.at(-1)
      if (tail && tail.hit === s.hit) tail.text += s.text
      else all.push({ ...s })
      return all
    }, []))
  })
})

describe('ids', () => {
  it('puts a verse at a place that sorts in Bible order and can be taken apart again', () => {
    const id = verseId(1, 19, 119, 176)
    expect(splitId(id)).toEqual({ translation: 1, book: 19, chapter: 119, verse: 176 })
    expect(verseId(0, 1, 1, 1)).toBeLessThan(verseId(0, 1, 1, 2))
    expect(verseId(0, 66, 22, 21)).toBeLessThan(verseId(1, 1, 1, 1))
  })

  it('turns a scope into a range of ids', () => {
    const [lo, hi] = idRange(0, { kind: 'new' })
    expect(splitId(lo).book).toBe(40)
    expect(splitId(hi).book).toBe(66)
    expect(idRange(1, { kind: 'book', book: 43 })).toEqual([verseId(1, 43, 0, 0), verseId(1, 43, 999, 999)])
  })
})

/**
 * The phone searches an index; the web build searches in code. They must agree, so the same plans
 * are run both ways over the real Bible and the answers compared.
 */
const DB = new URL('../assets/bible/bible.db', import.meta.url)
const hasText = existsSync(DB)

describe.skipIf(!hasText)('the index and the plain matcher agree', async () => {
  const { DatabaseSync } = process.getBuiltinModule('node:sqlite')
  const db = new DatabaseSync(DB.pathname.replace(/^\/([A-Za-z]:)/, '$1'), { readOnly: true })
  const translations = db.prepare('select code, fts_id from translations').all() as Array<{ code: string; fts_id: number }>
  const verses = (code: string) =>
    db.prepare('select book, chapter, verse, text from verses where code = ?').all(code) as Array<{
      book: number; chapter: number; verse: number; text: string
    }>
  const vocabulary = (code: string) =>
    buildVocabulary((db.prepare('select word, n from vocab where code = ?').all(code) as Array<{ word: string; n: number }>)
      .map((r) => [r.word, r.n] as const))

  const queries: Array<[string, string, Partial<SearchSpec>]> = [
    ['niv', 'love', {}],
    ['niv', 'love', { whole: true }],
    ['niv', 'faith hope love', {}],
    ['niv', 'faith hope love', { mode: 'any' }],
    ['niv', 'in the beginning', { mode: 'phrase' }],
    ['niv', 'shepard', { fuzzy: true }],
    ['niv', 'righteusness', { fuzzy: true, whole: true }],
    ['niv', "god's", {}],
    ['nasv', 'ጌታ', {}],
    ['nasv', 'ሠላም', { whole: true }],
    ['nasv', 'እግዚአብሔር ጌታ', { mode: 'any' }],
  ]

  it.each(queries)('%s: %s %j', (code, query, over) => {
    const translation = translations.find((t) => t.code === code)!
    const plan = planSearch(spec({ query, ...over }), vocabulary(code))!
    const [lo, hi] = idRange(translation.fts_id, { kind: 'all' })
    const indexed = (db
      .prepare('select rowid from verses_fts where verses_fts match ? and rowid between ? and ? order by rowid')
      .all(toMatch(plan), lo, hi) as Array<{ rowid: number }>).map((r) => r.rowid)
    const plain = verses(code)
      .filter((v) => matchesPlan(wordsOf(v.text), plan))
      .map((v) => verseId(translation.fts_id, v.book, v.chapter, v.verse))
      .sort((a, b) => a - b)
    expect(indexed.length).toBeGreaterThan(0)
    expect(indexed).toEqual(plain)
  })
})
