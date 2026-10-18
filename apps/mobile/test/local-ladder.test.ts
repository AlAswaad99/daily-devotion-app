import { describe, expect, it } from 'vitest'
import type { IsoDate } from '@abide/domain'
import {
  DAILY_CAP, addDays, eatDate, eatInstant, minuteOf, pickCopy, planLadder,
  type LadderCompletion, type LadderDay, type LadderInput, type LadderKind, type PlannedNotification,
} from '../src/lib/local-ladder'
import { DEFAULT_TEMPLATES, mergeTemplate } from '../src/lib/notification-copy'

/**
 * The ladder, replayed. Each case arranges the state that should provoke a rung and plans
 * from a fixed moment — 07:00 in Addis Ababa on 2026-03-10, before every rung of the day —
 * which is what the pgTAP suite does against the database, and the two should agree.
 */
const TODAY = '2026-03-10' as IsoDate
const NOW = eatInstant(TODAY, 7 * 60)

/** `n` consecutive daily days ending `endOffset` days after today, in one book. */
const month = (from: number, to: number): LadderDay[] =>
  Array.from({ length: to - from + 1 }, (_, i) => ({
    id: `d${from + i}`,
    date: addDays(TODAY, from + i),
    bookId: 'b1',
    dayNumber: from + i + 30,
  }))

const read = (...offsets: number[]): LadderCompletion[] =>
  offsets.map((o) => ({ devotionDayId: `d${o}`, method: 'live' }))

const plan = (over: Partial<LadderInput> = {}): PlannedNotification[] =>
  planLadder({
    userId: 'user-1',
    language: 'en',
    joinedOn: addDays(TODAY, -40),
    reminderMinute: 6 * 60,
    now: NOW,
    days: month(-30, 30),
    completions: [],
    memberEnabled: {},
    templates: DEFAULT_TEMPLATES,
    ...over,
  })

const kindsOn = (planned: PlannedNotification[], date: IsoDate) =>
  planned.filter((p) => p.date === date).map((p) => p.kind)

describe('dates', () => {
  it('reads the ministry date and time in Addis Ababa, not the phone zone', () => {
    // 22:00 UTC on the 9th is already 01:00 on the 10th in EAT.
    expect(eatDate(new Date('2026-03-09T22:00:00Z'))).toBe('2026-03-10')
    expect(eatInstant(TODAY, 21 * 60).toISOString()).toBe('2026-03-10T18:00:00.000Z')
    expect(minuteOf('06:30:00')).toBe(390)
  })
})

describe('daily_reminder', () => {
  it('is planned for every scheduled day in the window, at the chosen time', () => {
    const p = plan({ reminderMinute: 6 * 60 })
    // Today 06:00 has passed (it is 07:00), so the window starts tomorrow.
    expect(kindsOn(p, TODAY)).not.toContain('daily_reminder')
    expect(kindsOn(p, addDays(TODAY, 1))).toContain('daily_reminder')
    expect(p.find((x) => x.identifier === `ladder:daily_reminder:${addDays(TODAY, 1)}`)!.fireAt.toISOString())
      .toBe('2026-03-11T03:00:00.000Z')
  })

  it('is planned for today when its time has not come, and dropped once today is read', () => {
    const early = plan({ reminderMinute: 9 * 60 })
    expect(kindsOn(early, TODAY)).toContain('daily_reminder')

    const done = plan({ reminderMinute: 9 * 60, completions: read(0) })
    expect(kindsOn(done, TODAY)).not.toContain('daily_reminder')
  })

  it('skips a date with nothing scheduled', () => {
    const days = month(-30, 30).filter((d) => d.date !== addDays(TODAY, 2))
    expect(kindsOn(plan({ days }), addDays(TODAY, 2))).not.toContain('daily_reminder')
  })

  it('is not planned beyond the horizon', () => {
    const p = plan({ horizonDays: 3 })
    expect(p.every((x) => x.date < addDays(TODAY, 3))).toBe(true)
  })
})

describe('streak_at_risk', () => {
  // Read the last five days, not yet today: a streak of five that today could end.
  const fiveDays = read(-5, -4, -3, -2, -1)

  it('fires at nine this evening when a streak of three or more is still open', () => {
    const p = plan({ completions: fiveDays })
    const risk = p.find((x) => x.kind === 'streak_at_risk' && x.date === TODAY)
    expect(risk?.fireAt.toISOString()).toBe('2026-03-10T18:00:00.000Z')
    expect(risk?.body).toContain('A few minutes')
  })

  it('does not fire for a short streak', () => {
    const p = plan({ completions: read(-2, -1) })
    expect(kindsOn(p, TODAY)).not.toContain('streak_at_risk')
  })

  it('goes away the moment today is read', () => {
    const p = plan({ completions: [...fiveDays, ...read(0)] })
    expect(kindsOn(p, TODAY)).not.toContain('streak_at_risk')
    // …but tomorrow's is planned: if they do not come back, it is the next thing at risk.
    expect(kindsOn(p, addDays(TODAY, 1))).toContain('streak_at_risk')
  })

  it('is planned only for the next unread day — after a miss the streak is gone', () => {
    const p = plan({ completions: fiveDays })
    expect(kindsOn(p, addDays(TODAY, 1))).not.toContain('streak_at_risk')
  })
})

