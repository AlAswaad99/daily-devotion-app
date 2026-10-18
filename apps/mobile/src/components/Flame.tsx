import { useEffect, useState } from 'react'
import { StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native'
import { useReducedMotion } from 'react-native-reanimated'
import Rive, { AutoBind, Fit, useRive } from 'rive-react-native'
import type { StreakState } from '../lib/v3-logic'
import { Flame as FlamePlain } from './FlamePlain'

/**
 * The streak flame — a Rive state machine (`assets/rive/flame.riv`, artboard "Flame").
 *
 * Three rounded squares rotated 45°, largest to smallest, exactly as the design draws
 * it — a shape with one square corner and three round ones reads as a flame in a way
 * a teardrop does not. The `.riv`'s "Flame" view model exposes three inputs the state
 * machine reacts to: `state` (enum strong/low/out, drives palette + overall scale +
 * glow via the "Palette" layer), `flick` (bool, drives the two out-of-phase flicker
 * loops on an additive layer each), and `smoke` (bool, drives the three staggered
 * rising smoke puffs). `flick`/`smoke` are computed here rather than from `state`
 * directly so `useReducedMotion()` can hold them static without touching the .riv.
 *
 * If the bundled `.riv` has no "Flame" artboard, Rive reports it through `onError` and the
 * vector build in `FlamePlain` takes over, so the flame is never blank.
 */

const FLICKER_SMOKE: Record<StreakState, { flick: boolean; smoke: boolean }> = {
  strong: { flick: true, smoke: false },
  low: { flick: true, smoke: false },
  out: { flick: false, smoke: true },
}

/** The design's hero flame is 120×126; the Today button's is 40×44. */
export function Flame({
  state,
  size = 120,
  style,
}: {
  state: StreakState
  size?: number
  style?: StyleProp<ViewStyle>
}) {
  const reduced = useReducedMotion()
  const [setRiveRef, riveRef] = useRive()
  const [failed, setFailed] = useState(false)
  const { flick, smoke } = FLICKER_SMOKE[state]

  useEffect(() => {
    if (!riveRef) return
    // An export from before a property existed throws on setting it; the mascot ignores that too.
    try {
      riveRef.setEnum('state', state)
      riveRef.setBoolean('flick', flick && !reduced)
      riveRef.setBoolean('smoke', smoke && !reduced)
    } catch {
      // Older export: the flame keeps whatever its file draws by default.
    }
  }, [riveRef, state, flick, smoke, reduced])

  if (failed) return <FlamePlain state={state} size={size} style={style} />

  /*
   * The artboard is twice the flame's size in each direction, with the flame in the middle: the glow
   * and the smoke have somewhere to be drawn, where a snug artboard clipped them into a box. So the
   * Rive view is twice the size of the slot and pulled back by half, which leaves the flame exactly
   * where and as large as it was.
   */
  const height = size * 1.05

  return (
    <View style={[{ width: size, height }, style]} pointerEvents="none">
      <View
        pointerEvents="none"
        style={{ position: 'absolute', left: -size / 2, top: -height / 2, width: size * 2, height: height * 2 }}
      >
        <Rive
          ref={setRiveRef}
          source={require('../../assets/rive/flame.riv')}
          artboardName="Flame"
          stateMachineName="State Machine 1"
          dataBinding={AutoBind(true)}
          fit={Fit.Contain}
          style={styles.rive}
          onError={() => setFailed(true)}
        />
      </View>
    </View>
  )
}

/**
 * The small flame that opens the streak screen from Today.
 *
 * Same artwork at a third of the size, with the state carried by a wash rather than by
 * a palette — at 40px the three layers are barely separable, so a fading streak reads
 * better as a dimmer flame than as a differently coloured one.
 */
export function FlameButton({ state }: { state: StreakState }) {
  const dim = state === 'low' ? 0.7 : state === 'out' ? 0.5 : 1
  return (
    <View style={{ opacity: dim }}>
      <Flame state={state} size={40} />
    </View>
  )
}

const styles = StyleSheet.create({
  rive: { flex: 1 },
})
