import { computeStreak, type CompletionMethod, type IsoDate } from '@abide/domain'

/**
 * The notification ladder, decided on the phone.
 *
 * This is `plan_notifications` from the database, rewritten as a pure function over what
 * the app already holds locally. The rungs, their times, their priorities and the
 * two-a-day cap are the same; what is different is *where* it runs. A reminder that has to
 * come from a server fails exactly when it matters — a phone with no signal, a server that
 * is down, a push that Android's battery manager decides to hold — while a notification the
 * phone scheduled for itself arrives whether or not anything else works.
 *
 * Nothing here talks to the OS or the network: it takes state and a clock and returns the
 * list of notifications to schedule. That is what lets a month be replayed in a test.
 *
 * **It plans a window, and the window is re-planned whenever anything changes.** Opening
 * the app, finishing a devotion, a sync that brings new days, a change to the reminder time
 * or to a preference: each re-plans from scratch and replaces what was scheduled. That is
 * how reading cancels the evening nudge — there is no "cancel" event, only a plan that no
 * longer contains it. The plan assumes the member does nothing further, which is exactly
 * the case the notifications exist for.
 *
 * Server pushes stay for what only the server can know: broadcasts from the ministry, and
 * the start of a new round.
 */

export const LADDER_KINDS = [
  'daily_reminder',
  'streak_at_risk',
  'streak_lost',
  'repair_available',
  'comeback_d3',
  'comeback_d7',
  'comeback_d14',
  'milestone',
  'book_complete',
] as const

export type LadderKind = (typeof LADDER_KINDS)[number]

/** Lower is more important; when the cap bites, this decides who is kept. Same as the database. */
export const PRIORITY: Record<LadderKind, number> = {
  streak_at_risk: 10,
  repair_available: 20,
  daily_reminder: 30,
  milestone: 40,
  book_complete: 50,
  streak_lost: 70,
  comeback_d3: 80,
  comeback_d7: 81,
  comeback_d14: 82,
}

/** At most this many per person per day. */
export const DAILY_CAP = 2

/**
 * How far ahead to schedule: today and the fourteen days after it, so the quietest rung, "quiet for
 * exactly fourteen days", can be planned from the day the app was last opened. Fifteen days at two a
 * day stays far under iOS's 64 pending.
 */
export const HORIZON_DAYS = 15

const MILESTONES = [7, 14, 30, 50, 100]

/** The ministry's clock. Every rung's time is a time in Addis Ababa, whatever the phone says. */
const EAT_OFFSET_HOURS = 3

export interface LadderDay {
  id: string
  date: IsoDate
  bookId: string
  dayNumber: number
  /** The round the day is in: the streak's restores are per round. */
  roundId?: string | null
}

export interface LadderCompletion {
  devotionDayId: string
  method: CompletionMethod
}

export interface TemplateCopy {
  title_en?: string
  title_am?: string
  body_en?: string
  body_am?: string
}

export interface LadderTemplate extends Required<TemplateCopy> {
  /** The ministry can switch a rung off for everyone. */
  enabled: boolean
  /** Alternatives to the base copy, rotated through so the same words do not arrive nightly. */
  variants: TemplateCopy[]
}

export interface LadderInput {
  userId: string
  /** The interface language: reminders arrive in the language the member reads the app in. */
  language: 'en' | 'am'
  joinedOn: IsoDate
  /** The member's chosen reminder time, as a minute of the day. */
  reminderMinute: number
  now: Date
  days: LadderDay[]
  completions: LadderCompletion[]
  /** A member's own switches. Absent means on. */
  memberEnabled: Partial<Record<LadderKind, boolean>>
  templates: Partial<Record<LadderKind, LadderTemplate>>
  horizonDays?: number
}

export interface PlannedNotification {
  /** Stable for a kind and a day, so re-planning the same day replaces rather than doubles. */
  identifier: string
  kind: LadderKind
  date: IsoDate
  fireAt: Date
  title: string
  body: string
}

/* ------------------------------------------------------------------ dates ---- */

const DAY_MS = 86_400_000

const toUtc = (date: string) => {
  const [y, m, d] = date.split('-').map(Number) as [number, number, number]
  return Date.UTC(y, m - 1, d)
}

export const addDays = (date: IsoDate, n: number): IsoDate =>
  new Date(toUtc(date) + n * DAY_MS).toISOString().slice(0, 10) as IsoDate

export const diffDays = (a: IsoDate, b: IsoDate): number => Math.round((toUtc(a) - toUtc(b)) / DAY_MS)

/** The ministry date at an instant. */
export const eatDate = (instant: Date): IsoDate =>
  new Date(instant.getTime() + EAT_OFFSET_HOURS * 3_600_000).toISOString().slice(0, 10) as IsoDate

/** The instant that is `minute` o'clock on `date` in Addis Ababa. */
export const eatInstant = (date: IsoDate, minute: number): Date =>
  new Date(toUtc(date) + minute * 60_000 - EAT_OFFSET_HOURS * 3_600_000)

/** `HH:MM` or `HH:MM:SS` to a minute of the day. */
export const minuteOf = (time: string): number => {
  const [h, m] = time.split(':').map(Number)
  return (h ?? 0) * 60 + (m ?? 0)
}

/* --------------------------------------------------------------- templates ---- */

/** A small stable hash: variants rotate day to day but never flicker within a day. */
const hash = (text: string) => {
  let h = 5381
  for (let i = 0; i < text.length; i++) h = ((h << 5) + h + text.charCodeAt(i)) | 0
  return Math.abs(h)
}

