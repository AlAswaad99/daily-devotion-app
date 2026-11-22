import { scripture } from './scripture.web'
import {
  buildVocabulary, idRange, matchesPlan, planSearch, splitId, verseId, wordsOf,
  type BibleHit, type FindCounts, type FindPage, type FindRequest, type Plan, type Vocabulary,
} from './bible-search'

/**
 * The web twin of `bible-find.ts`. The web build has no full-text index in its SQLite, so a
 * translation is read once into memory and the same plan is run over it in code: about 31,000 short
 * verses, a few milliseconds to go through.
 */

interface Loaded {
  fts: number
  rows: Array<{ id: number; book: number; chapter: number; verse: number; text: string; words: string[] }>
  vocabulary: Vocabulary
}

const loaded = new Map<string, Promise<Loaded | null>>()

function load(code: string): Promise<Loaded | null> {
  let found = loaded.get(code)
  if (!found) {
    found = (async () => {
      const db = await scripture()
      if (!db) return null
      const lookup = db.prepare('select fts_id from translations where code = ?')
      lookup.bind([code])
      const fts = lookup.step() ? Number((lookup.getAsObject() as { fts_id: number }).fts_id) : null
      lookup.free()
      if (fts === null) return null

      const rows: Loaded['rows'] = []
      const counts = new Map<string, number>()
      const verses = db.prepare('select book, chapter, verse, text from verses where code = ?')
      verses.bind([code])
      while (verses.step()) {
        const v = verses.getAsObject() as { book: number; chapter: number; verse: number; text: string }
        const words = wordsOf(v.text)
        for (const w of words) counts.set(w, (counts.get(w) ?? 0) + 1)
        rows.push({ id: verseId(fts, v.book, v.chapter, v.verse), ...v, words })
      }
      verses.free()
      rows.sort((a, b) => a.id - b.id)
      return { fts, rows, vocabulary: buildVocabulary(counts) }
    })()
    loaded.set(code, found)
  }
  return found
}

async function run(request: FindRequest) {
  const out: Array<{ code: string; plan: Plan; rows: Loaded['rows'] }> = []
  for (const code of request.codes) {
    const data = await load(code)
    if (!data) continue
    const plan = planSearch(request.spec, request.spec.fuzzy ? data.vocabulary : undefined)
    if (!plan) continue
    const [lo, hi] = idRange(data.fts, request.scope)
    out.push({ code, plan, rows: data.rows.filter((r) => r.id >= lo && r.id <= hi && matchesPlan(r.words, plan)) })
  }
  return out
}

export async function findVerses(request: FindRequest, after: number | null, limit: number): Promise<FindPage> {
  const hits: BibleHit[] = []
  const plans: Record<string, Plan> = {}
  let hasMore = false
  for (const { code, plan, rows } of await run(request)) {
    plans[code] = plan
    for (const row of rows) {
      if (after !== null && row.id <= after) continue
      if (hits.length >= limit) {
        hasMore = true
        break
      }
      hits.push({ id: row.id, code, book: row.book, chapter: row.chapter, verse: row.verse, text: row.text })
    }
    if (hasMore) break
  }
  return { hits, plans, hasMore }
}

export async function countVerses(request: FindRequest): Promise<FindCounts> {
  const byBook = new Map<number, number>()
  let total = 0
  for (const { rows } of await run(request)) {
    for (const row of rows) {
      const { book } = splitId(row.id)
      byBook.set(book, (byBook.get(book) ?? 0) + 1)
      total++
    }
  }
  return { total, byBook }
}
