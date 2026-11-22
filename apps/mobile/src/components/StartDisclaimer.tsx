import { useEffect, useMemo, useState } from 'react'
import { Modal, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native'
import { LinearGradient } from 'expo-linear-gradient'
import Animated, { FadeInDown, FadeInUp } from 'react-native-reanimated'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import type { Language } from '@abide/domain'
import { Icon } from './Icon'
import { Mascot } from './Mascot'
import { PrimaryButton } from './PrimaryButton'
import { Body } from './ui'
import { haptics } from '../lib/haptics'
import { translate } from '../lib/i18n'
import { poseForDay } from '../lib/mascot-accessory'
import { useMetrics } from '../lib/responsive'
import { fonts, theme, themedStyles, tint } from '../lib/theme'

type Line = 'disclaimerQuiet' | 'disclaimerSilence' | 'disclaimerOpen'
const LINES: readonly Line[] = ['disclaimerQuiet', 'disclaimerSilence', 'disclaimerOpen']

/**
 * The beat before a devotion opens: a whole screen for the reminder that this is time set apart.
 *
 * Elfie is on it, reading a Bible or praying — which of the two alternates by day — so the
 * message arrives as someone doing the thing rather than as a list of rules. It is a prompt,
 * not a gate: "Not now", the down arrow and the back button all close it without starting, and
 * "don't show again" is on the screen rather than buried in Settings, because the first time it
 * is useful and the fifth time it is friction.
 *
 * The three ticks can be ticked, as a small ritual: look around, tick each one, begin. Nothing
 * depends on them — the screen looks and works the same to someone who never touches them, and
 * "I'm ready" is always there.
 */
export function StartDisclaimer({
  visible,
  language,
  onContinue,
  onCancel,
}: {
  visible: boolean
  language: Language
  /** `dontShowAgain` is true when the box was ticked. */
  onContinue: (dontShowAgain: boolean) => void
  onCancel: () => void
}) {
  const [dontShow, setDontShow] = useState(false)
  const [ticked, setTicked] = useState<ReadonlySet<Line>>(new Set())
  // Each time the screen opens the ticks start fresh.
  useEffect(() => {
    if (visible) setTicked(new Set())
  }, [visible])
  const tick = (line: Line) => {
    haptics.tap()
    setTicked((was) => {
      const next = new Set(was)
      if (!next.delete(line)) next.add(line)
      if (next.size === LINES.length && was.size < LINES.length) haptics.success()
      return next
    })
  }
  const insets = useSafeAreaInsets()
  const { compact } = useMetrics()
  const f = fonts(language)
  const t = (key: Parameters<typeof translate>[0]) => translate(key, language)
  // Fixed for as long as the screen is open, so she does not change pose under the reader.
  const pose = useMemo(() => poseForDay(), [visible])
  const elfie = compact ? 112 : 150

  return (
    <Modal
      visible={visible}
      animationType="slide"
      statusBarTranslucent
      navigationBarTranslucent
      onRequestClose={onCancel}
    >
      <View style={styles.screen}>
        <LinearGradient colors={theme.gradient.inkWelcome} style={StyleSheet.absoluteFill} />

        <ScrollView
          contentContainerStyle={[
            styles.content,
            { paddingTop: insets.top + 8, paddingBottom: insets.bottom + 24 },
          ]}
          showsVerticalScrollIndicator={false}
          bounces={false}
        >
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={t('notNow')}
            hitSlop={10}
            style={styles.close}
            onPress={onCancel}
          >
            <Icon name="chevronDown" size={22} colour={theme.color.onInkSecondary} />
          </Pressable>

          <View style={styles.middle}>
            <Animated.View entering={FadeInUp.delay(200).duration(400)} style={styles.elfie}>
              <Mascot mood="idle" pose={pose} size={elfie} />
            </Animated.View>

            <Animated.View entering={FadeInDown.delay(350).duration(400)} style={styles.message}>
              <Text style={[styles.title, { fontFamily: f.title }]} accessibilityRole="header">
                {t('disclaimerTitle')}
              </Text>

              <View style={styles.lines}>
                {LINES.map((key) => {
                  const on = ticked.has(key)
                  return (
                    <Pressable
                      key={key}
                      accessibilityRole="checkbox"
                      accessibilityState={{ checked: on }}
                      hitSlop={{ top: 6, bottom: 6 }}
                      style={styles.line}
                      onPress={() => tick(key)}
                    >
                      <View style={[styles.bullet, on && styles.bulletOn]}>
                        <Icon
                          name="check"
                          size={13}
                          colour={on ? theme.color.inkDeep : theme.color.accentBright}
                          strokeWidth={2.6}
                        />
                      </View>
                      <Body
                        language={language}
                        size={16}
                        colour={on ? theme.color.onInk : theme.color.onInkSecondary}
                        style={styles.lineText}
                      >
                        {t(key)}
                      </Body>
                    </Pressable>
                  )
                })}
              </View>
            </Animated.View>
          </View>

          <View style={styles.actions}>
            <Pressable
              accessibilityRole="checkbox"
              accessibilityState={{ checked: dontShow }}
              style={styles.remember}
              onPress={() => setDontShow((v) => !v)}
            >
              <View style={[styles.box, dontShow && styles.boxOn]}>
                {dontShow && <Icon name="check" size={12} colour={theme.color.inkDeep} strokeWidth={3} />}
              </View>
              <Text style={[styles.rememberText, { fontFamily: f.ui }]}>{t('disclaimerDontShow')}</Text>
            </Pressable>

            <PrimaryButton
              language={language}
              label={t('disclaimerContinue')}
              arrow
              glow={false}
              onPress={() => onContinue(dontShow)}
            />
            <Pressable accessibilityRole="button" style={styles.later} onPress={onCancel}>
              <Text style={[styles.laterText, { fontFamily: f.label }]}>{t('notNow')}</Text>
            </Pressable>
          </View>
        </ScrollView>
      </View>
    </Modal>
  )
}

const styles = themedStyles(() => StyleSheet.create({
  screen: { flex: 1, backgroundColor: theme.color.inkDeeper },
  content: {
    flexGrow: 1,
    paddingHorizontal: 26,
    width: '100%',
    maxWidth: 560,
    alignSelf: 'center',
  },
  close: {
    alignSelf: 'flex-start',
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(255,255,255,.08)',
  },
  middle: { flex: 1, justifyContent: 'center', alignItems: 'center', gap: 28, paddingVertical: 16 },
  elfie: { alignItems: 'center' },
  message: { gap: 20, alignSelf: 'stretch' },
  title: { fontSize: 30, lineHeight: 37, color: theme.color.onInk, textAlign: 'center' },
  lines: { gap: 14 },
  line: { flexDirection: 'row', alignItems: 'flex-start', gap: 12 },
  bullet: {
    width: 22,
    height: 22,
    borderRadius: 11,
    marginTop: 1,
    backgroundColor: tint('rgba(169,200,106,.16)'),
    alignItems: 'center',
    justifyContent: 'center',
  },
  bulletOn: { backgroundColor: theme.color.accentBright },
  lineText: { flex: 1 },
  actions: { gap: 14 },
  remember: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 4, alignSelf: 'center' },
  box: {
    width: 20,
    height: 20,
    borderRadius: 6,
    borderWidth: 1.5,
    borderColor: theme.color.onInkDim,
    alignItems: 'center',
    justifyContent: 'center',
  },
  boxOn: { backgroundColor: theme.color.accentBright, borderColor: theme.color.accentBright },
  rememberText: { fontSize: 13.5, color: theme.color.onInkMuted },
  later: { alignItems: 'center', paddingVertical: 8 },
  laterText: { fontSize: 13.5, color: theme.color.onInkMuted },
}))
