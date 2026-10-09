import { useCallback, useEffect, useRef } from 'react'
import {
  Easing,
  cancelAnimation,
  useAnimatedStyle,
  useSharedValue,
  withRepeat,
  withSequence,
  withTiming,
} from 'react-native-reanimated'
import {
  MOVES,
  canPlayMove,
  nextIdleDelay,
  pickMove,
  type Frame,
  type MoveKey,
  type Mood,
} from './mascot-move-data'

type Channel = 'tx' | 'ty' | 'sx' | 'sy' | 'rot' | 'ry'

const REST: Required<Frame> = { at: 0, tx: 0, ty: 0, sx: 1, sy: 1, rot: 0, ry: 0 }

/**
 * One keyframe track as a Reanimated sequence.
 *
 * CSS applies its timing function between each pair of keyframes rather than across the
 * whole animation, which is why this eases every segment rather than the sequence.
 */
function track(frames: Frame[], key: Channel, ms: number, iterations: number) {
  const steps = frames.slice(1).map((frame, i) => {
    const previous = frames[i]!
    const value = frame[key] ?? REST[key]
    return withTiming(value, {
      duration: (frame.at - previous.at) * ms,
      easing: Easing.inOut(Easing.quad),
    })
  })
  const first = frames[0]![key] ?? REST[key]
  /* Snap to the opening frame, then play; repeated moves replay from the top. */
  const once = withSequence(withTiming(first, { duration: 0 }), ...steps)
  return iterations > 1 ? withRepeat(once, iterations) : once
}

/** `scale(1.06,.9)` with an overshoot on release — the design's press feel. */
const SPRING = { duration: 160, easing: Easing.bezier(0.34, 1.56, 0.64, 1) }

/**
 * The move layer and the press layer of the mascot, shared by the vector and the Rive builds so
 * the nine moves, the tap and the idle schedule are one implementation and cannot drift.
 *
 * Both layers are transforms only. They go on a view *around* the character, which is why the
 * Rive build can use them: a move is the whole body travelling, so nothing needs to be authored
 * inside the artboard.
 *
 * - `moveStyle` — the move in progress.
 * - `pressStyle` — the squish while a finger is down.
 * - `winkLid` — 0–1, how far the right eyelid has dropped; only `wink` moves it.
 * - `tap` — plays a random move if the mascot is in a mood for one (see `canPlayMove`).
 *
 * `still` turns everything off: reduce-motion, or a build that is not the one on screen.
 * `loopCelebration` loops `double` for as long as the mood is `celebrating` — for the vector
 * build, whose celebration is this; the Rive file has its own.
 */
