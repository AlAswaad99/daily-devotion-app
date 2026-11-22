import { foldForSearch } from '@abide/domain'

/**
 * How a search is understood, away from where it runs.
 *
 * A query becomes a *plan*: the words to look for, each with whether it may be the start of a longer
 * word and which near-spellings it also stands for. The phone runs the plan against a full-text
 * index (`toMatch` writes it as an FTS5 expression); the web build, whose SQLite has no full-text
 * index, runs the very same plan over the verses in plain code (`matchesPlan`). One plan, two
 * runners, and a test that holds them to the same answers on the real Bible.
 *
 * Everything is folded first, with the function that folded the index, so ሠ finds ሰ and capitals
 * do not matter.
 */

export type SearchMode = 'all' | 'any' | 'phrase'

export interface SearchSpec {
  query: string
  /** All the words, any of them, or the words together in order. */
  mode: SearchMode
  /** Whole words only: "love" is not "beloved". Off, a word also matches anything that begins with it. */
  whole: boolean
  /** Forgive a misspelling: "shepard" finds "shepherd". Has no effect on a phrase. */
  fuzzy: boolean
}

export interface Term {
  word: string
  /** May also be the start of a longer word. */
  prefix: boolean
  /** Other words this one stands for: near-spellings found in the Bible's own vocabulary. */
  alts: string[]
}

export interface Plan {
  mode: SearchMode
  terms: Term[]
}

const WORD = /[\p{L}\p{N}]+/gu

/** The words of some text, folded, in order. */
export const wordsOf = (text: string): string[] => foldForSearch(text).match(WORD) ?? []

/** The fewest letters a word needs before it is worth searching for on its own. */
const MIN_PREFIX = 2

/* ------------------------------------------------------------------- spelling */

/** Edit distance with swapped neighbours counting as one, and giving up past `limit`. */
export function distance(a: string, b: string, limit: number): number {
  const x = [...a]
  const y = [...b]
  if (Math.abs(x.length - y.length) > limit) return limit + 1
  let previous: number[] = []
  let current: number[] = Array.from({ length: y.length + 1 }, (_, j) => j)
  for (let i = 1; i <= x.length; i++) {
    const older = previous
    previous = current
    current = [i]
    let best = i
    for (let j = 1; j <= y.length; j++) {
      const cost = x[i - 1] === y[j - 1] ? 0 : 1
      let d = Math.min(previous[j]! + 1, current[j - 1]! + 1, previous[j - 1]! + cost)
      if (i > 1 && j > 1 && x[i - 1] === y[j - 2] && x[i - 2] === y[j - 1]) {
        d = Math.min(d, older[j - 2]! + 1)
      }
      current[j] = d
      if (d < best) best = d
    }
    if (best > limit) return limit + 1
  }
  return current[y.length]!
}

/** How many slips to forgive in a word: none in a short one, one in a middling one, two in a long one. */
export const tolerance = (word: string): number => {
  const length = [...word].length
  return length <= 3 ? 0 : length <= 6 ? 1 : 2
}

export interface Vocabulary {
  /** Words within the allowed slips of `word`, the closest and most common first, never `word` itself. */
  near(word: string): string[]
}

/** The words a translation uses, with how often, indexed by length so a lookup is not a scan of all of them. */
export function buildVocabulary(entries: Iterable<readonly [string, number]>): Vocabulary {
  const byLength = new Map<number, Array<readonly [string, number]>>()
  for (const entry of entries) {
    const length = [...entry[0]].length
    const bucket = byLength.get(length)
    if (bucket) bucket.push(entry)
    else byLength.set(length, [entry])
  }

  return {
    near(word) {
      const limit = tolerance(word)
      if (limit === 0) return []
      const length = [...word].length
      const first = [...word][0]
      const found: Array<{ word: string; d: number; n: number }> = []
      // A slip rarely changes the first letter or the length by more than one; asking for both keeps
      // "shepard" from finding "heard", which is two edits away but not what anyone meant.
      for (let l = length - 1; l <= length + 1; l++) {
        for (const [candidate, n] of byLength.get(l) ?? []) {
          if (candidate === word || [...candidate][0] !== first) continue
          const d = distance(word, candidate, limit)
          if (d <= limit) found.push({ word: candidate, d, n })
        }
      }
      found.sort((p, q) => p.d - q.d || q.n - p.n)
      return found.slice(0, 12).map((f) => f.word)
    },
  }
}

/* ----------------------------------------------------------------------- plan */

