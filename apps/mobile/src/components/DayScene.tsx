import { useEffect, useState } from 'react'
import { StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native'
import { useReducedMotion } from 'react-native-reanimated'
import Rive, { AutoBind, Fit, useRive } from 'rive-react-native'
import type { PartOfDay } from '@abide/domain'
import { DayScene as DayScenePlain } from './DayScenePlain'

/**
 * The sky behind Today, and inside each devotion-time card — a Rive state machine
 * (`assets/rive/dayscene.riv`, artboard "DayScene").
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
 * If the bundled `.riv` has no "DayScene" artboard — an export from before it was drawn —
 * Rive reports it through `onError` and the vector build in `DayScenePlain` takes over,
 * so the sky is never blank. Re-export the file from the editor to switch back.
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
  const [failed, setFailed] = useState(false)

  useEffect(() => {
    if (!riveRef) return
    try {
      riveRef.setEnum('part', part)
      riveRef.setBoolean('animate', animate && !reduced)
    } catch {
      // Older export without these properties: the sky keeps whatever its file draws by default.
    }
  }, [riveRef, part, animate, reduced])

  if (failed) return <DayScenePlain part={part} animate={animate} style={style} />

  return (
    <View style={[styles.wrap, style]} pointerEvents="none">
      <Rive
        ref={setRiveRef}
        source={require('../../assets/rive/dayscene.riv')}
        artboardName="DayScene"
        stateMachineName="State Machine 1"
        dataBinding={AutoBind(true)}
        fit={Fit.Cover}
        onError={() => setFailed(true)}
        style={styles.rive}
      />
    </View>
  )
}

const styles = StyleSheet.create({
  wrap: { ...StyleSheet.absoluteFillObject, overflow: 'hidden' },
  rive: { flex: 1 },
})
