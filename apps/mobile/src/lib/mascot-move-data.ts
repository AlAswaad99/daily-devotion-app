/**
 * The mascot's nine moves and the rules for when they play. Pure data and pure functions, so the
 * vector build, the Rive build and the tests all read the same table — `project/MOTION.md` is
 * where it comes from.
 */

export type Mood =
  /** Nothing is expected of the member right now. */
  | 'idle'
  /** Today is unread and a streak is at stake. */
  | 'waiting'
  /** Today has been read. */
  | 'pleased'
  /** The streak has gone. Not a scolding — a face that minds. */
  | 'sad'
  /** A series is finished. The only mood that loops a hop, and it earns it. */
  | 'celebrating'

export type MoveKey =
  | 'hop' | 'double' | 'swerve' | 'twirl' | 'jelly' | 'tilt' | 'wink' | 'stretch' | 'step'

/**
 * One keyframe. Every field is absolute rather than additive, exactly as the CSS is —
 * a frame that omits `rot` in the design resets it to zero, and does so here too.
 */
export interface Frame {
  /** 0–1 through the animation, from the keyframe's percentage. */
  at: number
  tx?: number
  ty?: number
  sx?: number
  sy?: number
  /** Degrees, in the plane. */
  rot?: number
  /** Degrees about the vertical axis — the twirl. */
  ry?: number
}

/**
 * The nine moves, transcribed from the `@keyframes` blocks in the design's `<helmet>`.
 *
 * `mTwirl` is the one deliberate departure: its CSS declares `0%,100%` together, so the
 * final 8% would spin a full turn backwards to get from 360° to 0°. That reads as a
 * glitch rather than as a flourish, so the rotation is held at 360 to the end.
 */
