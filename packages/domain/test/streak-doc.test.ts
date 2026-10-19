import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { dateOf, play } from './streak-play.ts'

/**
 * docs/STREAK.md is the written rules, and every `example` block in it is executed here. A rule
 * changed in the code but not in the document — or the other way round — fails this test.
 *
 * A block looks like:
 *
 *     days    RRRRRRRRRR._
 *     round   53            (or 7+40 for two rounds; omit for one round as long as the pattern)
 *     joined  2             (optional: the first day the member could count, as an index)
 *     result  current=0 held=10:1:11 remaining=8
 */
const doc = readFileSync(new URL('../../../docs/STREAK.md', import.meta.url), 'utf8')

interface Example {
  line: number
  days: string
  rounds: number[] | undefined
  joined: number | undefined
  result: Record<string, string>
}

function examples(): Example[] {
  const found: Example[] = []
  for (const match of doc.matchAll(/```example\n([\s\S]*?)```/g)) {
    const fields = new Map<string, string>()
    for (const row of match[1]!.trim().split('\n')) {
      const [key, ...rest] = row.trim().split(/\s+/)
      fields.set(key!, rest.join(' '))
    }
    const round = fields.get('round')
    found.push({
      line: doc.slice(0, match.index).split('\n').length,
      days: fields.get('days')!,
      rounds: round ? round.split('+').map(Number) : undefined,
      joined: fields.has('joined') ? Number(fields.get('joined')) : undefined,
      result: Object.fromEntries(
        (fields.get('result') ?? '').split(/\s+/).map((kv) => kv.split('=') as [string, string]),
      ),
    })
  }
  return found
}

const cases = examples()

describe('docs/STREAK.md', () => {
  it('has examples to run', () => {
    expect(cases.length).toBeGreaterThan(35)
  })

  it.each(cases.map((c) => [`line ${c.line}: ${c.days}${c.rounds ? ` (round ${c.rounds.join('+')})` : ''}`, c] as const))(
    '%s',
    (_name, c) => {
      const s = play(c.days, {
        ...(c.rounds ? { rounds: c.rounds } : {}),
        ...(c.joined !== undefined ? { joinedOn: dateOf(c.joined) } : {}),
      })
      const actual: Record<string, string> = {
        current: String(s.current),
        run: String(s.run),
        best: String(s.best),
        unlocked: s.restores.unlocked ? 'yes' : 'no',
        total: String(s.restores.total),
        used: String(s.restores.used),
        remaining: String(s.restores.remaining),
        held: s.held ? `${s.held.number}:${s.held.missedDays}:${s.held.restoredTo}` : 'none',
        missed: String(s.missedDates.length),
      }
      for (const [key, want] of Object.entries(c.result)) {
        expect(actual[key], `${key} in the example at line ${c.line}`).toBe(want)
      }
    },
  )
})
