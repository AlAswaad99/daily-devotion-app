import { useEffect, useState } from 'react'
import { StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native'
import Animated, {
  Easing,
  type SharedValue,
  cancelAnimation,
  useAnimatedProps,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withDelay,
  withRepeat,
  withSequence,
  withTiming,
} from 'react-native-reanimated'
import Svg, {
  Defs,
  Ellipse,
  G,
  LinearGradient,
  Path,
  Rect,
  RadialGradient,
  Stop,
} from 'react-native-svg'
import { theme } from '../lib/theme'
import { useAudit } from '../lib/audit'
import { MOVES, type MoveKey, type Mood } from '../lib/mascot-move-data'
import { useMascotMoves } from '../lib/mascot-moves'
import { coversEyes, visibleAccessory, type Accessory, type Pose } from '../lib/mascot-accessory'
import { useSeasonalAccessory } from '../lib/use-seasonal-accessory'

export type { Mood, MoveKey }

/**
 * The mascot: a ribbon bookmark with a face, from the v3 design.
 *
 * The moves are transforms only — translate, scale, rotate — which is what lets them
 * run on Reanimated's UI thread. Nothing here animates layout, so nothing here can
 * make the rest of Today stutter while it plays.
 *
 * The character is drawn as vector rather than as views because its silhouette is a
 * rectangle with a V cut out of the bottom, and that notch has to be *transparent* —
 * the sky shows through it. React Native has no clip-path and no mask, so an opaque
 * wedge in the background colour would work on exactly one background and this one
 * appears over four different skies.
 *
 * Three nested layers, as in the design: an idle float on the outside, a move in the
 * middle, and a press squish on the inside. They compose rather than interrupting each
 * other, so a tap mid-float does not snap the character back to centre first.
 */

/**
 * The design's own canvas. Every coordinate below is read straight off it, so the
 * character scales by changing one number rather than by re-deriving the face.
 */
export const ART_W = 150
export const ART_H = 214

/** The ribbon outline: rounded shoulders, straight sides, a V cut up from the bottom. */
const RIBBON =
  'M0,21 C0,9.4 9.4,0 21,0 L129,0 C140.6,0 150,9.4 150,21 L150,206.5 C150,211.2 147.9,212.6 143.6,210.35 L75,179.25 L6.4,210.35 C2.1,212.6 0,211.2 0,206.5 Z'

/** Where the pupils sit in the whites: nudged toward the middle, as the artwork has them. */
const PUPIL_L = 48.65
const PUPIL_R = 101.35
const PUPIL_Y = 79.95
const DEFAULT_W = 56

const AnimatedEllipse = Animated.createAnimatedComponent(Ellipse)

/* ------------------------------------------------------------ accessories ---- */

/**
 * What Elfie wears over her eyes, as shapes for any `Svg` on the 150×214 grid — the vector face
 * draws it inside its own canvas, and the Rive build lays it over the Rive view.
 *
 * Sunglasses: cat-eye lenses in rose-gold rims, with a bridge and a short arm to each side. A mask: a night-blue
 * sleeping mask over both eyes with a notch for the nose and a pair of sleepy eyes printed on it.
 * Both are flat fills and one stroke colour, like the rest of her, and both end above the mouth.
 */
export function AccessoryShapes({ kind }: { kind: Accessory }) {
  if (kind === 'sunglasses') {
    /*
     * Cat-eye: the outer corner flicks up, the lens sweeps down to the nose, and the rim is rose gold
     * around lenses that run from plum at the top to rose at the bottom. The right lens is the left
     * one mirrored across the centre line (x → 150 − x), so the two cannot disagree.
     */
    const LENS =
      'M14,58 C30,54 52,56 70,64 C74,76 72,92 62,98 C48,106 26,102 20,90 C16,80 12,66 14,58 Z'
    const LENS_R =
      'M136,58 C120,54 98,56 80,64 C76,76 78,92 88,98 C102,106 124,102 130,90 C134,80 138,66 136,58 Z'
    return (
      <G>
        <Defs>
          <LinearGradient id="lensTint" x1="0" y1="0" x2="0" y2="1">
            <Stop offset="0" stopColor="#6B2554" />
            <Stop offset="1" stopColor="#B84A78" />
          </LinearGradient>
        </Defs>
        {/* Arms and bridge in the rim's gold. */}
        <Path d="M16,60 L3,56 M134,60 L147,56" stroke="#E8B4A0" strokeWidth="3.6" strokeLinecap="round" />
        <Path d="M70,64 Q75,57 80,64" stroke="#E8B4A0" strokeWidth="3.6" strokeLinecap="round" fill="none" />
        <Path d={LENS} fill="url(#lensTint)" stroke="#E8B4A0" strokeWidth="3.2" strokeLinejoin="round" />
        <Path d={LENS_R} fill="url(#lensTint)" stroke="#E8B4A0" strokeWidth="3.2" strokeLinejoin="round" />
        {/* The glint along the top of each lens. */}
        <Path
          d="M27,63 C34,60 44,60 54,64 M123,63 C116,60 106,60 96,64"
          stroke="#FFFFFF"
          strokeOpacity="0.45"
          strokeWidth="3"
          strokeLinecap="round"
          fill="none"
        />
      </G>
    )
  }
  if (kind === 'daisy') {
    /* A crown of daisies along the top edge: yellow petals round a brown heart, with a leaf either side. */
    const flower = (cx: number, cy: number, r: number) => (
      <G key={`${cx}-${cy}`}>
        {Array.from({ length: 9 }, (_, i) => {
          const a = (2 * Math.PI * i) / 9
          return (
            <Ellipse
              key={i}
              cx={cx + Math.cos(a) * r * 0.62}
              cy={cy + Math.sin(a) * r * 0.62}
              rx={r * 0.36}
              ry={r * 0.36}
              fill="#FFC828"
            />
          )
        })}
        <Ellipse cx={cx} cy={cy} rx={r * 0.38} ry={r * 0.38} fill="#6E3C14" />
      </G>
    )
    return (
      <G>
        <Path d="M40,18 C30,22 22,30 18,34 C30,34 38,30 44,22 Z" fill="#3C8C3C" />
        <Path d="M110,18 C120,22 128,30 132,34 C120,34 112,30 106,22 Z" fill="#3C8C3C" />
        {flower(32, 14, 13)}
        {flower(118, 14, 13)}
        {flower(75, 10, 15)}
      </G>
    )
  }
  if (kind === 'shamma') {
    /* The white cotton shamma across her lower ribbon, with its woven red, yellow and green border. */
    return (
      <G>
        <Path d="M0,146 L150,132 L150,160 L0,174 Z" fill="#FCFAF0" />
        <Path d="M0,166 L150,152 L150,157 L0,171 Z" fill="#2E9B46" />
        <Path d="M0,161 L150,147 L150,152 L0,166 Z" fill="#F4C21F" />
        <Path d="M0,156 L150,142 L150,147 L0,161 Z" fill="#D7262A" />
      </G>
    )
  }
  if (kind === 'halo') {
    /* A gold ring held just over the top of her head, a lighter ring inside it. */
    return (
      <G>
        <Ellipse cx="75" cy="13" rx="38" ry="8" fill="none" stroke="#FFD65A" strokeWidth="4.5" />
        <Ellipse cx="75" cy="13" rx="34" ry="5.4" fill="none" stroke="#FFF0B4" strokeWidth="1.6" />
      </G>
    )
  }
  return (
    <G>
      <Path d="M10,76 L0,74 M140,76 L150,74" stroke="#2C3560" strokeWidth="4" strokeLinecap="round" />
      <Path
        d="M10,76 C10,62 22,56 36,56 L62,56 C70,56 72,64 75,64 C78,64 80,56 88,56 L114,56 C128,56 140,62 140,76 C140,93 128,103 112,103 L90,103 C82,103 79,96 75,96 C71,96 68,103 60,103 L38,103 C22,103 10,93 10,76 Z"
        fill="#35406B"
      />
      <Path d="M28,82 Q46,92 64,82 M86,82 Q104,92 122,82" stroke="#9AA7DB" strokeWidth="3" strokeLinecap="round" fill="none" />
    </G>
  )
}

/**
 * Elfie reading, or praying, as shapes for any `Svg` on the 150×214 grid.
 *
 * Reading: an open Bible held in front of her, a hand at each side of it. Praying: her eyes shut
 * (the lids are the body's own colour, with a soft curve for each closed eye) and two hands
 * pressed together at her chest. Like the accessories, these are laid over the character, so they
 * work the same on the vector and the Rive builds.
 */
export function PoseShapes({ kind }: { kind: Pose }) {
  if (kind === 'reading') {
    return (
      <G>
        {/* The cover showing under the pages, then the pages, the spine, and a few lines of text. */}
        <Path d="M24,146 L24,184 C40,178 60,178 75,184 C90,178 110,178 126,184 L126,146 Z" fill="#5B2A14" />
        <Path
          d="M75,146 C60,139 40,139 27,145 L27,180 C40,174 60,174 75,180 C90,174 110,174 123,180 L123,145 C110,139 90,139 75,146 Z"
          fill="#FFF8EE"
          stroke="#3A2218"
          strokeWidth="2.5"
          strokeLinejoin="round"
        />
        <Path d="M75,146 L75,180" stroke="#3A2218" strokeWidth="2.2" />
        <Path
          d="M36,152 C46,150 56,150 67,153 M36,160 C46,158 56,158 67,161 M36,168 C46,166 56,166 67,169 M83,153 C94,150 104,150 114,152 M83,161 C94,158 104,158 114,160 M83,169 C94,166 104,166 114,168"
          stroke="#B9A58C"
          strokeWidth="2"
          strokeLinecap="round"
          fill="none"
        />
        {/* Her hands at the two lower corners. */}
        <Ellipse cx="25" cy="178" rx="9" ry="8" fill="#FFE2C4" stroke="#E0AE82" strokeWidth="1.8" />
        <Ellipse cx="125" cy="178" rx="9" ry="8" fill="#FFE2C4" stroke="#E0AE82" strokeWidth="1.8" />
      </G>
    )
  }
  return (
    <G>
      {/* Eyes shut: the lids cover the whites, a soft curve for each. */}
      {/* Each lid is the body's own colour where it sits on the diagonal gradient. */}
      <Ellipse cx="46.15" cy="79.95" rx="23" ry="23" fill="#D7262A" />
      <Ellipse cx="103.85" cy="79.95" rx="23" ry="23" fill="#D42327" />
      <Path
        d="M30,80 Q46,92 62,80 M88,80 Q104,92 120,80"
        stroke="#3A2218"
        strokeWidth="4.5"
        strokeLinecap="round"
        fill="none"
      />
      {/*
        * Hands together, large enough to read as hands: two tall palms, each leaning in so the
        * fingertips meet at the top and the wrists spread apart below. The Rive file's hands are the
        * same two ovals at twice this size on its own grid.
        */}
      <Ellipse cx="67" cy="165" rx="11.5" ry="27" fill="#FFE2C4" stroke="#E0AE82" strokeWidth="1.8" rotation="12" origin="67,165" />
      <Ellipse cx="83" cy="165" rx="11.5" ry="27" fill="#FFE2C4" stroke="#E0AE82" strokeWidth="1.8" rotation="-12" origin="83,165" />
    </G>
  )
}

/* --------------------------------------------------------------- mascot ---- */

export function Mascot({
  mood = 'idle',
  size = DEFAULT_W,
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
  /** Width in points. Height follows the design's 150:222 ratio. */
  size?: number
  /** The reminder-arrival signal: a lit lantern held out to the right. */
  lantern?: boolean
  /**
   * Whether idle moves fire on their own and taps play one.
   *
   * Only Today sets this. The design's own rule is the same: the character performs
   * where it lives, and stands still where it is a decoration (Welcome, the
   * notification preview, the celebration, which has a loop of its own).
   */
  playful?: boolean
  style?: StyleProp<ViewStyle>
}) {
  /* Idle layer. */
  const bob = useSharedValue(0)
  const lean = useSharedValue(0)
  const swell = useSharedValue(1)
  const lid = useSharedValue(1)

  /*
   * Respect the system setting.
   *
   * "Reduce motion" is not a preference about whimsy — for some people looping
   * movement causes nausea, and a devotional app is the last place to insist on it.
   * The mascot still appears and still changes with mood; it simply holds still.
   */
  const reduced = useReducedMotion()

  /*
   * Audit mode (dev only): hold still for 800ms after mount, then start and flash a
   * marker for one frame, so a screen recording can be sliced at known times.
   */
  const audit = useAudit()
  const [armed, setArmed] = useState(!audit.play)
  const [marker, setMarker] = useState(false)
  useEffect(() => {
    if (!audit.play) return
    const timer = setTimeout(() => {
      setArmed(true)
      setMarker(true)
      setTimeout(() => setMarker(false), 150)
      /* A named move, so a recording can be sliced against that move's own keyframes. */
      if (audit.move && audit.move in MOVES) play(audit.move as MoveKey)
    }, 800)
    return () => clearTimeout(timer)
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [audit.play, audit.move])

  const still = reduced || !armed
  const worn = visibleAccessory(useSeasonalAccessory(accessory), mood)

  /* The move, press and tap layers are shared with the Rive build (`lib/mascot-moves`). */
  const { moveStyle, pressStyle, winkLid, play, tap, pressIn, pressOut } = useMascotMoves({
    mood,
    playful,
    still,
    loopCelebration: true,
    eyesCovered: coversEyes(worn),
  })

  /* -------- idle -------- */
  useEffect(() => {
    cancelAnimation(bob)
    cancelAnimation(lean)
    cancelAnimation(swell)
    cancelAnimation(lid)

    if (still) {
      bob.value = 0
      lean.value = mood === 'sad' ? 0 : -3
      swell.value = 1
      lid.value = 1
      return
    }

    /*
     * The blink runs under every mood except the sad one, where the eyes stay open
     * and the face is doing enough already.
     */
    lid.value =
      mood === 'sad'
        ? 1
        : withRepeat(
            withSequence(
              withDelay(4400, withTiming(0.1, { duration: 90 })),
              withTiming(1, { duration: 110 }),
            ),
            -1,
          )

    if (mood === 'sad') {
      /*
       * `mascotSad`: a slow rock that also sinks, 5.5s. Downcast rather than droopy —
       * the streak is recoverable and the repair offer is one screen away.
       */
      lean.value = withRepeat(
        withSequence(
          withTiming(2.5, { duration: 2750, easing: Easing.inOut(Easing.sin) }),
          withTiming(-2.5, { duration: 2750, easing: Easing.inOut(Easing.sin) }),
        ),
        -1,
      )
      bob.value = withRepeat(
        withSequence(
          withTiming(5, { duration: 2750, easing: Easing.inOut(Easing.sin) }),
          withTiming(0, { duration: 2750, easing: Easing.inOut(Easing.sin) }),
        ),
        -1,
      )
      swell.value = withTiming(1, { duration: 400 })
      return
    }

    if (mood === 'celebrating') {
      /*
       * `mDouble` on a loop — the one place a repeating celebration is right. This
       * screen exists only to mark a finished series and is left on purpose, so the
       * loop has somewhere to stop.
       */
      lean.value = withTiming(0, { duration: 200 })
      swell.value = withTiming(1, { duration: 200 })
      bob.value = withTiming(0, { duration: 200 })
      return
    }

    /*
     * `floatY`: 0 → -10px and back over 4.5s, with a constant -3° lean. Every mood
     * that is not sad or celebrating floats; the lean is what stops it reading as a
     * lift rather than as a hover.
     */
    lean.value = withTiming(-3, { duration: 400 })
    swell.value = withTiming(mood === 'pleased' ? 1 : 1, { duration: 300 })
    bob.value = withRepeat(
      withSequence(
        withTiming(-10, { duration: 2250, easing: Easing.inOut(Easing.sin) }),
        withTiming(0, { duration: 2250, easing: Easing.inOut(Easing.sin) }),
      ),
      -1,
    )
  }, [mood, still, bob, lean, swell, lid])

  const idleStyle = useAnimatedStyle(() => ({
    transform: [{ translateY: bob.value }, { rotate: `${lean.value}deg` }, { scale: swell.value }],
  }))

  const height = (size * ART_H) / ART_W

  return (
    /*
     * Hidden from assistive technology. It carries no information a member needs —
     * the mood restates the streak and the completion state, both of which are
     * already spoken elsewhere on this screen — so announcing it would be one more
     * thing to swipe past on the way to the devotion.
     */
    <View
      style={[{ width: size, height }, styles.slot, style]}
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      pointerEvents={playful ? 'auto' : 'none'}
      onStartShouldSetResponder={playful ? () => true : undefined}
      onResponderGrant={playful ? pressIn : undefined}
      onResponderRelease={
        playful
          ? () => {
              pressOut()
              tap()
            }
          : undefined
      }
      onResponderTerminate={playful ? pressOut : undefined}
    >
      <View style={styles.layer}>
        <Animated.View style={[styles.layer, idleStyle]}>
          <Animated.View style={[styles.layer, moveStyle]}>
            <Animated.View style={[styles.layer, pressStyle]}>
              <Face
                mood={mood}
                width={size}
                height={height}
                lid={lid}
                winkLid={winkLid}
                lantern={lantern}
                accessory={worn}
                {...(pose ? { pose } : {})}
              />
            </Animated.View>
          </Animated.View>
        </Animated.View>
      </View>
      {marker && <View style={styles.marker} />}
    </View>
  )
}

function Face({
  mood,
  width,
  height,
  lid,
  winkLid,
  lantern,
  accessory,
  pose,
}: {
  pose?: Pose
  mood: Mood
  width: number
  height: number
  lid: SharedValue<number>
  winkLid: SharedValue<number>
  lantern: boolean
  accessory: Accessory | null
}) {
  /* The pupil squashes vertically about its own centre, which is what a blink looks like. */
  const pupilProps = useAnimatedProps(() => ({ ry: 12 * lid.value }))
  const whiteProps = useAnimatedProps(() => ({ ry: 21 * Math.max(lid.value, 0.07) }))
  const glintProps = useAnimatedProps(() => ({ ry: 3.5 * lid.value }))
  /* The wink lid drops from the top of the eye rather than closing about its middle. */
  const winkProps = useAnimatedProps(() => ({
    ry: 21 * winkLid.value,
    cy: 58.95 + 21 * winkLid.value,
  }))

  return (
    <View style={{ width, height }}>
      <Svg width={width} height={height} viewBox={`0 0 ${ART_W} ${ART_H}`}>
        <Defs>
          <LinearGradient id="body" x1="0" y1="0" x2="1" y2="1">
            <Stop offset="0" stopColor={theme.gradient.mascot[0]} />
            <Stop offset="0.55" stopColor={theme.gradient.mascot[1]} />
            <Stop offset="1" stopColor={theme.gradient.mascot[2]} />
          </LinearGradient>
          <LinearGradient id="lanternArm" x1="0" y1="0" x2="1" y2="0">
            <Stop offset="0" stopColor="#A8161B" />
            <Stop offset="1" stopColor="#D42327" />
          </LinearGradient>
          <RadialGradient id="lanternGlass" cx="0.5" cy="0.58" r="0.75">
            <Stop offset="0" stopColor="#FBE8B8" />
            <Stop offset="0.38" stopColor="#F6BC45" />
            <Stop offset="0.78" stopColor="#E8843C" />
            <Stop offset="1" stopColor="#C05A16" />
          </RadialGradient>
          <RadialGradient id="cast" cx="0.5" cy="0.5" r="0.5">
            <Stop offset="0" stopColor="#000000" stopOpacity="0.4" />
            <Stop offset="0.6" stopColor="#000000" stopOpacity="0.16" />
            <Stop offset="1" stopColor="#000000" stopOpacity="0" />
          </RadialGradient>
        </Defs>

        {/*
          * The cast shadow, as a soft ellipse under the character.
          *
          * The design uses `drop-shadow(0 18px 18px rgba(0,0,0,.4))`, which follows the
          * silhouette. React Native has no such filter, and a view shadow would trace
          * the bounding box rather than the ribbon — a rectangle behind a shape with a
          * notch cut out of it. A grounded ellipse is the vector equivalent and is what
          * the eye reads as weight anyway.
          */}
        <Ellipse cx="75" cy="207" rx="68" ry="22" fill="url(#cast)" />

        {/*
          * The ribbon, as the Rive artboard draws it: rounded shoulders, straight sides and
          * a V notched up from the bottom. The darker copy behind it, nudged down and left,
          * is the thickness of the leather.
          */}
        <Path d={RIBBON} fill="#A8161B" transform="translate(-2.5 2.5)" />
        <Path d={RIBBON} fill="url(#body)" />

        {/* The stitching, an inset dashed line that follows the outline. */}
        <Path
          d="M12,21.25 A9,9 0 0 1 21,12.25 L129,12.25 A9,9 0 0 1 138,21.25 L138,190.75 L75,166.05 L12,190.75 Z"
          stroke="#A8161B"
          strokeWidth="1.7"
          strokeLinecap="round"
          strokeLinejoin="round"
          strokeDasharray="5 3.6"
          fill="none"
        />

        {mood === 'sad' && (
          <>
            <Rect
              x="33"
              y="46"
              width="26"
              height="5"
              rx="2.5"
              fill={theme.mascotInk}
              transform="rotate(-14 46 48.5)"
            />
            <Rect
              x="91"
              y="46"
              width="26"
              height="5"
              rx="2.5"
              fill={theme.mascotInk}
              transform="rotate(14 104 48.5)"
            />
          </>
        )}

        <AnimatedEllipse cx="46.15" cy="79.95" rx="21" animatedProps={whiteProps} fill="#FFF8EE" />
        <AnimatedEllipse cx="103.85" cy="79.95" rx="21" animatedProps={whiteProps} fill="#FFF8EE" />
        <AnimatedEllipse cx={PUPIL_L} cy={PUPIL_Y} rx="12" animatedProps={pupilProps} fill="#5B2A14" />
        <AnimatedEllipse cx={PUPIL_R} cy={PUPIL_Y} rx="12" animatedProps={pupilProps} fill="#5B2A14" />
        <AnimatedEllipse cx={PUPIL_L + 2.5} cy={PUPIL_Y - 4} rx="3.5" animatedProps={glintProps} fill="#ffffff" />
        <AnimatedEllipse cx={PUPIL_R + 2.5} cy={PUPIL_Y - 4} rx="3.5" animatedProps={glintProps} fill="#ffffff" />

        {/* The wink lid, in the body's own colour so it reads as the face closing. */}
        <AnimatedEllipse cx="103.85" rx="22" animatedProps={winkProps} fill="#D42327" />

        {accessory && <AccessoryShapes kind={accessory} />}

        {mood === 'idle' && (
          <Path
            d="M54.5,111.25 C60,133.75 90,133.75 95.5,111.25"
            stroke="#3A2218"
            strokeWidth="5"
            strokeLinecap="round"
            fill="none"
          />
        )}

        {(mood === 'pleased' || mood === 'celebrating') && (
          <>
            <Path d="M56,109.75 L94,109.75 C94,138.75 56,138.75 56,109.75 Z" fill="#3A2218" />
            <Ellipse cx="75" cy="127.5" rx="10" ry="5.5" fill="#E2574C" />
          </>
        )}

        {mood === 'waiting' && (
          <Path
            d="M63,118.75 C68,127.75 82,127.75 87,118.75"
            stroke="#3A2218"
            strokeWidth="4.5"
            strokeLinecap="round"
            fill="none"
          />
        )}

        {mood === 'sad' && (
          <>
            <Path
              d="M60,129.75 C66,115.75 84,115.75 90,129.75"
              stroke="#3A2218"
              strokeWidth="5"
              strokeLinecap="round"
              fill="none"
            />
            <Ellipse cx="41" cy="103" rx="4.5" ry="6.5" fill="#9CCBE8" />
          </>
        )}

        {pose && <PoseShapes kind={pose} />}
      </Svg>

      {lantern && <Lantern scale={width / ART_W} />}
    </View>
  )
}

/**
 * The reminder-arrival signal: a lit lantern, held out on the character's right.
 *
 * Drawn as views rather than inside the SVG because its glow is a shadow, and a shadow
 * on an SVG element is not a thing React Native offers. The geometry is the design's,
 * scaled with the character.
 */
export function Lantern({ scale }: { scale: number }) {
  const flick = useSharedValue(0)
  const enter = useSharedValue(0)
  const reduced = useReducedMotion()

  useEffect(() => {
    enter.value = reduced ? 1 : withTiming(1, { duration: 600, easing: Easing.out(Easing.quad) })
    flick.value = reduced
      ? 0
      : withRepeat(
          withSequence(
            withTiming(1, { duration: 650, easing: Easing.inOut(Easing.sin) }),
            withTiming(0, { duration: 650, easing: Easing.inOut(Easing.sin) }),
          ),
          -1,
        )
  }, [reduced, enter, flick])

  const wrap = useAnimatedStyle(() => ({
    opacity: enter.value,
    transform: [{ translateY: 14 * (1 - enter.value) }],
  }))

  /* `lanternFlick`: opacity 1 → .82 and a slight squash, 1.3s. */
  const glass = useAnimatedStyle(() => ({
    opacity: 1 - 0.18 * flick.value,
    transform: [{ scaleX: 1 + 0.06 * flick.value }, { scaleY: 1 - 0.05 * flick.value }],
  }))

  const s = (n: number) => n * scale

  return (
    <Animated.View
      style={[
        styles.lantern,
        { right: -s(30), bottom: s(48), width: s(36), height: s(62) },
        wrap,
      ]}
      pointerEvents="none"
    >
      {/* The arm reaching out of the body. */}
      <View
        style={[
          styles.lanternArm,
          { left: -s(16), top: s(28), width: s(24), height: s(9), borderRadius: s(5) },
        ]}
      />
      {/* Handle, cap, glass, base. */}
      <View
        style={[
          styles.lanternHandle,
          {
            left: s(12), top: 0, width: s(12), height: s(11),
            borderWidth: s(2.5), borderBottomWidth: 0,
            borderTopLeftRadius: s(7), borderTopRightRadius: s(7),
          },
        ]}
      />
      <View
        style={[
          styles.lanternMetal,
          { left: s(5), top: s(10), width: s(26), height: s(6), borderRadius: s(2) },
        ]}
      />
      <Animated.View
        style={[
          styles.lanternGlass,
          {
            left: s(7), top: s(15), width: s(22), height: s(30), borderRadius: s(5),
            shadowRadius: s(20), elevation: 12,
          },
          glass,
        ]}
      />
      <View
        style={[
          styles.lanternMetal,
          { left: s(4), top: s(45), width: s(28), height: s(6), borderRadius: s(2) },
        ]}
      />
    </Animated.View>
  )
}

const styles = StyleSheet.create({
  slot: { alignItems: 'center', justifyContent: 'center' },
  layer: { alignItems: 'center', justifyContent: 'center' },
  marker: { position: 'absolute', top: 0, left: 0, width: 16, height: 16, backgroundColor: '#000' },

  lantern: { position: 'absolute' },
  lanternArm: { position: 'absolute', backgroundColor: '#A8161B' },
  lanternHandle: { position: 'absolute', borderColor: '#4a3a1e' },
  lanternMetal: { position: 'absolute', backgroundColor: '#4a3a1e' },
  lanternGlass: {
    position: 'absolute',
    backgroundColor: '#F6BC45',
    shadowColor: '#F6BC45',
    shadowOpacity: 0.55,
    shadowOffset: { width: 0, height: 0 },
  },
})
