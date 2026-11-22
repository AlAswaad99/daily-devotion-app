import { useRef, useState } from 'react'
import {
  Modal, Pressable, ScrollView, StyleSheet, Text, View, useWindowDimensions,
  type LayoutChangeEvent, type NativeScrollEvent, type NativeSyntheticEvent,
} from 'react-native'
import { LinearGradient } from 'expo-linear-gradient'
import Animated, { FadeInDown } from 'react-native-reanimated'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import type { Language } from '@abide/domain'
import { Mascot } from './Mascot'
import { PrimaryButton } from './PrimaryButton'
import { translate, type StringKey } from '../lib/i18n'
import type { Pose } from '../lib/mascot-accessory'
import { useMetrics } from '../lib/responsive'
import { fonts, theme, themedStyles } from '../lib/theme'
import type { Mood } from './MascotPlain'

/**
 * A short walk through the app, led by Elfie: who she is, how a day goes, what the streak is for,
 * and where the Bible, notes and prayer are. Four screens, a swipe or a button apart.
 *
 * It is offered once, before the account is set up, and can always be skipped — "Skip" is on every
 * screen, because someone who has used a devotion app before should not be made to sit through
 * one. It can be played again from Settings. Skipping and finishing are the same to the caller:
 * the tour has been seen either way.
 */
interface Slide {
  title: StringKey
  body: StringKey
  mood: Mood
  pose?: Pose
}

const SLIDES: readonly Slide[] = [
  { title: 'tour1Title', body: 'tour1Body', mood: 'pleased' },
  { title: 'tour2Title', body: 'tour2Body', mood: 'idle', pose: 'reading' },
  { title: 'tour3Title', body: 'tour3Body', mood: 'celebrating' },
  { title: 'tour4Title', body: 'tour4Body', mood: 'idle', pose: 'praying' },
]

export const TOUR_LENGTH = SLIDES.length

/** Elfie is taller than she is wide, and her moves and float need room beyond her own height. */
const ELFIE_ASPECT = 214 / 150
const ELFIE_MIN = 110
const ELFIE_MAX = 210

