import { useEffect, useMemo } from 'react'
import { Modal, StyleSheet, Text, View, useWindowDimensions } from 'react-native'
import Animated, {
  Easing,
  FadeIn,
  FadeInUp,
  cancelAnimation,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withDelay,
  withSequence,
  withSpring,
  withTiming,
} from 'react-native-reanimated'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { STREAK_STARTS_AT, type Language } from '@abide/domain'
import { Flame } from './Flame'
import { Mascot } from './Mascot'
import { PrimaryButton } from './PrimaryButton'
import { Body, Numeral } from './ui'
import { celebrate } from '../lib/haptics'
import { translate } from '../lib/i18n'
import type { StreakMoment } from '../lib/streak-view'
import { fonts, theme, themedStyles } from '../lib/theme'

/**
 * The moment a devotion adds to the streak.
 *
 * The number rolls up, the flame flares and throws sparks, confetti falls, Elfie cheers and the
 * phone thuds under the thumb — all of it larger as the number is: a plain day is a flick, 14 and
 * 30 and 50 and 100 are an event, and the seventh day, when the streak is first lit, is the biggest
 * of all. Before the seventh there is no streak to roll, so the days so far fill seven pips and the
 * newest one pops. No sound.
 *
 * With reduced motion on, none of it moves: the final state is simply there, with one light
 * haptic. `docs/STREAK.md` lists which moment shows when.
 */

const PALETTE = ['#F6BC45', '#E8843C', '#A9C86A', '#D9E8A8', '#F4F2E2', '#F0A04B']
const SPARKS = 14
const ROLL_MS = 650

