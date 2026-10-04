import { useEffect } from 'react'
import { StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native'
import { useReducedMotion } from 'react-native-reanimated'
import Rive, { AutoBind, Fit, useRive } from 'rive-react-native'
import type { PartOfDay } from '@abide/domain'

/**
 * The sky behind Today, and inside each devotion-time card — a Rive state machine
 * (`assets/rive/animations.riv`, artboard "DayScene", shared with `Flame`).
 *
 * A port of `DayScene.dc.html`: one 200×250 canvas, four ground gradients, a sun and a
 * moon that travel between parts of day, clouds, stars, a horizon wash and two birds.
 * The "DayScene" view model exposes `part` (enum morning/afternoon/evening/night, drives
 * the "Palette" layer's ground/sun/moon/horizon/cloud-tint/bird-opacity pose) and
 * `animate` (bool, drives seven ambient layers: sun+moon bob, their glow pulse, the two
 * cloud drifts, and each bird's independent fly-crossing + wing-flap loop). `animate` is
 * computed here — not read from `part` — so both the `animate={false}` card preview and
 * `useReducedMotion()` can freeze every loop without touching the `.riv`.
 *
 * This replaces `Sky`, which faked a wash with sixteen stepped translucent bands and
 * explained that a gradient library was a poor trade for one soft fade. That was true
 * of a wash and is not true of a scene: there is a sun in it.
 *
 * `animate` is off inside the time cards. Four skies breathing at once behind a form is
 * noise, and the cards are 104px tall — the drift would be invisible anyway.
 */
export function DayScene({
  part,
  animate = true,
  style,
}: {
  part: PartOfDay
  animate?: boolean
  style?: StyleProp<ViewStyle>
}) {
  const reduced = useReducedMotion()
  const [setRiveRef, riveRef] = useRive()

  useEffect(() => {
    if (!riveRef) return
    riveRef.setEnum('part', part)
    riveRef.setBoolean('animate', animate && !reduced)
  }, [riveRef, part, animate, reduced])

  return (
    <View style={[styles.wrap, style]} pointerEvents="none">
      <Rive
        ref={setRiveRef}
        source={require('../../assets/rive/animations.riv')}
        artboardName="DayScene"
        stateMachineName="State Machine 1"
        dataBinding={AutoBind(true)}
        fit={Fit.Cover}
        style={styles.rive}
      />
    </View>
  )
}

const styles = StyleSheet.create({
  wrap: { ...StyleSheet.absoluteFillObject, overflow: 'hidden' },
  rive: { flex: 1 },
})