export const MOVES: Record<MoveKey, { ms: number; iter: number; frames: Frame[] }> = {
  hop: {
    ms: 1200,
    iter: 1,
    frames: [
      { at: 0, ty: 0, sx: 1, sy: 1 },
      { at: 0.15, ty: 6, sx: 1.08, sy: 0.88 },
      { at: 0.35, ty: -34, sx: 0.94, sy: 1.1 },
      { at: 0.55, ty: 0, sx: 1.1, sy: 0.86 },
      { at: 0.7, ty: -8, sx: 0.98, sy: 1.03 },
      { at: 0.85, ty: 0, sx: 1.03, sy: 0.97 },
      { at: 1, ty: 0, sx: 1, sy: 1 },
    ],
  },
  double: {
    ms: 1600,
    iter: 1,
    frames: [
      { at: 0, ty: 0, sx: 1, sy: 1 },
      { at: 0.12, ty: -12, sx: 1, sy: 1 },
      { at: 0.24, ty: 0, sx: 1.05, sy: 0.92 },
      { at: 0.36, ty: -14, sx: 1, sy: 1 },
      { at: 0.48, ty: 0, sx: 1.06, sy: 0.9 },
      { at: 0.58, ty: 4, sx: 1.1, sy: 0.84 },
      { at: 0.75, ty: -38, sx: 0.92, sy: 1.12 },
      { at: 0.92, ty: 0, sx: 1.08, sy: 0.9 },
      { at: 1, ty: 0, sx: 1, sy: 1 },
    ],
  },
  swerve: {
    ms: 2000,
    iter: 1,
    frames: [
      { at: 0, tx: 0, rot: 0 },
      { at: 0.2, tx: -16, rot: -8 },
      { at: 0.45, tx: 14, rot: 8 },
      { at: 0.7, tx: -10, rot: -5 },
      { at: 1, tx: 0, rot: 0 },
    ],
  },
  twirl: {
    ms: 2200,
    iter: 1,
    frames: [
      { at: 0, ry: 0, ty: 0, sx: 1, sy: 1 },
      { at: 0.14, ry: 180, ty: -12, sx: 1, sy: 1 },
      { at: 0.3, ry: 360, ty: 0, sx: 1, sy: 1 },
      { at: 0.42, ry: 360, ty: 4, sx: 1.07, sy: 0.9 },
      { at: 0.56, ry: 360, ty: -24, sx: 0.96, sy: 1.06 },
      { at: 0.68, ry: 360, ty: 0, sx: 1.08, sy: 0.9 },
      { at: 0.8, ry: 360, ty: -12, sx: 1, sy: 1 },
      { at: 0.92, ry: 360, ty: 0, sx: 1.03, sy: 0.97 },
      { at: 1, ry: 360, ty: 0, sx: 1, sy: 1 },
    ],
  },
  jelly: {
    ms: 1400,
    iter: 1,
    frames: [
      { at: 0, sx: 1, sy: 1 },
      { at: 0.18, sx: 1.14, sy: 0.86 },
      { at: 0.36, sx: 0.88, sy: 1.12 },
      { at: 0.54, sx: 1.08, sy: 0.92 },
      { at: 0.72, sx: 0.96, sy: 1.04 },
      { at: 1, sx: 1, sy: 1 },
    ],
  },
  tilt: {
    ms: 2000,
    iter: 1,
    frames: [
      { at: 0, rot: 0 },
      { at: 0.25, rot: 10 },
      { at: 0.6, rot: 10 },
      { at: 0.8, rot: -3 },
      { at: 1, rot: 0 },
    ],
  },
  wink: {
    ms: 1300,
    iter: 1,
    frames: [
      { at: 0, ty: 0, rot: 0 },
      { at: 0.25, ty: -10, rot: -4 },
      { at: 0.45, ty: 0, rot: 0 },
      { at: 0.6, ty: -6, rot: 3 },
      { at: 0.8, ty: 0, rot: 0 },
      { at: 1, ty: 0, rot: 0 },
    ],
  },
  stretch: {
    ms: 2200,
    iter: 1,
    frames: [
      { at: 0, sx: 1, sy: 1, ty: 0 },
      { at: 0.25, sx: 0.92, sy: 1.14, ty: -10 },
      { at: 0.55, sx: 0.92, sy: 1.14, ty: -10 },
      { at: 0.7, sx: 1.1, sy: 0.86, ty: 2 },
      { at: 0.85, sx: 0.97, sy: 1.04, ty: 0 },
      { at: 1, sx: 1, sy: 1, ty: 0 },
    ],
  },
  step: {
    ms: 2400,
    iter: 2,
    frames: [
      { at: 0, tx: 0, ty: 0, rot: 0 },
      { at: 0.1, tx: -12, ty: -9, rot: -4 },
      { at: 0.2, tx: -22, ty: 0, rot: 0 },
      { at: 0.3, tx: -30, ty: -9, rot: -4 },
      { at: 0.4, tx: -36, ty: 0, rot: 0 },
      { at: 0.55, tx: -12, ty: -9, rot: 4 },
      { at: 0.65, tx: 6, ty: 0, rot: 0 },
      { at: 0.75, tx: 20, ty: -9, rot: 4 },
      { at: 0.85, tx: 28, ty: 0, rot: 0 },
      { at: 0.95, tx: 8, ty: -6, rot: 0 },
      { at: 1, tx: 0, ty: 0, rot: 0 },
    ],
  },
}

export const MOVE_KEYS = Object.keys(MOVES) as MoveKey[]

/** Idle moves fire every 10–20 s. */
export const IDLE_MOVE_MS = { min: 10_000, max: 20_000 }

/**
 * Whether the character may perform a move right now — on a tap or on its own.
 *
 * Every move is a cheerful one, so none plays while the streak is out (the face is sad and
 * stays so) or on the celebration screen (which has its own loop). A move already running
 * plays through rather than being cut off.
 */
export function canPlayMove(state: {
  mood: Mood
  playful: boolean
  still: boolean
  busy: boolean
}): boolean {
  if (!state.playful || state.still || state.busy) return false
  return state.mood !== 'sad' && state.mood !== 'celebrating'
}

/**
 * A random move other than the one that just played, and other than any in `skip` (the wink,
 * while her eyes are behind an accessory). `random` is injected for tests.
 */
export function pickMove(
  last: MoveKey | null,
  random: () => number = Math.random,
  skip: readonly MoveKey[] = [],
): MoveKey {
  const pool = MOVE_KEYS.filter((key) => key !== last && !skip.includes(key))
  return pool[Math.min(pool.length - 1, Math.floor(random() * pool.length))]!
}

/** How long until the next unprompted move. */
export function nextIdleDelay(random: () => number = Math.random): number {
  return IDLE_MOVE_MS.min + random() * (IDLE_MOVE_MS.max - IDLE_MOVE_MS.min)
}
