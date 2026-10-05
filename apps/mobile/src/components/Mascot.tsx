import { useEffect, useState } from 'react'
import { Pressable, StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native'
import { useReducedMotion } from 'react-native-reanimated'
import Rive, { AutoBind, Fit, useRive } from 'rive-react-native'
import { ART_H, ART_W, Lantern, Mascot as MascotPlain, type Mood } from './MascotPlain'

export type { Mood, MoveKey } from './MascotPlain'

/**
 * The mascot on iOS and Android — the stitched red ribbon, played from the Rive file
 * (`assets/rive/mascot.riv`, artboard "Mascot").
 *
 * The artboard's "Mascot" view model has `mood` (enum idle/waiting/pleased/sad/celebrating,
 * which picks the mouth, the eyes and any body language) and `tap` (a trigger that plays
 * the press squish). Float and blink run on their own layers of the state machine.
 *
 * The lantern is not part of the artboard: it is the same React Native overlay the vector
 * build uses, positioned on the same 150-unit grid, so the reminder-arrival signal looks
 * identical either way.
 *
 * With reduce-motion on, the vector build is used instead, since it holds still.
 *
 * If the bundled `.riv` has no "Mascot" artboard — an export from before it was drawn —
 * Rive reports it through `onError` and the vector build in `MascotPlain` takes over, so
 * the character is never missing from Today.
 */
export function Mascot({
  mood = 'idle',
  size = 56,
  lantern = false,
  playful = false,
  style,
}: {
  mood?: Mood
  /** Width in points; height follows the 150:214 ratio. */
  size?: number
  /** The reminder-arrival signal: a lit lantern held out to the right. */
  lantern?: boolean
  /** Whether a tap plays the squish. Only Today sets it. */
  playful?: boolean
  style?: StyleProp<ViewStyle>
}) {
  const [setRiveRef, riveRef] = useRive()
  const [failed, setFailed] = useState(false)
  const reduced = useReducedMotion()

  useEffect(() => {
    if (!riveRef) return
    riveRef.setEnum('mood', mood)
  }, [riveRef, mood])

  /* The artboard's float and blink loops cannot be paused from here, so reduce-motion uses
   * the vector build, which holds still. */
  if (failed || reduced) {
    return <MascotPlain mood={mood} size={size} lantern={lantern} playful={playful} style={style} />
  }

  const height = (size * ART_H) / ART_W

  return (
    /* Hidden from assistive technology for the same reason the vector build is. */
    <View
      style={[{ width: size, height }, style]}
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
    >
      <Rive
        ref={setRiveRef}
        source={require('../../assets/rive/mascot.riv')}
        artboardName="Mascot"
        stateMachineName="State Machine 1"
        dataBinding={AutoBind(true)}
        fit={Fit.Contain}
        style={styles.fill}
        onError={() => setFailed(true)}
      />
      {playful && (
        <Pressable
          style={styles.fill}
          accessible={false}
          onPress={() => riveRef?.trigger('tap')}
        />
      )}
      {lantern && <Lantern scale={size / ART_W} />}
    </View>
  )
}

const styles = StyleSheet.create({
  fill: { ...StyleSheet.absoluteFillObject },
})
