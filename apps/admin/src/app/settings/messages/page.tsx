'use client'

import Link from 'next/link'
import { useCallback, useEffect, useState } from 'react'
import { db } from '../../../lib/db'
import { RequireOwner } from '../../../components/RequireOwner'

interface Template {
  id: string
  kind: string
  enabled: boolean
  title_en: string
  title_am: string
  body_en: string
  body_am: string
  variants: Array<Record<string, string>>
}

interface OptOut {
  kind: string
  enabled_globally: boolean
  opted_out: number
  members: number
}

/**
 * The messages the app sends by itself, in the order a member meets them, and what each one means in
 * plain words. `phone` ones are scheduled by the app on the member's own phone, so they arrive without
 * a signal; the wording and the on/off switch here still apply, because the app fetches both. The
 * `broadcast` kind is not listed: that is what Announcements sends.
 */
const MESSAGES: Array<{ kind: string; name: string; when: string }> = [
  { kind: 'daily_reminder', name: 'Daily reminder', when: 'At the time each member chose, if they haven’t read today.' },
  { kind: 'streak_at_risk', name: 'Streak about to break', when: 'In the evening, for someone with a streak of 3 or more who hasn’t read today.' },
  { kind: 'streak_lost', name: 'Streak ended', when: 'The morning after a streak breaks.' },
  { kind: 'repair_available', name: 'A missed day can be rescued', when: 'In the evening, when a missed day can still be made up.' },
  { kind: 'comeback_d3', name: 'We miss you — 3 days', when: 'After three days without reading.' },
  { kind: 'comeback_d7', name: 'We miss you — 7 days', when: 'After seven days without reading.' },
  { kind: 'comeback_d14', name: 'We miss you — 14 days', when: 'After fourteen days without reading.' },
  { kind: 'milestone', name: 'Streak milestone', when: 'When a streak reaches 7, 14, 30, 50 or 100 days.' },
  { kind: 'book_complete', name: 'Finished a book', when: 'When someone completes the last day of a book.' },
  { kind: 'round_start', name: 'A new round begins', when: 'When a new round starts.' },
]

async function fetchMessages() {
  const [{ data: t }, { data: o }] = await Promise.all([
    db.from('notification_templates').select('*'),
    db.rpc('notification_optouts'),
  ])
  return {
    templates: (t as Template[] | null) ?? [],
    optOuts: (o as OptOut[] | null) ?? [],
  }
}

export default function AutomaticMessages() {
  return (
    <RequireOwner>
      <AutomaticMessagesInner />
    </RequireOwner>
  )
}

