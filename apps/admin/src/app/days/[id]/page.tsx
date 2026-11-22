'use client'

import { use, useCallback, useEffect, useMemo, useState } from 'react'
import { useRouter } from 'next/navigation'
import { formatRef, parseReferences, validateRef, STUDY_BOOKS } from '@abide/content'
import { computeExpectedSeconds, type ScriptureRef } from '@abide/domain'
import { db, recordRevision, type ContentStatus } from '../../../lib/db'
import { useSession } from '../../../lib/session'
import { RequireAdmin } from '../../../components/RequireAdmin'
import { prettyDate } from '../../../lib/dates'

interface DayRecord {
  id: string
  book_id: string
  church_id: string
  day_number: number
  kind: 'devotion' | 'summary'
  topic_en: string
  topic_am: string
  purpose_en: string
  purpose_am: string
  prayer_en: string
  prayer_am: string
  passage: ScriptureRef | null
  key_verses: ScriptureRef[]
  cross_refs: ScriptureRef[]
  passage_raw: string
  key_verses_raw: string
  cross_refs_raw: string
  expected_seconds: number
  expected_seconds_overridden: boolean
  scheduled_date: string | null
  status: ContentStatus
}

export default function DayEditor({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params)
  return (
    <RequireAdmin>
      <DayEditorInner dayId={id} />
    </RequireAdmin>
  )
}

function DayEditorInner({ dayId }: { dayId: string }) {
  const { profile } = useSession()
  const router = useRouter()

  const [day, setDay] = useState<DayRecord | null>(null)
  const [draft, setDraft] = useState<Partial<DayRecord>>({})
  const [refs, setRefs] = useState({ passage: '', key: '', cross: '' })
  const [canonicalBook, setCanonicalBook] = useState(1)
  const [saving, setSaving] = useState(false)
  const [saved, setSaved] = useState(false)
  const [dirty, setDirty] = useState(false)
  const [siblings, setSiblings] = useState<Array<{ id: string; day_number: number }>>([])

  const load = useCallback(async () => {
    const { data } = await db.from('devotion_days').select('*').eq('id', dayId).maybeSingle()
    const row = data as DayRecord | null
    if (!row) return null

    // Bare references inherit the study's own book, so the editor needs to know it.
    const { data: book } = await db
      .from('books')
      .select('source_id')
      .eq('id', row.book_id)
      .maybeSingle()
    const sourceId = (book as { source_id: string } | null)?.source_id

    // The other days of this book, so a translator can step through it without going back.
    const { data: others } = await db
      .from('devotion_days')
      .select('id, day_number')
      .eq('book_id', row.book_id)
      .order('day_number')

    return {
      row,
      siblings: (others as Array<{ id: string; day_number: number }> | null) ?? [],
      refs: {
        // The ministry's own text, not our parse of it — a reference we could not
        // read is absent from the parsed arrays and would otherwise be invisible
        // to the person best placed to correct it.
        passage: row.passage_raw || (row.passage?.raw ?? ''),
        key: row.key_verses_raw || (row.key_verses ?? []).map((r) => r.raw).join(' ፤ '),
        cross: row.cross_refs_raw || (row.cross_refs ?? []).map((r) => r.raw).join(' ፤ '),
      },
      canonicalBook: (sourceId && STUDY_BOOKS[sourceId]) || 1,
    }
  }, [dayId])

  useEffect(() => {
    let cancelled = false
    void (async () => {
      const loaded = await load()
      if (cancelled || !loaded) return
      setDay(loaded.row)
      setDraft(loaded.row)
      setRefs(loaded.refs)
      setCanonicalBook(loaded.canonicalBook)
      setSiblings(loaded.siblings)
      setDirty(false)
    })()
    return () => {
      cancelled = true
    }
  }, [load])

  /**
   * References validate live, against the same parser and verse index the importer
   * uses. An editor who mistypes a chapter finds out here rather than after a
   * reader taps a dead cross-reference.
   */
  const checked = useMemo(() => {
    const check = (raw: string, chapter?: number) => {
      const parsed = parseReferences(raw, {
        defaultBook: canonicalBook,
        ...(chapter !== undefined ? { defaultChapter: chapter } : {}),
      })
      const problems = [
        ...parsed.issues.map((i) => `${i.token}: ${i.message}`),
        ...parsed.refs.flatMap((r) => validateRef(r).map((v) => v.message)),
      ]
      return { refs: parsed.refs, problems }
    }

    const passage = check(refs.passage)
    const chapter = passage.refs[0]?.chapter
    return { passage, key: check(refs.key, chapter), cross: check(refs.cross, chapter) }
  }, [refs, canonicalBook])

  const set = (field: keyof DayRecord, value: string) => {
    setDirty(true)
    setDraft((d) => ({ ...d, [field]: value }))
  }
  const setRef = (field: 'passage' | 'key' | 'cross', value: string) => {
    setDirty(true)
    setRefs((r) => ({ ...r, [field]: value }))
  }

  const save = async (): Promise<boolean> => {
    if (!day || !profile) return false
    setSaving(true)

    // Recomputed from the English text unless an admin has pinned it by hand.
    const expected = day.expected_seconds_overridden
      ? day.expected_seconds
      : computeExpectedSeconds(
          [draft.topic_en ?? '', draft.purpose_en ?? '', draft.prayer_en ?? ''].join(' '),
        )

    const { error } = await db
      .from('devotion_days')
      .update({
        topic_en: draft.topic_en ?? '',
        topic_am: draft.topic_am ?? '',
        purpose_en: draft.purpose_en ?? '',
        purpose_am: draft.purpose_am ?? '',
        prayer_en: draft.prayer_en ?? '',
        prayer_am: draft.prayer_am ?? '',
        passage: checked.passage.refs[0] ?? null,
        key_verses: checked.key.refs,
        cross_refs: checked.cross.refs,
        passage_raw: refs.passage,
        key_verses_raw: refs.key,
        cross_refs_raw: refs.cross,
        expected_seconds: expected,
      })
      .eq('id', day.id)

    setSaving(false)
    if (!error) {
      setDirty(false)
      setSaved(true)
      await recordRevision({
        churchId: day.church_id,
        entityType: 'devotion_day',
        entityId: day.id,
        status: day.status,
        authorId: profile.id,
        payload: { day_number: day.day_number, topic_en: draft.topic_en },
      })
      // An edit to a published day propagates silently, by decision — the review
      // flow is what makes meaning-changes unlikely.
      setTimeout(() => setSaved(false), 2500)
    }
    return !error
  }

  /** Step to another day of the book, saving what is on screen first so nothing is lost. */
  const goTo = async (id: string) => {
    if (dirty && !(await save())) return
    router.push(`/days/${id}`)
  }

  if (!day) return <p className="muted">Loading…</p>

  const at = siblings.findIndex((d) => d.id === day.id)
  const previous = at > 0 ? siblings[at - 1] : undefined
  const next = at >= 0 ? siblings[at + 1] : undefined

  return (
    <>
      <div className="spread">
        <div>
          <h2>
            Day {day.day_number}
            {day.kind === 'summary' && ' · closing questions'}
          </h2>
          <p className="sub">
            {day.scheduled_date ? prettyDate(day.scheduled_date) : 'Not in the schedule yet'}
          </p>
        </div>
        <div className="row">
          <button disabled={!previous || saving} onClick={() => previous && void goTo(previous.id)}>
            ← Previous day
          </button>
          <button disabled={!next || saving} onClick={() => next && void goTo(next.id)}>
            Next day →
          </button>
          <button onClick={() => router.push(`/books/${day.book_id}`)}>Back to book</button>
        </div>
      </div>

      <div className="stack">
        <Field
          label="Topic"
          en={draft.topic_en ?? ''}
          am={draft.topic_am ?? ''}
          onEn={(v) => set('topic_en', v)}
          onAm={(v) => set('topic_am', v)}
        />
        <Field
          label="Purpose"
          multiline
          en={draft.purpose_en ?? ''}
          am={draft.purpose_am ?? ''}
          onEn={(v) => set('purpose_en', v)}
          onAm={(v) => set('purpose_am', v)}
        />
        <Field
          label="Prayer"
          multiline
          en={draft.prayer_en ?? ''}
          am={draft.prayer_am ?? ''}
          onEn={(v) => set('prayer_en', v)}
          onAm={(v) => set('prayer_am', v)}
        />

        <RefField
          label="Passage"
          value={refs.passage}
          onChange={(v) => setRef('passage', v)}
          result={checked.passage}
        />
        <RefField
          label="Key verses"
          value={refs.key}
          onChange={(v) => setRef('key', v)}
          result={checked.key}
        />
        <RefField
          label="Related verses"
          value={refs.cross}
          onChange={(v) => setRef('cross', v)}
          result={checked.cross}
        />

        <div className="row">
          <button className="primary" onClick={() => void save()} disabled={saving}>
            {saving ? 'Saving…' : 'Save'}
          </button>
          {saved && <span className="muted">Saved</span>}
        </div>
      </div>
    </>
  )
}