describe('streak_lost', () => {
  // A twenty-day round has three restores, so a streak lapses on the fourth missed day.
  const small = month(-12, 7)
  const streak = read(-12, -11, -10, -9, -8, -7, -6, -5, -4, -3, -2, -1)

  it('fires once, the morning the restores can no longer hold the streak', () => {
    const p = plan({ days: small, completions: streak, reminderMinute: 6 * 60 })
    const lost = p.filter((x) => x.kind === 'streak_lost')
    // Today unread is the first missed day by tomorrow; three restores cover three, the fourth lapses.
    expect(lost.map((x) => x.date)).toEqual([addDays(TODAY, 4)])
  })

  it('is not the first thing said about a miss — the streak is on hold, not lost', () => {
    const p = plan({ days: small, completions: streak, reminderMinute: 6 * 60 })
    expect(kindsOn(p, addDays(TODAY, 1))).not.toContain('streak_lost')
  })

  it('is not planned for someone who has no streak to lose', () => {
    expect(plan().some((x) => x.kind === 'streak_lost')).toBe(false)
    // Days still being built toward seven are not a streak.
    expect(plan({ completions: read(-4, -3, -2, -1) }).some((x) => x.kind === 'streak_lost')).toBe(false)
  })
})

describe('repair_available', () => {
  it('fires at seven in the evening when a held streak can still be restored', () => {
    // A streak of seven, yesterday missed, today not read yet: held, with restores to spend.
    const p = plan({ completions: read(-8, -7, -6, -5, -4, -3, -2) })
    const restore = p.find((x) => x.kind === 'repair_available' && x.date === TODAY)
    expect(restore?.fireAt.toISOString()).toBe('2026-03-10T16:00:00.000Z')
    expect(restore?.title).toBe('Your streak is on hold')
  })

  it('needs a streak worth holding', () => {
    // Four days and a miss is progress lost, not a streak on hold.
    expect(plan({ completions: read(-4, -3, -2) }).some((x) => x.kind === 'repair_available')).toBe(false)
  })

  it('stops being offered once the restores cannot cover the gap', () => {
    // Seven days, then five missed in a twenty-day round with three restores.
    const p = plan({ days: month(-12, 7), completions: read(-12, -11, -10, -9, -8, -7, -6) })
    expect(p.some((x) => x.kind === 'repair_available')).toBe(false)
  })

  it('is offered again the next evening while the gap is still within reach', () => {
    const p = plan({ days: month(-12, 7), completions: read(-12, -11, -10, -9, -8, -7, -6, -5, -4, -3, -2, -1) })
    expect(p.filter((x) => x.kind === 'repair_available').map((x) => x.date)).toEqual([
      addDays(TODAY, 1), addDays(TODAY, 2), addDays(TODAY, 3),
    ])
  })
})

describe('comeback', () => {
  it('lands on exactly day three and day seven of silence, and day fourteen only when on', () => {
    // Last read three days ago, so day three of silence is today, day seven is in four days.
    const p = plan({ completions: read(-3), reminderMinute: 9 * 60 })
    expect(kindsOn(p, TODAY)).toContain('comeback_d3')
    expect(kindsOn(p, addDays(TODAY, 4))).toContain('comeback_d7')
    // The default template for day fourteen is off.
    expect(p.some((x) => x.kind === 'comeback_d14')).toBe(false)

    const on = plan({
      completions: read(-3),
      templates: { ...DEFAULT_TEMPLATES, comeback_d14: { ...DEFAULT_TEMPLATES.comeback_d14, enabled: true } },
    })
    expect(on.some((x) => x.kind === 'comeback_d14')).toBe(true)
  })

  it('counts from the join date for someone who has never read', () => {
    const p = plan({ joinedOn: addDays(TODAY, -2), completions: [], reminderMinute: 9 * 60 })
    expect(kindsOn(p, addDays(TODAY, 1))).toContain('comeback_d3')
  })
})

describe('celebrations', () => {
  it('plans a milestone for this evening when today completes a seven-day streak', () => {
    const p = plan({ completions: read(-6, -5, -4, -3, -2, -1, 0) })
    const milestone = p.find((x) => x.kind === 'milestone')
    expect(milestone?.date).toBe(TODAY)
    expect(milestone?.title).toBe('7 days')
    expect(milestone?.body).toContain('7 days of showing up')
  })

  it('does not plan one for any other streak length', () => {
    const p = plan({ completions: read(-5, -4, -3, -2, -1, 0) })
    expect(p.some((x) => x.kind === 'milestone')).toBe(false)
  })

  it('plans book_complete at half past eight when today was the last day of its book', () => {
    const days = month(-3, 5).map((d, i, all) => ({ ...d, dayNumber: i + 1, bookId: i < 4 ? 'b1' : 'b2' }))
    // Day offset 0 is the fourth day: the last of b1.
    const last = days[3]!
    expect(last.date).toBe(TODAY)
    const p = plan({
      days,
      completions: [{ devotionDayId: last.id, method: 'live' }],
      joinedOn: addDays(TODAY, -5),
    })
    const done = p.find((x) => x.kind === 'book_complete')
    expect(done?.fireAt.toISOString()).toBe('2026-03-10T17:30:00.000Z')
  })
})