/** Variant 0 is the template's own copy; 1..n are its alternatives, as in `pick_template`. */
export function pickCopy(template: LadderTemplate, seed: number): Required<TemplateCopy> {
  const index = seed % (template.variants.length + 1)
  if (index === 0) return template
  const v = template.variants[index - 1] ?? {}
  return {
    title_en: v.title_en ?? template.title_en,
    title_am: v.title_am ?? template.title_am,
    body_en: v.body_en ?? template.body_en,
    body_am: v.body_am ?? template.body_am,
  }
}

/* ------------------------------------------------------------------- plan ---- */

export function planLadder(input: LadderInput): PlannedNotification[] {
  const { now, days, completions, joinedOn } = input
  const today = eatDate(now)
  const horizon = input.horizonDays ?? HORIZON_DAYS

  const scheduled = days.map((d) => ({ id: d.id, date: d.date, roundId: d.roundId ?? null }))
  const completedIds = new Set(completions.map((c) => c.devotionDayId))
  const countedIds = new Set(
    completions.filter((c) => c.method !== 'backfill').map((c) => c.devotionDayId),
  )
  const byDate = new Map(days.map((d) => [d.date, d]))
  const lastDayOfBook = new Map<string, number>()
  for (const d of days) {
    lastDayOfBook.set(d.bookId, Math.max(lastDayOfBook.get(d.bookId) ?? 0, d.dayNumber))
  }

  // The last day anything was read, by the day's own date: what "inactive" is measured from.
  let lastRead: IsoDate | null = null
  for (const d of days) {
    if (completedIds.has(d.id) && (lastRead === null || d.date > lastRead)) lastRead = d.date
  }

  const completionInputs = completions.map((c) => ({ devotionDayId: c.devotionDayId, method: c.method }))
  const earliest = new Date(now.getTime() + 20_000)
  const planned: PlannedNotification[] = []

  for (let offset = 0; offset < horizon; offset++) {
    const date = addDays(today, offset)
    const today_ = byDate.get(date) ?? null
    const done = today_ !== null && completedIds.has(today_.id)

    // What the streak would be on that date if nothing more is read: this is the same
    // `computeStreak` the app and the server use, asked a hypothetical question.
    const summary = computeStreak({ scheduled, completions: completionInputs, joinedOn, today: date })
    // The streak is the run once it has reached seven; before that it is progress, and the
    // words still want a number.
    const streak = summary.current > 0 ? summary.current : summary.run

    const candidates: { kind: LadderKind; minute: number }[] = []
    const want = (kind: LadderKind, minute: number) => candidates.push({ kind, minute })

    // Something to read, not read yet: at the time the member chose.
    if (today_ && !done) want('daily_reminder', input.reminderMinute)

    // A streak (or three days of building one) worth protecting, still open at nine in the evening.
    if (today_ && !done && (summary.current > 0 || summary.run >= 3)) want('streak_at_risk', 21 * 60)

    // The morning after a streak lapses: yesterday was missed and, as of yesterday morning, the
    // streak was running or could still be restored, but today it can be neither. A streak that a
    // restore can still hold is not lost — it is on hold — and this fires once, not every day.
    const yesterday = byDate.get(addDays(date, -1))
    if (yesterday && yesterday.date >= joinedOn && !countedIds.has(yesterday.id)) {
      const alive = computeStreak({
        scheduled,
        completions: completionInputs,
        joinedOn,
        today: addDays(date, -1),
      })
      if ((alive.current > 0 || alive.held) && summary.current === 0 && !summary.held) {
        want('streak_lost', input.reminderMinute)
      }
    }

    // A streak on hold that a restore can still save.
    if (summary.held) want('repair_available', 19 * 60)

    // Quiet for exactly three, seven or fourteen days.
    const inactive = diffDays(date, lastRead ?? joinedOn)
    if (inactive === 3) want('comeback_d3', input.reminderMinute)
    if (inactive === 7) want('comeback_d7', input.reminderMinute)
    if (inactive === 14) want('comeback_d14', input.reminderMinute)

    // The two celebrations only ever concern a day that has actually just been read, so
    // they exist for today and never for a date still to come.
    if (offset === 0) {
      if (summary.lastCountedDate === date && MILESTONES.includes(streak)) want('milestone', 20 * 60)
      if (today_ && done && today_.dayNumber === lastDayOfBook.get(today_.bookId)) {
        want('book_complete', 20 * 60 + 30)
      }
    }

    const seed = hash(`${input.userId}${date}`)
    const kept = candidates
      .filter(({ kind }) => input.memberEnabled[kind] !== false)
      .map(({ kind, minute }) => ({ kind, fireAt: eatInstant(date, minute) }))
      // Already past is already sent, as far as the cap is concerned.
      .filter(({ fireAt }) => fireAt.getTime() > earliest.getTime())
      .filter(({ kind }) => input.templates[kind]?.enabled !== false)
      .sort((a, b) => PRIORITY[a.kind] - PRIORITY[b.kind] || a.kind.localeCompare(b.kind))
      .slice(0, DAILY_CAP)

    for (const { kind, fireAt } of kept) {
      const template = input.templates[kind]
      if (!template) continue
      const copy = pickCopy(template, seed)
      const fill = (text: string) => text.replaceAll('{streak}', String(streak))
      const title = fill(input.language === 'am' ? copy.title_am : copy.title_en)
      const body = fill(input.language === 'am' ? copy.body_am : copy.body_en)
      planned.push({ identifier: `ladder:${kind}:${date}`, kind, date, fireAt, title, body })
    }
  }

  return planned
}
