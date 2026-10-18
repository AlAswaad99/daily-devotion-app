import { describe, expect, it } from 'vitest'
import {
  PRESETS, cycleDay, labSummary, labWhere, nextDay, readToday, restoreHeld, startRoundTomorrow,
  type LabState,
} from '../src/dev/streak-lab-model'
import { createTapCounter } from '../src/dev/tap-counter'
import { streakFace, streakMoment } from '../src/lib/streak-view'

const preset = (key: string): LabState => PRESETS.find((p) => p.key === key)!.state

describe('the lab world', () => {
  it('has only valid presets: known characters, ending on today', () => {
    for (const p of PRESETS) {
      expect(p.state.pattern, p.key).toMatch(/^[R.bx]*[_R]$/)
      expect(() => labSummary(p.state), p.key).not.toThrow()
    }
  })

  it('shows what each preset says it shows', () => {
    const at = (key: string) => labSummary(preset(key))
    expect(at('building-3')).toMatchObject({ run: 3, current: 0 })
    expect(at('unlock')).toMatchObject({ run: 6, current: 0 })
    expect(at('streak-12')).toMatchObject({ current: 12 })
    expect(at('streak-12').restores).toMatchObject({ unlocked: true, total: 8, remaining: 8 })
    expect(at('building-miss')).toMatchObject({ run: 0, held: null })
    expect(at('held-1').held).toMatchObject({ number: 10, missedDays: 1 })
    expect(at('held-2').held).toMatchObject({ number: 10, missedDays: 2 })
    expect(at('held-new-run')).toMatchObject({ current: 8 })
    expect(at('held-new-run').held).toMatchObject({ number: 10 })
    expect(at('held-two-gaps').held).toMatchObject({ number: 10, missedDays: 2 })
    expect(at('too-big')).toMatchObject({ held: null, current: 0 })
    expect(at('spent').restores.remaining).toBe(0)
    expect(at('spent').held).toBeNull()
    expect(at('new-round').restores).toMatchObject({ unlocked: true, total: 6, remaining: 6, roundId: 'r2' })
    expect(at('new-round-fresh').restores).toMatchObject({ used: 0, remaining: 6, roundId: 'r2' })
  })

  it('tells where today is', () => {
    expect(labWhere(preset('streak-12'))).toEqual({ day: 13, of: 53, round: 1 })
    expect(labWhere(preset('new-round'))).toEqual({ day: 1, of: 40, round: 2 })
  })
})

describe('the lab actions', () => {
  it('reading the sixth-to-seventh day lights the streak, and that is the unlock moment', () => {
    const before = labSummary(preset('unlock'))
    const after = labSummary(readToday(preset('unlock')))
    expect(after).toMatchObject({ current: 7, run: 7 })
    expect(streakMoment(before, after)).toMatchObject({
      kind: 'unlocked', from: 6, to: 7, scale: 3, restoresJustUnlocked: true, total: 8,
    })
  })

  it('moves through the milestones', () => {
    const kind = (key: string) => streakMoment(labSummary(preset(key)), labSummary(readToday(preset(key))))?.kind
    expect(kind('building-3')).toBe('building')
    expect(kind('streak-12')).toBe('streak')
    expect(kind('m14')).toBe('milestone')
    expect(kind('m30')).toBe('milestone')
    expect(kind('m100')).toBe('milestone')
  })

  it('has no moment for a day that adds nothing', () => {
    const state = readToday(preset('streak-12'))
    expect(streakMoment(labSummary(state), labSummary(readToday(state)))).toBeNull()
  })

  it('lets a day pass: unread becomes a miss, and a streak goes on hold', () => {
    const next = nextDay(preset('streak-12'))
    expect(next.pattern).toBe(`${'R'.repeat(12)}._`)
    const summary = labSummary(next)
    expect(summary.current).toBe(0)
    expect(summary.held).toMatchObject({ number: 12, missedDays: 1 })
    expect(streakFace(summary, null).stage).toBe('held')
  })

  it('restores a held streak the way the server does, and spends the restores', () => {
    const state = restoreHeld(preset('held-2'))
    expect(state.pattern).toBe('RRRRRRRRRRxx_')
    const summary = labSummary(state)
    expect(summary).toMatchObject({ held: null, run: 12, current: 12 })
    expect(summary.restores).toMatchObject({ used: 2, remaining: 6 })
  })

  it('leaves a state alone when there is nothing to restore', () => {
    expect(restoreHeld(preset('too-big'))).toEqual(preset('too-big'))
  })

  it('edits history: a day cycles read, missed, late, restored', () => {
    let state = preset('streak-12')
    const seen: string[] = []
    for (let i = 0; i < 4; i++) {
      state = cycleDay(state, 3)
      seen.push(state.pattern[3]!)
    }
    expect(seen).toEqual(['.', 'b', 'x', 'R'])
    // Today only toggles between read and not yet read.
    expect(cycleDay(preset('streak-12'), 12).pattern.at(-1)).toBe('R')
    expect(cycleDay(cycleDay(preset('streak-12'), 12), 12).pattern.at(-1)).toBe('_')
  })

  it('starts a new round tomorrow without changing the days already lived', () => {
    const state = startRoundTomorrow(preset('streak-12'), 40)
    expect(state.rounds).toEqual([13, 40])
    const next = nextDay(readToday(state))
    expect(labWhere(next)).toEqual({ day: 1, of: 40, round: 2 })
    // The streak arrives in the new round: the pool is there on day one.
    expect(labSummary(next).restores).toMatchObject({ roundId: 'r2', unlocked: true, total: 6 })
  })
})

describe('the hidden tap', () => {
  it('opens on the seventh tap, and only when the taps are close together', () => {
    const counter = createTapCounter(7, 2000)
    for (let i = 0; i < 6; i++) expect(counter.tap(i * 300)).toBe(6 - i)
    expect(counter.tap(1800)).toBe(0)
  })

  it('starts again after a pause', () => {
    const counter = createTapCounter(7, 2000)
    for (let i = 0; i < 5; i++) counter.tap(i * 500)
    expect(counter.tap(10_000)).toBe(6)
  })
})