/** English and Amharic adjacent, so a translator can see both at once. */
function Field({
  label, en, am, onEn, onAm, multiline,
}: {
  label: string
  en: string
  am: string
  onEn: (v: string) => void
  onAm: (v: string) => void
  multiline?: boolean
}) {
  const Input = multiline ? 'textarea' : 'input'
  const missing = !en.trim() || !am.trim()

  return (
    <div className="card">
      <div className="spread" style={{ marginBottom: '.5rem' }}>
        <strong>{label}</strong>
        {missing && <span className="problem" style={{ fontSize: '.8rem' }}>Incomplete</span>}
      </div>
      <div className="bilingual">
        <label>
          English
          <Input value={en} onChange={(e) => onEn(e.target.value)} />
        </label>
        <label>
          አማርኛ
          <Input lang="am" value={am} onChange={(e) => onAm(e.target.value)} />
        </label>
      </div>
    </div>
  )
}

function RefField({
  label, value, onChange, result,
}: {
  label: string
  value: string
  onChange: (v: string) => void
  result: { refs: ScriptureRef[]; problems: string[] }
}) {
  return (
    <div className="card">
      <div className="spread" style={{ marginBottom: '.5rem' }}>
        <strong>{label}</strong>
        <span className="muted" style={{ fontSize: '.78rem' }}>
          Type the verses the way you normally write them, like Romans 8:1-4
        </span>
      </div>
      <input value={value} onChange={(e) => onChange(e.target.value)} />

      {result.refs.length > 0 && (
        <p style={{ margin: '.4rem 0 0', color: 'var(--good)' }}>
          ✓ {result.refs.map((r) => formatRef(r, 'en')).join(' · ')}
        </p>
      )}
      {result.problems.map((problem, i) => (
        <p key={i} className="problem" style={{ margin: '.25rem 0 0' }}>
          ⚠ {problem}
        </p>
      ))}
    </div>
  )
}