/** A small fixed-seed generator: the same celebration looks the same each time, and tests are stable. */
function mulberry32(seed: number) {
  let a = seed
  return () => {
    a = (a + 0x6d2b79f5) | 0
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

const COPY = {
  building: ['momentBuildingTitle', 'momentBuildingBody'],
  unlocked: ['momentUnlockedTitle', 'momentUnlockedBody'],
  streak: ['momentStreakTitle', 'momentStreakBody'],
  milestone: ['momentMilestoneTitle', 'momentMilestoneBody'],
  restored: ['momentRestoredTitle', 'momentRestoredBody'],
} as const

export function StreakMomentView({
  moment,
  language,
  onClose,
}: {
  moment: StreakMoment | null
  language: Language
  onClose: () => void
}) {
  const insets = useSafeAreaInsets()
  const f = fonts(language)
  const reduced = useReducedMotion()

  useEffect(() => {
    if (!moment) return
    return celebrate(reduced ? 0 : moment.scale)
  }, [moment, reduced])

  const text = useMemo(() => {
    if (!moment) return { title: '', body: '' }
    const t = (key: Parameters<typeof translate>[0], vars: Record<string, string | number>) =>
      translate(key, language, vars)
    const left = Math.max(0, STREAK_STARTS_AT - moment.to)
    const vars = {
      run: moment.to,
      count: moment.to,
      left,
      more: left === 1 ? 'One more day' : `${left} more days`,
      total: moment.total,
      remaining: moment.remaining,
    }
    const [title, body] = COPY[moment.kind]
    // A streak lit again, with its restores already there, says the plain thing instead.
    const bodyKey =
      moment.kind === 'unlocked' && !moment.restoresJustUnlocked ? 'momentStreakBody' : body
    return {
      title: t(title, vars),
      body: t(bodyKey, vars),
    }
  }, [moment, language])

  if (!moment) return null

  const showsStreak = moment.kind !== 'building'

  return (
    <Modal visible transparent animationType="none" statusBarTranslucent onRequestClose={onClose}>
      <Animated.View entering={FadeIn.duration(220)} style={styles.scrim}>
        {!reduced && moment.scale > 0 && <ConfettiBurst count={moment.scale * 16} />}

        <View style={[styles.column, { paddingTop: insets.top + 24, paddingBottom: insets.bottom + 24 }]}>
          <View style={styles.flameBlock}>
            <Sparks scale={moment.scale} enabled={!reduced && showsStreak} />
            <Pulse enabled={!reduced && showsStreak}>
              <Flame state={showsStreak ? 'strong' : 'low'} size={120} />
            </Pulse>
          </View>

          {showsStreak ? (
            <RollingNumber from={moment.from} to={moment.to} language={language} reduced={reduced} />
          ) : (
            <Pips filled={moment.to} reduced={reduced} />
          )}

          <Text
            style={[styles.title, { fontFamily: f.title }]}
            accessibilityRole="header"
            accessibilityLiveRegion="polite"
          >
            {text.title}
          </Text>
          <Body language={language} size={16} colour={theme.color.onInkSecondary} style={styles.body}>
            {text.body}
          </Body>

          <Animated.View {...(reduced ? {} : { entering: FadeInUp.delay(500).duration(400) })} style={styles.elfie}>
            <Mascot mood={moment.scale >= 2 ? 'celebrating' : 'pleased'} size={96} />
          </Animated.View>

          <View style={styles.actions}>
            <PrimaryButton language={language} label={translate('momentContinue', language)} glow={false} onPress={onClose} />
          </View>
        </View>
      </Animated.View>
    </Modal>
  )
}

/** The number, rolling up from the old one: the old slides away upward as the new rises into place. */
function RollingNumber({
  from,
  to,
  language,
  reduced,
}: {
  from: number
  to: number
  language: Language
  reduced: boolean
}) {
  const height = 104
  const progress = useSharedValue(reduced ? 1 : 0)

  useEffect(() => {
    if (reduced) {
      progress.value = 1
      return
    }
    progress.value = 0
    progress.value = withDelay(260, withTiming(1, { duration: ROLL_MS, easing: Easing.out(Easing.cubic) }))
    return () => cancelAnimation(progress)
  }, [from, to, reduced, progress])

  const out = useAnimatedStyle(() => ({
    opacity: 1 - progress.value,
    transform: [{ translateY: -height * progress.value }],
  }))
  const inn = useAnimatedStyle(() => ({
    opacity: progress.value,
    transform: [{ translateY: height * (1 - progress.value) }],
  }))

  return (
    <View
      style={{ height, alignSelf: 'stretch', overflow: 'hidden', alignItems: 'center', justifyContent: 'center' }}
      accessible
      accessibilityLabel={`${to}`}
    >
      <Animated.View style={[styles.rollItem, out]}>
        <Numeral language={language} size={92} colour={theme.color.flame}>
          {from}
        </Numeral>
      </Animated.View>
      <Animated.View style={[styles.rollItem, inn]}>
        <Numeral language={language} size={92} colour={theme.color.flame}>
          {to}
        </Numeral>
      </Animated.View>
    </View>
  )
}

/** Seven pips toward the streak: the days so far filled, the newest one popping in. */
function Pips({ filled, reduced }: { filled: number; reduced: boolean }) {
  return (
    <View style={styles.pips} accessible accessibilityLabel={`${filled} / ${STREAK_STARTS_AT}`}>
      {Array.from({ length: STREAK_STARTS_AT }, (_, i) => (
        <Pip key={i} on={i < filled} newest={i === filled - 1} reduced={reduced} />
      ))}
    </View>
  )
}

function Pip({ on, newest, reduced }: { on: boolean; newest: boolean; reduced: boolean }) {
  const scale = useSharedValue(newest && !reduced ? 0.2 : 1)
  useEffect(() => {
    if (newest && !reduced) scale.value = withDelay(300, withSpring(1, { damping: 7, stiffness: 160 }))
  }, [newest, reduced, scale])
  const style = useAnimatedStyle(() => ({ transform: [{ scale: scale.value }] }))
  return <Animated.View style={[styles.pip, on && styles.pipOn, style]} />
}

/** The flame swelling and settling as the number lands. */
function Pulse({ enabled, children }: { enabled: boolean; children: React.ReactNode }) {
  const scale = useSharedValue(1)
  useEffect(() => {
    if (!enabled) return
    scale.value = withDelay(
      260,
      withSequence(withTiming(1.28, { duration: 220, easing: Easing.out(Easing.quad) }), withSpring(1, { damping: 6 })),
    )
  }, [enabled, scale])
  const style = useAnimatedStyle(() => ({ transform: [{ scale: scale.value }] }))
  return <Animated.View style={style}>{children}</Animated.View>
}

/** Sparks thrown outward from the flame and fading as they go. */
function Sparks({ scale, enabled }: { scale: number; enabled: boolean }) {
  if (!enabled) return null
  const reach = 70 + scale * 22
  return (
    <View style={styles.sparks} pointerEvents="none">
      {Array.from({ length: SPARKS }, (_, i) => (
        <Spark key={i} angle={(2 * Math.PI * i) / SPARKS} reach={reach + (i % 3) * 14} colour={PALETTE[i % PALETTE.length]!} />
      ))}
    </View>
  )
}

function Spark({ angle, reach, colour }: { angle: number; reach: number; colour: string }) {
  const p = useSharedValue(0)
  useEffect(() => {
    p.value = withDelay(260, withTiming(1, { duration: 760, easing: Easing.out(Easing.cubic) }))
  }, [p])
  const style = useAnimatedStyle(() => ({
    opacity: 1 - p.value,
    transform: [
      { translateX: Math.cos(angle) * reach * p.value },
      { translateY: Math.sin(angle) * reach * p.value },
      { scale: 1 - 0.6 * p.value },
    ],
  }))
  return <Animated.View style={[styles.spark, { backgroundColor: colour }, style]} />
}

/** Confetti falling from above the screen, swaying as it goes. */
function ConfettiBurst({ count }: { count: number }) {
  const { width, height } = useWindowDimensions()
  const pieces = useMemo(() => {
    const rand = mulberry32(count * 7919)
    return Array.from({ length: count }, (_, i) => ({
      x: rand() * width,
      size: 6 + rand() * 8,
      sway: 14 + rand() * 30,
      turns: (rand() - 0.5) * 6,
      delay: rand() * 600,
      ms: 1700 + rand() * 1500,
      square: rand() > 0.5,
      colour: PALETTE[i % PALETTE.length]!,
    }))
  }, [count, width])

  return (
    <View style={StyleSheet.absoluteFill} pointerEvents="none" importantForAccessibility="no-hide-descendants">
      {pieces.map((piece, i) => (
        <Piece key={i} {...piece} fall={height + 60} />
      ))}
    </View>
  )
}

function Piece({
  x,
  size,
  sway,
  turns,
  delay,
  ms,
  square,
  colour,
  fall,
}: {
  x: number
  size: number
  sway: number
  turns: number
  delay: number
  ms: number
  square: boolean
  colour: string
  fall: number
}) {
  const p = useSharedValue(0)
  useEffect(() => {
    p.value = withDelay(delay, withTiming(1, { duration: ms, easing: Easing.in(Easing.quad) }))
    return () => cancelAnimation(p)
  }, [delay, ms, p])
  const style = useAnimatedStyle(() => ({
    opacity: p.value > 0.85 ? (1 - p.value) / 0.15 : 1,
    transform: [
      { translateY: -30 + fall * p.value },
      { translateX: Math.sin(p.value * Math.PI * 3) * sway },
      { rotate: `${turns * 360 * p.value}deg` },
    ],
  }))
  return (
    <Animated.View
      style={[
        styles.piece,
        { left: x, width: size, height: square ? size : size * 1.6, borderRadius: square ? 2 : size / 2, backgroundColor: colour },
        style,
      ]}
    />
  )
}

const styles = themedStyles(() => StyleSheet.create({
  scrim: { flex: 1, backgroundColor: 'rgba(5,8,2,.985)', alignItems: 'center' },
  column: { flex: 1, width: '100%', maxWidth: 520, alignItems: 'center', paddingHorizontal: 28 },
  flameBlock: { height: 150, alignItems: 'center', justifyContent: 'flex-end', marginTop: 8 },
  sparks: { position: 'absolute', bottom: 40, alignItems: 'center', justifyContent: 'center' },
  spark: { position: 'absolute', width: 8, height: 8, borderRadius: 4 },
  rollItem: { position: 'absolute', alignItems: 'center', justifyContent: 'center' },
  title: { fontSize: 28, lineHeight: 34, color: theme.color.onInk, textAlign: 'center', marginTop: 4 },
  body: { textAlign: 'center', marginTop: 10 },
  /*
   * Elfie sits in the middle of whatever room is left between the words and the button, not a fixed
   * distance under them: with a one-line message that fixed distance put her up against the text,
   * and her float lifted her over it. The gap is a minimum, so a taller message pushes her down.
   */
  elfie: { flex: 1, alignSelf: 'stretch', alignItems: 'center', justifyContent: 'center', marginTop: 24, minHeight: 150 },
  actions: { marginTop: 12, alignSelf: 'stretch' },
  pips: { flexDirection: 'row', gap: 10, height: 104, alignItems: 'center', justifyContent: 'center' },
  pip: { width: 22, height: 22, borderRadius: 11, backgroundColor: 'rgba(255,255,255,.14)' },
  pipOn: { backgroundColor: theme.color.flame },
  piece: { position: 'absolute', top: 0 },
}))
