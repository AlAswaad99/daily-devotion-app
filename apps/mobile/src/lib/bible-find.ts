import { log } from './log'
import { scripture } from './scripture'
import {
  buildVocabulary, idRange, planSearch, splitId, toMatch, tolerance, wordsOf,
  type BibleHit, type FindCounts, type FindPage, type FindRequest, type Plan, type Vocabulary,
} from './bible-search'

/**
 * Searching the bundled Bible, on the phone: a full-text index over every verse (see
 * `scripts/build-bible.mjs`), asked for one page at a time. The plan, the ids and the rules are in
 * `bible-search.ts`; this is only the SQL.
 */

interface Translation {
  code: string
  fts_id: number
}

let translations: Promise<Translation[]> | null = null

async function known(): Promise<Translation[]> {
  translations ??= (async () => {
    const db = await scripture()
    return db ? db.getAllAsync<Translation>('select code, fts_id from translations') : []
  })()
  return translations
}

/**
 * The words of a translation that a misspelling of the query's words could be: those with the same
 * first letter and a length within one of it. Asked of the database for just these words, not by
 * reading the whole vocabulary (78,000 words in Amharic) into memory on every search.
 */
async function vocabularyFor(code: string, words: string[]): Promise<Vocabulary> {
  const db = await scripture()
  const entries = new Map<string, number>()
  if (db) {
    for (const word of new Set(words)) {
      const length = [...word].length
      if (tolerance(word) === 0) continue
      const rows = await db.getAllAsync<{ word: string; n: number }>(
        'select word, n from vocab where code = ? and substr(word, 1, 1) = ? and length(word) between ? and ?',
        [code, [...word][0]!, length - 1, length + 1],
      )
      for (const row of rows) entries.set(row.word, row.n)
    }
  }
  return buildVocabulary(entries)
}

/**
 * A page of results, in Bible order, picking up after the verse with id `after`.
 *
 * Two steps, deliberately. The index is asked for the ids, and then the verses are read by their
 * keys. Joining them in one statement looked the same and was a thousand times slower: the id is
 * arithmetic on the index's row number, so SQLite could not use the verses' key and read every
 * verse for every hit.
 */
export async function findVerses(request: FindRequest, after: number | null, limit: number): Promise<FindPage> {
  const db = await scripture()
  const all = await known()
  const hits: BibleHit[] = []
  const plans: Record<string, Plan> = {}
  if (!db) return { hits, plans, hasMore: false }

  let hasMore = false
  for (const code of request.codes) {
    const translation = all.find((t) => t.code === code)
    if (!translation) continue
    const plan = planSearch(
      request.spec,
      request.spec.fuzzy ? await vocabularyFor(code, wordsOf(request.spec.query)) : undefined,
    )
    if (!plan) continue
    plans[code] = plan

    const [lo, hi] = idRange(translation.fts_id, request.scope)
    const start = after === null ? lo : Math.max(lo, after + 1)
    if (start > hi) continue

    // One more than asked for, to know whether there is another page without counting.
    const ids = await db.getAllAsync<{ id: number }>(
      'select rowid as id from verses_fts where verses_fts match ? and rowid between ? and ? order by rowid limit ?',
      [toMatch(plan), start, hi, limit - hits.length + 1],
    )
    const wanted = ids.slice(0, limit - hits.length)
    if (ids.length > wanted.length) hasMore = true
    if (wanted.length === 0) continue

    const places = wanted.map((row) => ({ id: row.id, ...splitId(row.id) }))
    const rows = await db.getAllAsync<{ book: number; chapter: number; verse: number; text: string }>(
      `select book, chapter, verse, text from verses
        where code = ? and (book, chapter, verse) in (values ${places.map(() => '(?, ?, ?)').join(', ')})`,
      [code, ...places.flatMap((p) => [p.book, p.chapter, p.verse])],
    )
    const text = new Map(rows.map((r) => [`${r.book}.${r.chapter}.${r.verse}`, r.text]))
    for (const place of places) {
      hits.push({
        id: place.id, code, book: place.book, chapter: place.chapter, verse: place.verse,
        text: text.get(`${place.book}.${place.chapter}.${place.verse}`) ?? '',
      })
    }
    if (hasMore) break
  }
  log.info('search', 'page', { got: hits.length, hasMore })
  return { hits, plans, hasMore }
}

/** How many verses match, in total and book by book. */
export async function countVerses(request: FindRequest): Promise<FindCounts> {
  const db = await scripture()
  const all = await known()
  const byBook = new Map<number, number>()
  let total = 0
  if (!db) return { total, byBook }

  for (const code of request.codes) {
    const translation = all.find((t) => t.code === code)
    if (!translation) continue
    const plan = planSearch(request.spec, request.spec.fuzzy ? await vocabularyFor(code, wordsOf(request.spec.query)) : undefined)
    if (!plan) continue
    const [lo, hi] = idRange(translation.fts_id, request.scope)
    const rows = await db.getAllAsync<{ book: number; n: number }>(
      `select (f.rowid / 1000000) % 100 as book, count(*) as n
         from verses_fts f where verses_fts match ? and f.rowid between ? and ?
        group by book`,
      [toMatch(plan), lo, hi],
    )
    for (const row of rows) {
      byBook.set(row.book, (byBook.get(row.book) ?? 0) + row.n)
      total += row.n
    }
  }
  return { total, byBook }
}
