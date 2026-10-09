import { useEffect, useState } from 'react'
import { Pressable, StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native'
import Animated, { useAnimatedProps, useReducedMotion } from 'react-native-reanimated'
import Rive, { AutoBind, Fit, useRive } from 'rive-react-native'
import Svg, { Ellipse } from 'react-native-svg'
import { useMascotMoves } from '../lib/mascot-moves'
import { ART_H, ART_W, Lantern, Mascot as MascotPlain, type Mood } from './MascotPlain'

export type { Mood, MoveKey } from './MascotPlain'

/**
 * The mascot on iOS and Android — the stitched red ribbon, played from the Rive file
 * (`assets/rive/mascot.riv`, artboard "Mascot").
 *
 * The artboard's "Mascot" view model has `mood` (enum idle/waiting/pleased/sad/celebrating,
 * which picks the mouth, the eyes and any body language). Float and blink run on their own
 * layers of the state machine.
 *
 * The nine moves of `project/MOTION.md` — hop, double-hop, swerve, twirl, jelly, head tilt, wink,
 * tippy-toes, side-step — and the press squish are not in the file. They are transforms of the
 * whole body, so they are played on a view around the Rive view (`lib/mascot-moves`, shared with
 * the vector build), and the one thing that is not a transform, the wink, is an eyelid drawn over
 * the right eye. A tap plays a random move; a sad mascot does not play them.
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

  /* Inert when the vector build has taken over, which runs its own copy of the same hook. */
  const { moveStyle, pressStyle, winkLid, tap, pressIn, pressOut } = useMascotMoves({
    mood,
    playful,
    still: failed || reduced,
  })
  const winkProps = useAnimatedProps(() => ({
    ry: 24 * winkLid.value,
    cy: 55.95 + 24 * winkLid.value,
  }))

  /* The artboard's float and blink loops cannot be paused from here, so reduce-motion uses
   * the vector build, which holds still. */
  if (failed || reduced) {
    return <MascotPlain mood={mood} size={size} lantern={lantern} playful={playful} style={style} />
  }

  const height = (size * ART_H) / ART_W

  /*
   * The artboard is 420×580 around a 300×427 character, so a hop, a squish or a lean has room to be
   * drawn instead of being cropped by the view. The Rive view is therefore larger than the slot the
   * mascot occupies, and pulled back by the margin on each side — the character lands exactly where
   * and as large as the slot says.
   */
  const riveWidth = (size * 420) / 300
  const riveHeight = (size * 580) / 300

  return (
    /* Hidden from assistive technology for the same reason the vector build is. */
    <View
      style={[{ width: size, height }, style]}
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
    >
      {/* Move layer, then press layer: the character travels, and squishes under a finger. */}
      <Animated.View style={[styles.fill, moveStyle]}>
        <Animated.View style={[styles.fill, pressStyle]}>
          {/* Larger than the slot, so it must not catch touches meant for what is beside the mascot. */}
          <View
            pointerEvents="none"
            style={{
              position: 'absolute',
              left: -(riveWidth - size) / 2,
              top: -(riveHeight - height) / 2,
              width: riveWidth,
              height: riveHeight,
            }}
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
          </View>
          {/*
           * `mWinkLid`: the right eyelid, in the body's own colour, drops from the top of the eye.
           * Drawn a little oversize because the Rive character bobs by a few units that this
           * overlay does not follow.
           */}
          <Svg
            style={styles.fill}
            viewBox={`0 0 ${ART_W} ${ART_H}`}
            pointerEvents="none"
          >
            <AnimatedEllipse cx="103.85" rx="24" animatedProps={winkProps} fill="#D42327" />
          </Svg>
          {lantern && <Lantern scale={size / ART_W} />}
        </Animated.View>
      </Animated.View>
      {playful && (
        <Pressable
          style={styles.fill}
          accessible={false}
          onPressIn={pressIn}
          onPressOut={pressOut}
          onPress={tap}
        />
      )}
    </View>
  )
}

const AnimatedEllipse = Animated.createAnimatedComponent(Ellipse)

const styles = StyleSheet.create({
  fill: { ...StyleSheet.absoluteFillObject },
})
