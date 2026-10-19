import { describe, expect, it } from 'vitest'
import { computeStreak, restorePoolSize, STREAK_MILESTONES, type ScheduledDay } from '../src/streak.ts'
import type { IsoDate } from '../src/ids.ts'
import { dateOf, play } from './streak-play.ts'

const d = (s: string) => s as IsoDate

describe('building: seven straight days before a streak exists', () => {
  it('shows progress, not a streak, for days one to six', () => {
    for (let n = 1; n <= 6; n++) {
      const s = play('R'.repeat(n))
      expect(s.run).toBe(n)
      expect(s.current).toBe(0)
      expect(s.best).toBe(0)
    }
  })

  it('becomes a streak of 7 on the seventh straight day', () => {
    expect(play('RRRRRRR')).toMatchObject({ run: 7, current: 7, best: 7 })
  })

  it('keeps counting after that', () => {
    expect(play('RRRRRRRR').current).toBe(8)
    expect(play('R'.repeat(30)).current).toBe(30)
  })

  it('does not break on a today not read yet, and keeps what yesterday made', () => {
    expect(play('RRRRRR_')).toMatchObject({ run: 6, current: 0 })
    expect(play('RRRRRRR_')).toMatchObject({ run: 7, current: 7, todayComplete: false })
  })

  it('starts again from nothing after a miss before reaching seven', () => {
    const s = play('RRRRR.RR')
    expect(s).toMatchObject({ run: 2, current: 0, best: 0, held: null })
    expect(s.restores.unlocked).toBe(false)
    expect(s.restores.remaining).toBe(0)
  })

  it('does not hold a run that was still being built', () => {
    // Five days, a miss, then today: there was no streak to hold and no restores to spend.
    expect(play('RRRRR._').held).toBeNull()
  })

  it('counts the best streak only from runs that reached seven', () => {
    expect(play('RRRRRR.R').best).toBe(0)
    expect(play('RRRRRRRR.RR').best).toBe(8)
  })

  it('lists the missed days', () => {
    expect(play('RR.R.R').missedDates).toEqual([dateOf(2), dateOf(4)])
  })
})

describe('the schedule matters, not the calendar', () => {
  it('skips dates with nothing scheduled instead of breaking on them', () => {
    const scheduled: ScheduledDay[] = [1, 2, 3, 4, 10, 11, 12, 13].map((n) => ({
      id: `d${n}`,
      date: dateOf(n),
    }))
    const s = computeStreak({
      scheduled,
      today: dateOf(13),
      joinedOn: d('2026-01-01'),
      completions: scheduled.map((x) => ({ devotionDayId: x.id, method: 'live' as const })),
    })
    expect(s.run).toBe(8)
    expect(s.current).toBe(8)
  })

  it('leaves days from before the member joined out, neither counted nor missed', () => {
    const s = play('RRRRRRR', { joinedOn: dateOf(2) })
    // Days 1-2 are pre-join; the member read all of days 3-7: five days.
    expect(s).toMatchObject({ run: 5, current: 0 })
    expect(s.missedDates).toEqual([])
  })

  it('ignores days still to come', () => {
    expect(play('RRRRRRR', { rounds: [30] }).current).toBe(7)
  })
})