export function ElfieTour({
  visible,
  language,
  onClose,
}: {
  visible: boolean
  language: Language
  /** Called for both Skip and the last screen's button. */
  onClose: () => void
}) {
  const insets = useSafeAreaInsets()
  const { width } = useWindowDimensions()
  const { compact } = useMetrics()
  const f = fonts(language)
  const pager = useRef<ScrollView>(null)
  const [index, setIndex] = useState(0)
  /** The height of the space she has, which sizes her: a tall phone gets a larger Elfie, a short one a smaller. */
  const [room, setRoom] = useState(0)
  const slide = SLIDES[index]!
  const last = index === SLIDES.length - 1
  const t = (key: StringKey) => translate(key, language)
  /* The pager is as wide as the content column, which is the window up to the same cap. */
  const page = Math.min(width, 560)

  const go = (to: number) => {
    const next = Math.max(0, Math.min(SLIDES.length - 1, to))
    pager.current?.scrollTo({ x: next * page, animated: true })
    setIndex(next)
  }

  const onSettle = (event: NativeSyntheticEvent<NativeScrollEvent>) => {
    setIndex(Math.round(event.nativeEvent.contentOffset.x / page))
  }

  const onElfieRoom = (event: LayoutChangeEvent) => setRoom(Math.round(event.nativeEvent.layout.height))
  const elfieSize =
    room > 0
      ? Math.max(ELFIE_MIN, Math.min(ELFIE_MAX, Math.floor(room / (ELFIE_ASPECT * 1.25))))
      : compact ? 120 : 160

  const close = () => {
    setIndex(0)
    pager.current?.scrollTo({ x: 0, animated: false })
    onClose()
  }

  return (
    <Modal
      visible={visible}
      animationType="fade"
      statusBarTranslucent
      navigationBarTranslucent
      onRequestClose={close}
    >
      <View style={styles.screen}>
        <LinearGradient colors={theme.gradient.inkWelcome} style={StyleSheet.absoluteFill} />

        <View style={[styles.column, { paddingTop: insets.top + 8, paddingBottom: insets.bottom + 24 }]}>
          <View style={styles.top}>
            <Text style={[styles.counter, { fontFamily: f.label }]}>
              {index + 1} / {SLIDES.length}
            </Text>
            <Pressable accessibilityRole="button" hitSlop={10} onPress={close}>
              <Text style={[styles.skip, { fontFamily: f.label }]}>{t('tourSkip')}</Text>
            </Pressable>
          </View>

          {/*
            * One Elfie above the pager, so she changes pose rather than being replaced. She has all
            * the room between the counter and the words, and sits in the middle of it: the words,
            * the dots and the button stay at the bottom, so nothing she does can reach them.
            */}
          <View style={styles.elfie} onLayout={onElfieRoom}>
            <Mascot
              mood={slide.mood}
              size={elfieSize}
              {...(slide.pose ? { pose: slide.pose } : {})}
            />
          </View>

          <ScrollView
            ref={pager}
            horizontal
            pagingEnabled
            showsHorizontalScrollIndicator={false}
            onMomentumScrollEnd={onSettle}
            style={styles.pager}
            contentContainerStyle={{ width: page * SLIDES.length }}
          >
            {SLIDES.map((s, i) => (
              <View key={s.title} style={[styles.page, { width: page }]}>
                {i === index && (
                  <Animated.View entering={FadeInDown.duration(320)} style={styles.message}>
                    <Text style={[styles.title, { fontFamily: f.title }]} accessibilityRole="header">
                      {t(s.title)}
                    </Text>
                    <Text style={[styles.body, { fontFamily: f.body }]}>{t(s.body)}</Text>
                  </Animated.View>
                )}
              </View>
            ))}
          </ScrollView>

          <View style={styles.dots}>
            {SLIDES.map((s, i) => (
              <Pressable
                key={s.title}
                accessibilityRole="button"
                accessibilityState={{ selected: i === index }}
                hitSlop={8}
                onPress={() => go(i)}
                style={[styles.dot, i === index && styles.dotOn]}
              />
            ))}
          </View>

          <PrimaryButton
            language={language}
            label={last ? t('tourStart') : t('tourNext')}
            arrow={!last}
            glow={false}
            onPress={() => (last ? close() : go(index + 1))}
          />
        </View>
      </View>
    </Modal>
  )
}

const styles = themedStyles(() => StyleSheet.create({
  screen: { flex: 1, backgroundColor: theme.color.inkDeeper },
  column: {
    flex: 1,
    width: '100%',
    maxWidth: 560,
    alignSelf: 'center',
    paddingHorizontal: 0,
    gap: 18,
  },
  top: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 26,
  },
  counter: { fontSize: 12, letterSpacing: 1.5, color: theme.color.onInkMuted },
  skip: { fontSize: 14, color: theme.color.onInkSecondary },
  elfie: { flex: 1, minHeight: 150, alignItems: 'center', justifyContent: 'center', paddingTop: 6 },
  pager: { flexGrow: 0, flexShrink: 0, minHeight: 200 },
  page: { paddingHorizontal: 30, justifyContent: 'flex-start' },
  message: { gap: 14 },
  title: { fontSize: 30, lineHeight: 37, color: theme.color.onInk, textAlign: 'center' },
  body: { fontSize: 16.5, lineHeight: 25, color: theme.color.onInkSecondary, textAlign: 'center' },
  dots: { flexDirection: 'row', justifyContent: 'center', gap: 9 },
  dot: { width: 8, height: 8, borderRadius: 4, backgroundColor: theme.color.onInkDim },
  dotOn: { width: 22, backgroundColor: theme.color.accentBright },
}))