describe('the cap', () => {
  it('keeps the two most important rungs of a crowded day', () => {
    // Today: a streak of seven held after one miss, four days since at risk, and a reminder.
    const p = plan({
      completions: read(-12, -11, -10, -9, -8, -7, -6, -4, -3, -2, -1),
      reminderMinute: 9 * 60,
    })
    const today = kindsOn(p, TODAY)
    expect(today).toHaveLength(DAILY_CAP)
    expect(today).toEqual(expect.arrayContaining(['streak_at_risk', 'repair_available']))
    expect(today).not.toContain('daily_reminder')
  })

  it('counts a rung whose time has passed as already sent, so later ones still get through', () => {
    // At 22:00 the evening rungs are gone; nothing planned for today.
    const late = plan({ now: eatInstant(TODAY, 22 * 60), completions: read(-5, -4, -3, -2, -1) })
    expect(kindsOn(late, TODAY)).toEqual([])
  })
})

describe('switches and copy', () => {
  it('honours a member turning a rung off, and a ministry turning it off for everyone', () => {
    const base = plan({ reminderMinute: 9 * 60 })
    expect(kindsOn(base, TODAY)).toContain('daily_reminder')

    expect(kindsOn(plan({ reminderMinute: 9 * 60, memberEnabled: { daily_reminder: false } }), TODAY))
      .not.toContain('daily_reminder')

    const muted = { ...DEFAULT_TEMPLATES, daily_reminder: { ...DEFAULT_TEMPLATES.daily_reminder, enabled: false } }
    expect(kindsOn(plan({ reminderMinute: 9 * 60, templates: muted }), TODAY)).not.toContain('daily_reminder')
  })

  it('writes in the interface language', () => {
    const am = plan({ language: 'am', reminderMinute: 9 * 60 }).find((x) => x.kind === 'daily_reminder')!
    expect(am.title).toMatch(/[ሀ-፿]/)
    const en = plan({ language: 'en', reminderMinute: 9 * 60 }).find((x) => x.kind === 'daily_reminder')!
    expect(en.title).not.toMatch(/[ሀ-፿]/)
  })

  it('rotates variants by day but keeps one answer for one day', () => {
    const t = DEFAULT_TEMPLATES.daily_reminder
    expect(pickCopy(t, 0).title_en).toBe("Today's devotion")
    expect(pickCopy(t, 1).title_en).toBe('Time to abide')
    expect(pickCopy(t, 2).title_en).toBe('Your devotion is waiting')
    expect(pickCopy(t, 3).title_en).toBe("Today's devotion")

    const a = plan({ reminderMinute: 9 * 60 })
    const b = plan({ reminderMinute: 9 * 60 })
    expect(a.map((x) => x.title)).toEqual(b.map((x) => x.title))
  })

  it('gives a rung the same identifier for the same kind and day, so a re-plan replaces it', () => {
    const ids = plan().map((x) => x.identifier)
    expect(new Set(ids).size).toBe(ids.length)
    expect(ids.every((id) => /^ladder:[a-z_0-9]+:\d{4}-\d{2}-\d{2}$/.test(id))).toBe(true)
  })

  it('fills a half-edited template from the defaults', () => {
    const merged = mergeTemplate(DEFAULT_TEMPLATES.streak_lost, { title_en: 'Edited', body_en: undefined })
    expect(merged.title_en).toBe('Edited')
    expect(merged.title_am).toBe(DEFAULT_TEMPLATES.streak_lost.title_am)
    expect(merged.body_en).toBe(DEFAULT_TEMPLATES.streak_lost.body_en)
  })
})

describe('every kind is reachable', () => {
  it('plans something for each rung across the scenarios above', () => {
    const seen = new Set<LadderKind>()
    const add = (p: PlannedNotification[]) => p.forEach((x) => seen.add(x.kind))
    add(plan({ reminderMinute: 9 * 60 }))
    add(plan({ completions: read(-5, -4, -3, -2, -1) }))
    add(plan({ days: month(-12, 7), completions: read(-12, -11, -10, -9, -8, -7, -6, -5, -4, -3, -2, -1) }))
    add(plan({ completions: read(-8, -7, -6, -5, -4, -3, -2) }))
    add(plan({ completions: read(-3) }))
    add(plan({ completions: read(-6, -5, -4, -3, -2, -1, 0) }))
    expect([...seen].sort()).toEqual(
      [
        'comeback_d3', 'comeback_d7', 'daily_reminder', 'milestone',
        'repair_available', 'streak_at_risk', 'streak_lost',
      ].sort(),
    )
  })
})
