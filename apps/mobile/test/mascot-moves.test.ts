import { describe, expect, it } from 'vitest'
import {
  IDLE_MOVE_MS,
  MOVES,
  MOVE_KEYS,
  canPlayMove,
  nextIdleDelay,
  pickMove,
  type Mood,
} from '../src/lib/mascot-move-data'

/** `project/MOTION.md`: the nine moves, in that order, with those durations. */
const SPEC = [
  ['hop', 1200, 1],
  ['double', 1600, 1],
  ['swerve', 2000, 1],
  ['twirl', 2200, 1],
  ['jelly', 1400, 1],
  ['tilt', 2000, 1],
  ['wink', 1300, 1],
  ['stretch', 2200, 1],
  ['step', 2400, 2],
] as const

describe('the move table', () => {
  it('is the nine moves of the motion spec, with its durations and iterations', () => {
    expect(MOVE_KEYS).toEqual(SPEC.map(([key]) => key))
    for (const [key, ms, iter] of SPEC) {
      expect(MOVES[key].ms).toBe(ms)
      expect(MOVES[key].iter).toBe(iter)
    }
  })

  it('has well-formed keyframes: 0 to 1, in order, starting and ending at rest', () => {
    for (const key of MOVE_KEYS) {
      const { frames } = MOVES[key]
      expect(frames[0]!.at).toBe(0)
      expect(frames[frames.length - 1]!.at).toBe(1)
      for (let i = 1; i < frames.length; i++) expect(frames[i]!.at).toBeGreaterThan(frames[i - 1]!.at)
      // A move leaves the character where it found it.
      for (const frame of [frames[0]!, frames[frames.length - 1]!]) {
        expect(frame.tx ?? 0).toBe(0)
        expect(frame.ty ?? 0).toBe(0)
        expect(frame.sx ?? 1).toBe(1)
        expect(frame.sy ?? 1).toBe(1)
        expect(frame.rot ?? 0).toBe(0)
      }
    }
  })
})

describe('when a move may play', () => {
  const ready = { playful: true, still: false, busy: false }

  it('plays for the cheerful moods', () => {
    for (const mood of ['idle', 'waiting', 'pleased'] as Mood[]) {
      expect(canPlayMove({ mood, ...ready })).toBe(true)
    }
  })

  it('never plays for a sad mascot, on a tap or on its own', () => {
    expect(canPlayMove({ mood: 'sad', ...ready })).toBe(false)
  })

  it('does not play on the celebration screen, which has its own loop', () => {
    expect(canPlayMove({ mood: 'celebrating', ...ready })).toBe(false)
  })

  it('waits for a running move, and holds still for reduce-motion and decoration', () => {
    expect(canPlayMove({ mood: 'idle', ...ready, busy: true })).toBe(false)
    expect(canPlayMove({ mood: 'idle', ...ready, still: true })).toBe(false)
    expect(canPlayMove({ mood: 'idle', ...ready, playful: false })).toBe(false)
  })
})

describe('choosing a move', () => {
  it('never repeats the last one, whatever the dice say', () => {
    for (const last of MOVE_KEYS) {
      for (const roll of [0, 0.2, 0.5, 0.99, 0.999999]) {
        expect(pickMove(last, () => roll)).not.toBe(last)
      }
    }
  })

  it('can reach every move', () => {
    const seen = new Set<string>()
    for (let i = 0; i < MOVE_KEYS.length; i++) seen.add(pickMove(null, () => i / MOVE_KEYS.length))
    expect(seen.size).toBe(MOVE_KEYS.length)
  })

  it('waits 10 to 20 seconds between unprompted moves', () => {
    expect(nextIdleDelay(() => 0)).toBe(IDLE_MOVE_MS.min)
    expect(nextIdleDelay(() => 1)).toBe(IDLE_MOVE_MS.max)
    expect(IDLE_MOVE_MS).toEqual({ min: 10_000, max: 20_000 })
  })
})
