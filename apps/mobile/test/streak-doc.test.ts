import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import {
  labSummary, nextDay, readToday, restoreHeld, type LabState,
} from '../src/dev/streak-lab-model'
import { restoredMoment, streakMoment } from '../src/lib/streak-view'

/**
 * The `moment` blocks of docs/STREAK.md, executed: what the celebration shows after each action.
 *
 *     start   RRRRRR_          the days so far, in the notation of the document
 *     round   53
 *     do      read             read | next | restore, in order, separated by commas
 *     shows   unlocked 6>7 scale=3      (or: nothing)
 */
const doc = readFileSync(new URL('../../../docs/STREAK.md', import.meta.url), 'utf8')

interface Case {
  line: number
  state: LabState
  actions: string[]
  shows: string
}

const cases: Case[] = [...doc.matchAll(/```moment\n([\s\S]*?)```/g)].map((match) => {
  const fields = new Map<string, string>()
  for (const row of match[1]!.trim().split('\n')) {
    const [key, ...rest] = row.trim().split(/\s+/)
    fields.set(key!, rest.join(' '))
  }
  return {
    line: doc.slice(0, match.index).split('\n').length,
    state: { pattern: fields.get('start')!, rounds: fields.get('round')!.split('+').map(Number) },
    actions: fields.get('do')!.split(',').map((a) => a.trim()),
    shows: fields.get('shows')!,
  }
})

describe('docs/STREAK.md moments', () => {
  it('has moments to run', () => {
    expect(cases.length).toBeGreaterThanOrEqual(9)
  })

  it.each(cases.map((c) => [`line ${c.line}: ${c.state.pattern} then ${c.actions.join(', ')}`, c] as const))(
    '%s',
    (_name, c) => {
      let state = c.state
      let moment: ReturnType<typeof streakMoment> = null
      for (const action of c.actions) {
        const before = labSummary(state)
        const next =
          action === 'read' ? readToday(state) : action === 'next' ? nextDay(state) : restoreHeld(state)
        const after = labSummary(next)
        moment =
          action === 'restore' && before.held
            ? restoredMoment(after, before.held.number)
            : streakMoment(before, after)
        state = next
      }
      const shown = moment ? `${moment.kind} ${moment.from}>${moment.to} scale=${moment.scale}` : 'nothing'
      expect(shown).toBe(c.shows)
    },
  )
})