describe('the restore pool: 15% of the round, rounded up', () => {
  it('sizes the pool from the round', () => {
    expect(restorePoolSize(53)).toBe(8)
    expect(restorePoolSize(60)).toBe(9)
    expect(restorePoolSize(20)).toBe(3)
    expect(restorePoolSize(100)).toBe(15)
    expect(restorePoolSize(7)).toBe(2)
    expect(restorePoolSize(1)).toBe(1)
    expect(restorePoolSize(0)).toBe(0)
  })

  it('stays locked through day six and unlocks on day seven', () => {
    const early = play('RRRRRR', { rounds: [53] })
    expect(early.restores).toMatchObject({ roundDays: 53, total: 8, unlocked: false, remaining: 0 })

    const unlocked = play('RRRRRRR', { rounds: [53] })
    expect(unlocked.restores).toMatchObject({ unlocked: true, total: 8, used: 0, remaining: 8 })
  })

  it('counts every scheduled day of the round, even the ones not yet here or before joining', () => {
    const s = play('RRRRRRR', { rounds: [100], joinedOn: dateOf(3) })
    expect(s.restores.roundDays).toBe(100)
    expect(s.restores.total).toBe(15)
  })

  it('shows what a restore has used up', () => {
    const s = play('RRRRRRRRRRxR', { rounds: [53] })
    expect(s.restores).toMatchObject({ used: 1, remaining: 7, total: 8 })
  })

  it('does not unlock again from days that are only backfilled', () => {
    expect(play('RRRRbRRR', { rounds: [53] }).restores.unlocked).toBe(false)
  })
})

describe('a new round gives a new pool', () => {
  it('grants it on day one to a member who arrives on a streak of seven', () => {
    const s = play('RRRRRRR_', { rounds: [7, 40] })
    expect(s.restores).toMatchObject({ roundId: 'r2', roundDays: 40, total: 6, unlocked: true, remaining: 6 })
    expect(s.current).toBe(7)
  })

  it('still grants it when day one itself is missed', () => {
    const s = play('RRRRRRR._', { rounds: [7, 40] })
    expect(s.restores).toMatchObject({ unlocked: true, remaining: 6 })
    expect(s.held).toMatchObject({ number: 7, missedDays: 1 })
  })

  it('does not grant it to someone who arrives without a streak', () => {
    expect(play('RRRRRR_', { rounds: [6, 40] }).restores.unlocked).toBe(false)
    // The streak was already broken the day before the round began.
    expect(play('RRRRRRR.R_', { rounds: [8, 40] }).restores.unlocked).toBe(false)
  })

  it('forgets what the last round did not spend, and what it did', () => {
    // Round 1 (20 days) spent all three of its restores; round 2 starts with a full pool.
    const s = play('RRRRRRRxRxRxRRRRRRRR' + 'RRRRRRR_', { rounds: [20, 40] })
    expect(s.restores).toMatchObject({ roundId: 'r2', used: 0, remaining: 6, unlocked: true })
  })

  it('needs seven new straight days if the streak broke between rounds', () => {
    const s = play('RRRRRRR.RRRRRR', { rounds: [8, 40] })
    expect(s.restores.unlocked).toBe(false)
  })
})

describe('after a miss, the streak is held while restores can cover it', () => {
  it('holds the old number and says what a restore would make it', () => {
    const s = play('RRRRRRRRRR.R', { rounds: [53] })
    expect(s.current).toBe(0)
    expect(s.run).toBe(1)
    expect(s.held).toMatchObject({ number: 10, missedDays: 1, restoredTo: 12, dates: [dateOf(10)] })
  })

  it('holds from the moment the day is missed, before today is read', () => {
    const s = play('RRRRRRRRRR._', { rounds: [53] })
    expect(s.held).toMatchObject({ number: 10, missedDays: 1, restoredTo: 11 })
    expect(s.current).toBe(0)
  })

  it('gives the streak back, with the forgiven day counted, once restored', () => {
    const s = play('RRRRRRRRRRxR', { rounds: [53] })
    expect(s).toMatchObject({ current: 12, run: 12, held: null, missedDates: [] })
  })

  it('keeps offering it while a new run builds, then reaches past seven', () => {
    const s = play('RRRRRRRRRR.RRRRRRRR', { rounds: [53] })
    expect(s.current).toBe(8)
    expect(s.held).toMatchObject({ number: 10, restoredTo: 19 })
  })

  it('can cover a gap of several days, as long as the pool does', () => {
    // A 20-day round has three restores.
    expect(play('RRRRRRR..._', { rounds: [20] }).held).toMatchObject({ number: 7, missedDays: 3 })
  })

  it('cannot save it when the gap is bigger than what is left', () => {
    const s = play('RRRRRRR...._', { rounds: [20] })
    expect(s.restores.remaining).toBe(3)
    expect(s.held).toBeNull()
    expect(s.current).toBe(0)
  })

  it('is gone when the restores have run out', () => {
    const s = play('RRRRRRRxRxRx._', { rounds: [20] })
    expect(s.restores).toMatchObject({ used: 3, remaining: 0 })
    expect(s.held).toBeNull()
  })

  it('is gone as soon as a longer gap passes beyond reach', () => {
    // Three restores cover three missed days; the fourth makes it impossible.
    expect(play('RRRRRRR..._', { rounds: [20] }).held).not.toBeNull()
    expect(play('RRRRRRR...._', { rounds: [20] }).held).toBeNull()
  })

  it('treats a day read late as still missed, and still restorable', () => {
    const s = play('RRRRRRRRRRbR', { rounds: [53] })
    expect(s.current).toBe(0)
    expect(s.held).toMatchObject({ number: 10, dates: [dateOf(10)] })
  })

  it('has nothing to hold for a miss on the very first days', () => {
    expect(play('.RRR', { rounds: [53] }).held).toBeNull()
  })
})