function AutomaticMessagesInner() {
  const [templates, setTemplates] = useState<Template[]>([])
  const [optOuts, setOptOuts] = useState<OptOut[]>([])
  const [editing, setEditing] = useState<string | null>(null)

  const refresh = useCallback(async () => {
    const data = await fetchMessages()
    setTemplates(data.templates)
    setOptOuts(data.optOuts)
  }, [])

  useEffect(() => {
    let cancelled = false
    void (async () => {
      const data = await fetchMessages()
      if (!cancelled) {
        setTemplates(data.templates)
        setOptOuts(data.optOuts)
      }
    })()
    return () => {
      cancelled = true
    }
  }, [])

  const toggle = async (template: Template) => {
    await db.from('notification_templates').update({ enabled: !template.enabled }).eq('id', template.id)
    await refresh()
  }

  const byKind = new Map(templates.map((t) => [t.kind, t]))
  const optOutByKind = new Map(optOuts.map((o) => [o.kind, o]))

  return (
    <>
      <div className="page-head">
        <div>
          <h1>Automatic messages</h1>
          <p className="page-sub">
            Messages the app sends by itself. Switch any of them off, or change what they say. A
            member can also turn messages off on their own phone, and that always wins.
          </p>
        </div>
        <div className="head-actions">
          <Link href="/settings" className="button">
            ← Settings
          </Link>
        </div>
      </div>

      <section className="card" style={{ marginBottom: 14 }}>
        {MESSAGES.map((message, i) => {
          const template = byKind.get(message.kind)
          return (
            <div key={message.kind}>
              <div
                className="spread"
                style={{ padding: '12px 14px', borderTop: i === 0 ? 'none' : '1px solid var(--line)', gap: 12 }}
              >
                <div className="row" style={{ gap: 12, flex: 1, minWidth: 0 }}>
                  {template ? (
                    <button
                      className={`toggle ${template.enabled ? 'on' : 'off'}`}
                      onClick={() => void toggle(template)}
                      aria-pressed={template.enabled}
                      aria-label={`${message.name}: ${template.enabled ? 'on' : 'off'}`}
                      title={template.enabled ? 'On — click to switch off' : 'Off for everyone — click to switch on'}
                    >
                      <i />
                    </button>
                  ) : (
                    <span className="faint" style={{ width: 32 }}>—</span>
                  )}
                  <div style={{ minWidth: 0 }}>
                    <div className="t-strong">{message.name}</div>
                    <div className="muted" style={{ fontSize: '.82rem' }}>{message.when}</div>
                    {template && editing !== template.id && (
                      <div className="faint" style={{ fontSize: '.8rem', marginTop: 4 }}>
                        “{template.title_en || template.title_am}”
                      </div>
                    )}
                  </div>
                </div>
                {template && (
                  <button className="small" onClick={() => setEditing(editing === template.id ? null : template.id)}>
                    {editing === template.id ? 'Cancel' : 'Change wording'}
                  </button>
                )}
              </div>

              {template && editing === template.id && (
                <div style={{ padding: '0 14px 14px' }}>
                  <WordingForm
                    template={template}
                    onDone={async () => {
                      setEditing(null)
                      await refresh()
                    }}
                  />
                </div>
              )}
            </div>
          )
        })}
      </section>

      <details className="card" style={{ padding: '10px 14px' }}>
        <summary style={{ cursor: 'pointer' }}>Details</summary>
        <div className="stack" style={{ marginTop: 10 }}>
          <p className="muted" style={{ margin: 0, fontSize: '.85rem' }}>
            So the app doesn’t become noisy, no member gets more than two automatic messages in a
            day. Announcements you send yourself aren’t counted in that.
          </p>
          <table>
            <thead>
              <tr>
                <th>Message</th>
                <th>Members who turned it off</th>
              </tr>
            </thead>
            <tbody>
              {MESSAGES.map((message) => {
                const stats = optOutByKind.get(message.kind)
                const muted = Number(stats?.opted_out ?? 0)
                const members = Number(stats?.members ?? 0)
                const share = members > 0 ? muted / members : 0
                return (
                  <tr key={message.kind}>
                    <td>{message.name}</td>
                    <td className={share > 0.3 ? 'problem' : 'muted'}>
                      {members > 0 ? `${muted} of ${members}` : '—'}
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
          <p className="muted" style={{ margin: 0, fontSize: '.8rem' }}>
            If many members turn the same message off, it may be too frequent or worded in a way that
            doesn’t land.
          </p>
        </div>
      </details>
    </>
  )
}

function WordingForm({ template, onDone }: { template: Template; onDone: () => Promise<void> }) {
  const [titleEn, setTitleEn] = useState(template.title_en)
  const [titleAm, setTitleAm] = useState(template.title_am)
  const [bodyEn, setBodyEn] = useState(template.body_en)
  const [bodyAm, setBodyAm] = useState(template.body_am)
  const [busy, setBusy] = useState(false)

  const save = async (event: React.FormEvent) => {
    event.preventDefault()
    setBusy(true)
    await db
      .from('notification_templates')
      .update({ title_en: titleEn, title_am: titleAm, body_en: bodyEn, body_am: bodyAm })
      .eq('id', template.id)
    setBusy(false)
    await onDone()
  }

  return (
    <form className="card stack" style={{ background: 'var(--surface-2)' }} onSubmit={save}>
      <div className="bilingual">
        <label>
          Title (English)
          <input value={titleEn} onChange={(e) => setTitleEn(e.target.value)} />
        </label>
        <label>
          ርዕስ (አማርኛ)
          <input lang="am" value={titleAm} onChange={(e) => setTitleAm(e.target.value)} />
        </label>
      </div>
      <div className="bilingual">
        <label>
          Message (English)
          <textarea value={bodyEn} onChange={(e) => setBodyEn(e.target.value)} />
        </label>
        <label>
          መልእክት (አማርኛ)
          <textarea lang="am" value={bodyAm} onChange={(e) => setBodyAm(e.target.value)} />
        </label>
      </div>
      <div className="row">
        <button className="primary" type="submit" disabled={busy}>
          {busy ? 'Saving…' : 'Save wording'}
        </button>
        <span className="muted" style={{ fontSize: '.8rem' }}>
          {template.variants?.length ? `${template.variants.length} other versions take turns with this one. ` : ''}
          Where you write {'{streak}'}, the member’s streak is filled in.
        </span>
      </div>
    </form>
  )
}