export function useMascotMoves({
  mood,
  playful,
  still,
  loopCelebration = false,
  eyesCovered = false,
  drive,
}: {
  mood: Mood
  playful: boolean
  still: boolean
  loopCelebration?: boolean
  /** Sunglasses or a mask are on: a wink would happen behind them, so it is not picked. */
  eyesCovered?: boolean
  /**
   * Hands a move to something else to perform — the Rive build, whose file has the nine moves in
   * it. With it, this hook only decides *whether and which* (and for how long it is busy); it
   * animates nothing itself.
   */
  drive?: (key: MoveKey) => void
}) {
  const mx = useSharedValue(0)
  const my = useSharedValue(0)
  const msx = useSharedValue(1)
  const msy = useSharedValue(1)
  const mrot = useSharedValue(0)
  const mry = useSharedValue(0)
  const winkLid = useSharedValue(0)
  const press = useSharedValue(0)

  const skip: readonly MoveKey[] = eyesCovered ? ['wink'] : []
  const busy = useRef(false)
  const lastMove = useRef<MoveKey | null>(null)
  const idleTimer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const endTimer = useRef<ReturnType<typeof setTimeout> | null>(null)

  const play = useCallback(
    (key: MoveKey) => {
      const spec = MOVES[key]
      lastMove.current = key
      busy.current = true

      if (drive) {
        drive(key)
      } else {
        mx.value = track(spec.frames, 'tx', spec.ms, spec.iter)
        my.value = track(spec.frames, 'ty', spec.ms, spec.iter)
        msx.value = track(spec.frames, 'sx', spec.ms, spec.iter)
        msy.value = track(spec.frames, 'sy', spec.ms, spec.iter)
        mrot.value = track(spec.frames, 'rot', spec.ms, spec.iter)
        mry.value = track(spec.frames, 'ry', spec.ms, spec.iter)

        if (key === 'wink') {
          /* `mWinkLid`: shut from 35% to 65%, open either side. */
          winkLid.value = withSequence(
            withTiming(0, { duration: spec.ms * 0.2 }),
            withTiming(1, { duration: spec.ms * 0.15, easing: Easing.out(Easing.quad) }),
            withTiming(1, { duration: spec.ms * 0.3 }),
            withTiming(0, { duration: spec.ms * 0.15, easing: Easing.in(Easing.quad) }),
          )
        }
      }

      if (endTimer.current) clearTimeout(endTimer.current)
      endTimer.current = setTimeout(() => {
        busy.current = false
      }, spec.ms * spec.iter + 150)
    },
    [mx, my, msx, msy, mrot, mry, winkLid, drive],
  )

  /*
   * The celebration hops for as long as it is on screen: `double` on an endless repeat, rather
   * than a second animation that happens to look similar.
   */
  useEffect(() => {
    if (!loopCelebration || mood !== 'celebrating' || still) return
    const spec = MOVES.double
    const loop = (key: Channel) => withRepeat(track(spec.frames, key, spec.ms, 1), -1)
    mx.value = loop('tx')
    my.value = loop('ty')
    msx.value = loop('sx')
    msy.value = loop('sy')
    mrot.value = loop('rot')
    mry.value = loop('ry')
    return () => {
      cancelAnimation(mx)
      cancelAnimation(my)
      cancelAnimation(msx)
      cancelAnimation(msy)
      cancelAnimation(mrot)
      cancelAnimation(mry)
    }
  }, [loopCelebration, mood, still, mx, my, msx, msy, mrot, mry])

  /* A tap mid-move is ignored, and so is one while the mascot is sad. */
  const tap = useCallback(() => {
    if (!canPlayMove({ mood, playful, still, busy: busy.current })) return
    play(pickMove(lastMove.current, Math.random, skip))
  }, [mood, playful, still, play, eyesCovered])

  /* Idle moves every 10–20 s, and only where the character is at home and cheerful. */
  useEffect(() => {
    if (!playful || still || mood === 'sad' || mood === 'celebrating') return
    const schedule = () => {
      idleTimer.current = setTimeout(() => {
        if (canPlayMove({ mood, playful, still, busy: busy.current })) play(pickMove(lastMove.current, Math.random, skip))
        schedule()
      }, nextIdleDelay())
    }
    schedule()
    return () => {
      if (idleTimer.current) clearTimeout(idleTimer.current)
    }
  }, [playful, still, mood, play, eyesCovered])

  useEffect(
    () => () => {
      if (idleTimer.current) clearTimeout(idleTimer.current)
      if (endTimer.current) clearTimeout(endTimer.current)
    },
    [],
  )

  /*
   * The twirl is a horizontal squeeze, not a `rotateY`.
   *
   * Android does not apply a Y-rotation to a view whose content is an SVG canvas — the
   * character kept its full width right through the spin, which is the one thing the
   * move is for. For flat art the projection of a turn about the vertical axis *is*
   * `scaleX = cos θ`: it narrows to nothing edge-on and comes back mirrored through the
   * far side. That is what the eye reads as a spin, and it composes with the move's own
   * scale rather than replacing it.
   */
  const moveStyle = useAnimatedStyle(() => ({
    transform: [
      { translateX: mx.value },
      { translateY: my.value },
      { rotate: `${mrot.value}deg` },
      { scaleX: msx.value * Math.cos((mry.value * Math.PI) / 180) },
      { scaleY: msy.value },
    ],
  }))

  const pressStyle = useAnimatedStyle(() => ({
    transform: [{ scaleX: 1 + 0.06 * press.value }, { scaleY: 1 - 0.1 * press.value }],
  }))

  const pressIn = useCallback(() => {
    if (playful && !still) press.value = withTiming(1, SPRING)
  }, [playful, still, press])
  const pressOut = useCallback(() => {
    press.value = withTiming(0, SPRING)
  }, [press])

  return { moveStyle, pressStyle, winkLid, play, tap, pressIn, pressOut }
}