describe('more than one gap', () => {
  it('covers every gap back to the last streak, or none', () => {
    const s = play('RRRRRRRRRR.RR.R', { rounds: [53] })
    expect(s.held).toMatchObject({ number: 10, missedDays: 2, restoredTo: 15, dates: [dateOf(10), dateOf(13)] })
  })

  it('cannot be saved with one restore when it needs two', () => {
    // A 7-day round has two restores; spend one first, then it needs two more.
    const s = play('RRRRRRRRRR.RR.R', { rounds: [20] })
    expect(s.restores.remaining).toBe(3)
    expect(s.held).not.toBeNull()
    const poor = play('RRRRRRRxRxRR.RR.R', { rounds: [20] })
    expect(poor.restores.remaining).toBe(1)
    expect(poor.held).toBeNull()
  })

  it('lets a new streak of seven replace an older held one', () => {
    // The ten-day streak is no longer the one in reach; the seven-day one is.
    const s = play('RRRRRRRRRR.RRRRRRR.R', { rounds: [53] })
    expect(s.held).toMatchObject({ number: 7, missedDays: 1, restoredTo: 9 })
  })

  it('offers the older one again once the newer gap is restored', () => {
    const s = play('RRRRRRRRRR.RRRRRRRxR', { rounds: [53] })
    expect(s.current).toBe(9)
    expect(s.held).toMatchObject({ number: 10, missedDays: 1, restoredTo: 20 })
  })
})

describe('restores only reach inside the current round', () => {
  it('cannot forgive a day from an earlier round', () => {
    // Day 11 (the last of round one, 11 days long) was missed; round two unlocked on its own.
    const s = play('RRRRRRRRRR.RRRRRRRR', { rounds: [11, 40] })
    expect(s.restores.unlocked).toBe(true)
    expect(s.held).toBeNull()
  })

  it('cannot forgive a gap that starts in one round and ends in the next', () => {
    const s = play('RRRRRRRRR..RRRRRRRRR', { rounds: [10, 40] })
    expect(s.held).toBeNull()
  })

  it('can forgive a day right at the start of the new round', () => {
    const s = play('RRRRRRRR.RR', { rounds: [8, 40] })
    expect(s.held).toMatchObject({ number: 8, missedDays: 1, dates: [dateOf(8)] })
  })
})

describe('best', () => {
  it('is kept after the streak collapses', () => {
    expect(play('RRRRRRRRRR....R', { rounds: [20] }).best).toBe(10)
  })

  it('counts a restored run as one run', () => {
    expect(play('RRRRRRRxRRR', { rounds: [53] }).best).toBe(11)
  })
})

describe('milestones', () => {
  it('are the numbers worth a bigger celebration', () => {
    expect(STREAK_MILESTONES).toEqual([7, 14, 30, 50, 100])
  })
})