/** The plan for a search, or null when there is nothing worth searching for. */
export function planSearch(spec: SearchSpec, vocabulary?: Vocabulary): Plan | null {
  const words = wordsOf(spec.query)
  if (words.length === 0) return null
  // A single letter on its own would match half the Bible.
  if (words.every((w) => [...w].length < MIN_PREFIX) && spec.mode !== 'phrase') return null

  const useFuzzy = spec.fuzzy && spec.mode !== 'phrase' && vocabulary !== undefined
  const terms = words.map<Term>((word) => ({
    word,
    prefix: !spec.whole && spec.mode !== 'phrase' && [...word].length >= MIN_PREFIX,
    alts: useFuzzy ? vocabulary.near(word) : [],
  }))
  return { mode: spec.mode, terms }
}

const quote = (word: string) => `"${word}"`

/** The plan as an FTS5 expression. */
export function toMatch(plan: Plan): string {
  if (plan.mode === 'phrase') return quote(plan.terms.map((t) => t.word).join(' '))
  const parts = plan.terms.map((t) => {
    const forms = [quote(t.word) + (t.prefix ? '*' : ''), ...t.alts.map(quote)]
    return forms.length > 1 ? `(${forms.join(' OR ')})` : forms[0]!
  })
  return parts.join(plan.mode === 'any' ? ' OR ' : ' ')
}

/* ---------------------------------------------------------------- the runners */

const wordMatches = (word: string, term: Term): boolean =>
  word === term.word || (term.prefix && word.startsWith(term.word)) || term.alts.includes(word)

/** Whether a verse's words satisfy the plan: the same answer the full-text index gives. */
export function matchesPlan(words: readonly string[], plan: Plan): boolean {
  if (plan.mode === 'phrase') {
    const need = plan.terms.map((t) => t.word)
    for (let i = 0; i + need.length <= words.length; i++) {
      if (need.every((w, k) => words[i + k] === w)) return true
    }
    return false
  }
  const found = plan.terms.map((term) => words.some((w) => wordMatches(w, term)))
  return plan.mode === 'any' ? found.some(Boolean) : found.every(Boolean)
}

export interface Segment {
  text: string
  hit: boolean
}

/** A verse split into the stretches that matched and the stretches between, for highlighting. */
export function highlight(text: string, plan: Plan): Segment[] {
  const segments: Segment[] = []
  let last = 0
  const push = (piece: string, hit: boolean) => {
    if (!piece) return
    const tail = segments.at(-1)
    if (tail && tail.hit === hit) tail.text += piece
    else segments.push({ text: piece, hit })
  }
  for (const m of text.matchAll(WORD)) {
    const start = m.index ?? 0
    const folded = foldForSearch(m[0])
    const hit = plan.terms.some((term) => wordMatches(folded, term))
    push(text.slice(last, start), false)
    push(m[0], hit)
    last = start + m[0].length
  }
  push(text.slice(last), false)
  return segments
}

/* ------------------------------------------------------------- scope and rows */

/** Where in the Bible to look. */
export type Scope = { kind: 'all' } | { kind: 'old' } | { kind: 'new' } | { kind: 'book'; book: number }

export const OLD_TESTAMENT_LAST = 39

/** The first and last book a scope covers. */
export function scopeBooks(scope: Scope): [number, number] {
  switch (scope.kind) {
    case 'old':
      return [1, OLD_TESTAMENT_LAST]
    case 'new':
      return [OLD_TESTAMENT_LAST + 1, 66]
    case 'book':
      return [scope.book, scope.book]
    default:
      return [1, 66]
  }
}

/**
 * A verse's id in the search index, and back. The translation is the top digits, so results come
 * out in Bible order, one translation after another, and "this book only" is a range of ids.
 */
export const verseId = (translation: number, book: number, chapter: number, verse: number): number =>
  ((translation * 100 + book) * 1000 + chapter) * 1000 + verse

export function idRange(translation: number, scope: Scope): [number, number] {
  const [first, last] = scopeBooks(scope)
  return [verseId(translation, first, 0, 0), verseId(translation, last, 999, 999)]
}

export function splitId(id: number): { translation: number; book: number; chapter: number; verse: number } {
  return {
    translation: Math.floor(id / 100_000_000),
    book: Math.floor(id / 1_000_000) % 100,
    chapter: Math.floor(id / 1000) % 1000,
    verse: id % 1000,
  }
}

/* ------------------------------------------------------------------ requests */

/** One verse found, and which translation it is from. */
export interface BibleHit {
  id: number
  code: string
  book: number
  chapter: number
  verse: number
  text: string
}

export interface FindRequest {
  spec: SearchSpec
  scope: Scope
  /** The translations to look in, in the order their results should come. */
  codes: string[]
}

export interface FindPage {
  hits: BibleHit[]
  /** The plan each translation was searched with, for highlighting its results. */
  plans: Record<string, Plan>
  hasMore: boolean
}

export interface FindCounts {
  total: number
  /** How many verses match in each book, for narrowing to one. */
  byBook: Map<number, number>
}
