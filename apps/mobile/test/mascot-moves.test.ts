import { describe, expect, it } from 'vitest'
import { accessoryForPart, coversEyes, poseForDay, visibleAccessory } from '../src/lib/mascot-accessory'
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

describe('when her eyes are covered', () => {
  it('never picks the wink, which would happen behind the lens', () => {
    for (const last of [null, ...MOVE_KEYS]) {
      for (let i = 0; i < 20; i++) {
        expect(pickMove(last, () => i / 20, ['wink'])).not.toBe('wink')
      }
    }
  })
})

describe('accessories', () => {
  it('follows the sky: sunglasses by day, a mask at night, nothing at dusk', () => {
    expect(accessoryForPart('morning')).toBe('sunglasses')
    expect(accessoryForPart('afternoon')).toBe('sunglasses')
    expect(accessoryForPart('evening')).toBeNull()
    expect(accessoryForPart('night')).toBe('mask')
  })

  it('leaves a sad mascot bare, so the face can say what it says', () => {
    expect(visibleAccessory('sunglasses', 'sad')).toBeNull()
    expect(visibleAccessory('mask', 'sad')).toBeNull()
    for (const mood of ['idle', 'waiting', 'pleased', 'celebrating'] as Mood[]) {
      expect(visibleAccessory('sunglasses', mood)).toBe('sunglasses')
    }
    expect(visibleAccessory(null, 'idle')).toBeNull()
  })

  it('keeps a holiday accessory on a sad mascot, which hides nothing the face is saying', () => {
    expect(visibleAccessory('daisy', 'sad')).toBe('daisy')
    expect(visibleAccessory('shamma', 'sad')).toBe('shamma')
    expect(visibleAccessory('halo', 'sad')).toBe('halo')
    expect(coversEyes('daisy')).toBe(false)
    expect(coversEyes('sunglasses')).toBe(true)
    expect(coversEyes(null)).toBe(false)
  })
})

describe('the set-apart pose', () => {
  const DAY = 86_400_000
  it('alternates by calendar day and holds all day', () => {
    const today = poseForDay(1000 * DAY + 3_600_000)
    expect(poseForDay(1000 * DAY + 80_000_000)).toBe(today)
    expect(poseForDay(1001 * DAY)).not.toBe(today)
    expect(poseForDay(1002 * DAY)).toBe(today)
    expect(new Set([poseForDay(0), poseForDay(DAY)])).toEqual(new Set(['reading', 'praying']))
  })
})
