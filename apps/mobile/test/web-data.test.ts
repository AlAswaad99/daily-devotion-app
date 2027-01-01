import { beforeEach, describe, expect, it, vi } from 'vitest'
import { filterDays } from '@abide/domain'
import type { WebStoreState } from '../src/db/webStore'

/**
 * The web twins, held to what the phone's SQL does. Typecheck only ever sees the native files, so a
 * rule changed there and missed here shows up nowhere else.
 */
let store: WebStoreState

vi.stubGlobal('__DEV__', false)
vi.mock('../src/db/webStore', () => ({
  getStore: async () => store,
  refreshStore: async () => store,
  applyOutboxItem: async () => ({}),
}))
vi.mock('../src/lib/supabase', () => ({ supabase: {} }))

const repository = await import('../src/data/repository.web')
const sync = await import('../src/sync/sync.web')

const passage = { book: 8, chapter: 1, verseStart: 1, verseEnd: 5 }
const day = (id: string, over: Record<string, unknown> = {}) => ({
  id, book_id: 'b1', day_number: 1, kind: 'devotion', topic_en: 'Topic', topic_am: 'ርዕስ',
  purpose_en: 'harvest', purpose_am: 'መከር', passage, scheduled_date: '2026-08-01', ...over,
})

beforeEach(() => {
  store = {
    serverTime: '2026-08-02T00:00:00Z', today: '2026-08-02', rounds: [], books: [], days: [],
    summaryQuestions: [], completions: new Map(), reflections: [], favorites: new Set(), streak: null,
  }
})

describe('the library on web', () => {
  it('keeps a locked day’s text out of the list and out of search', async () => {
    store.days = [day('open'), day('early', { scheduled_date: '2026-08-04', locked: true })]
    const days = await repository.getLibraryDays()

    expect(days.find((d) => d.id === 'early')).toMatchObject({
      purposeEn: '', purposeAm: '', passage: null, topicEn: 'Topic', locked: true,
    })
    expect(days.find((d) => d.id === 'open')).toMatchObject({ purposeEn: 'harvest', passage })

    const hits = filterDays(days, { filter: 'all', search: 'harvest', language: 'en' })
    expect(hits.map((d) => d.id)).toEqual(['open'])
  })
})

describe('the series celebration on web', () => {
  it('counts what was written and finished on the summary day, but not the day as a part', async () => {
    store.days = [day('d1'), day('s1', { kind: 'summary' }), day('other', { book_id: 'b2' })]
    store.reflections = [
      { devotion_day_id: 'd1', question_ordinal: 0, body: 'one' },
      { devotion_day_id: 's1', question_ordinal: 1, body: 'two' },
      { devotion_day_id: 's1', question_ordinal: 2, body: '  ' },
      { devotion_day_id: 'other', question_ordinal: 0, body: 'elsewhere' },
    ]
    store.completions = new Map([
      ['d1', { completed_at: '2026-08-01T08:00:00Z' }],
      ['s1', { completed_at: '2026-08-02T08:00:00Z' }],
      ['other', { completed_at: '2026-08-03T08:00:00Z' }],
    ])

    expect(await repository.seriesStats('b1')).toEqual({ parts: 1, reflections: 2, days: 2 })
  })
})

describe('sync on web', () => {
  it('has the flush that the profile provider calls when the connection returns', () => {
    expect(() => sync.flushSoon(1500)).not.toThrow()
  })
})
