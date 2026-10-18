import { useCallback, useEffect, useState } from 'react'
import { Pressable, StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native'
import Animated from 'react-native-reanimated'
import { useCalmMotion } from '../lib/calm-motion'
import Rive, { AutoBind, Fit, useRive } from 'rive-react-native'
import { useMascotMoves } from '../lib/mascot-moves'
import type { MoveKey } from '../lib/mascot-move-data'
import { coversEyes, visibleAccessory, type Accessory, type Pose } from '../lib/mascot-accessory'
import { useSeasonalAccessory } from '../lib/use-seasonal-accessory'
import { ART_H, ART_W, Lantern, Mascot as MascotPlain, type Mood } from './MascotPlain'

export type { Mood, MoveKey } from './MascotPlain'

/**
 * The mascot on iOS and Android — the stitched red ribbon, played from the Rive file
 * (`assets/rive/mascot.riv`, artboard "Mascot").
 *
 * Everything the character does is in the file, and the app only sets its view model:
 *
 * - `mood` — idle, waiting, pleased, sad or celebrating: the mouth, the eyes, any body language.
 * - `accessory` — none, sunglasses or mask (over her eyes), or a holiday's daisy crown, shamma or halo.
 * - `pose` — none, reading or praying: the Bible in her hands, or her eyes shut and hands together.
 * - `move` and `play` — which of the nine moves of `project/MOTION.md` (hop, double-hop, swerve,
 *   twirl, jelly, head tilt, wink, tippy-toes, side-step) and a trigger that performs it.
 *
 * Float and blink run on their own layers. Because accessories, poses and the wink are parts of
 * the character, they move with her float and her moves instead of sliding against them.
 *
 * What stays in React Native: the press squish while a finger is down (it has to follow the
 * finger, which a one-shot animation cannot), the decision of *whether and which* move plays
 * (`lib/mascot-moves`, shared with the vector build), and the lantern, which is the same overlay
 * the vector build uses, positioned on the same 150-unit grid, so the reminder-arrival signal
 * looks identical either way.
 *
 * With reduce-motion on, the vector build is used instead, since it holds still.
 *
 * If the bundled `.riv` has no "Mascot" artboard — an export from before it was drawn — Rive
 * reports it through `onError` and the vector build in `MascotPlain` takes over, so the
 * character is never missing from Today. A file that predates `accessory`, `pose` or `move`
 * simply ignores them: setting a property it does not have is caught and does nothing.
 */
export function Mascot({
  mood = 'idle',
  size = 56,
  lantern = false,
  playful = false,
  accessory = null,
  pose,
  style,
}: {
  /** Reading a Bible or praying. Only the set-apart screen uses it. */
  pose?: Pose
  mood?: Mood
  /** Sunglasses or a sleeping mask, from the time of day. Not worn when she is sad. */
  accessory?: Accessory | null
  /** Width in points; height follows the 150:214 ratio. */
  size?: number
  /** The reminder-arrival signal: a lit lantern held out to the right. */
  lantern?: boolean
  /** Whether a tap plays a move. Only Today sets it. */
  playful?: boolean
  style?: StyleProp<ViewStyle>
}) {
  const [setRiveRef, riveRef] = useRive()
  const [failed, setFailed] = useState(false)
  const reduced = useCalmMotion()
  const worn = visibleAccessory(useSeasonalAccessory(accessory), mood)

  /** Sets one of the view model's enums; a file without that property is left alone. */
  const setEnum = useCallback(
    (name: string, value: string) => {
      try {
        riveRef?.setEnum(name, value)
      } catch {
        // An older export without this property.
      }
    },
    [riveRef],
  )

  useEffect(() => setEnum('mood', mood), [setEnum, mood])
  useEffect(() => setEnum('accessory', worn ?? 'none'), [setEnum, worn])
  useEffect(() => setEnum('pose', pose ?? 'none'), [setEnum, pose])

  /* Performing a move is the file's job: name it, then pull the trigger. */
  const drive = useCallback(
    (key: MoveKey) => {
      setEnum('move', key)
      try {
        riveRef?.trigger('play')
      } catch {
        // An older export without the trigger.
      }
    },
    [riveRef, setEnum],
  )

  /* Inert when the vector build has taken over, which runs its own copy of the same hook. */
  const { pressStyle, tap, pressIn, pressOut } = useMascotMoves({
    mood,
    playful,
    still: failed || reduced,
    eyesCovered: coversEyes(worn),
    drive,
  })

  /* The artboard's float and blink loops cannot be paused from here, so reduce-motion uses
   * the vector build, which holds still. */
  if (failed || reduced) {
    return (
      <MascotPlain
        mood={mood}
        size={size}
        lantern={lantern}
        playful={playful}
        accessory={accessory}
        {...(pose ? { pose } : {})}
        style={style}
      />
    )
  }

  const height = (size * ART_H) / ART_W

  /*
   * The artboard is 600×720 around a 300×427 character, so a hop, a side-step or a lean has room
   * to be drawn instead of being cropped by the view. The Rive view is therefore larger than the
   * slot the mascot occupies, and pulled back by the margin on each side — the character lands
   * exactly where and as large as the slot says.
   */
  const riveWidth = (size * 600) / 300
  const riveHeight = (size * 720) / 300

  return (
    /* Hidden from assistive technology for the same reason the vector build is. */
    <View
      style={[{ width: size, height }, style]}
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
    >
      {/* The press squish: the character gives under a finger and springs back. */}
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
        {lantern && <Lantern scale={size / ART_W} />}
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

const styles = StyleSheet.create({
  fill: { ...StyleSheet.absoluteFillObject },
})
