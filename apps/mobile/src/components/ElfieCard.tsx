import { Modal, Pressable, StyleSheet, Text, View } from 'react-native'
import Animated, { FadeIn, FadeInUp, SlideInDown } from 'react-native-reanimated'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import type { Language } from '@abide/domain'
import { Mascot, type Mood } from './Mascot'
import { PrimaryButton } from './PrimaryButton'
import { Body } from './ui'
import { fonts, theme, themedStyles, tint } from '../lib/theme'

const ELFIE_WIDTH = 84
const ELFIE_HEIGHT = (ELFIE_WIDTH * 214) / 150

/**
 * Elfie, saying one thing: a card that slides up with her peeking over its top edge.
 *
 * It is how the app speaks in her voice at the two moments that deserve it — a devotion finished,
 * and one finished suspiciously fast. It is a message with one way forward, not a gate: the
 * secondary action is always a way out, and the back button takes the same way the primary does
 * unless `onClose` says otherwise.
 *
 * She appears a beat after the card, rising into place rather than sliding with it, so the eye
 * reaches the card first and then finds her. One rise and a fade — she is never scaled, so there is
 * no pulse as she arrives.
 */
export function ElfieCard({
  visible,
  language,
  mood,
  title,
  body,
  primary,
  secondary,
  onClose,
}: {
  visible: boolean
  language: Language
  mood: Mood
  title: string
  body: string
  primary: { label: string; onPress: () => void }
  secondary?: { label: string; onPress: () => void }
  /** The back button and a tap on the scrim. */
  onClose: () => void
}) {
  const insets = useSafeAreaInsets()
  const f = fonts(language)

  return (
    <Modal
      visible={visible}
      transparent
      animationType="none"
      statusBarTranslucent
      navigationBarTranslucent
      onRequestClose={onClose}
    >
      <Animated.View entering={FadeIn.duration(200)} style={styles.scrim}>
        <Pressable style={StyleSheet.absoluteFill} onPress={onClose} accessible={false} />

        <Animated.View
          entering={SlideInDown.duration(360)}
          style={[styles.sheet, { paddingBottom: 28 + insets.bottom }]}
        >
          {/* Hung from the top edge: half over the card, half over the dimmed screen. */}
          <Animated.View
            entering={FadeInUp.delay(320).duration(380)}
            style={styles.elfie}
            pointerEvents="none"
          >
            <Mascot mood={mood} size={ELFIE_WIDTH} />
          </Animated.View>

          <Text
            style={[styles.title, { fontFamily: f.title }]}
            accessibilityRole="header"
          >
            {title}
          </Text>
          <Body language={language} size={16} colour={theme.color.onInkSecondary} style={styles.body}>
            {body}
          </Body>

          <View style={styles.actions}>
            <PrimaryButton
              language={language}
              label={primary.label}
              glow={false}
              onPress={primary.onPress}
            />
            {secondary && (
              <Pressable accessibilityRole="button" style={styles.secondary} onPress={secondary.onPress}>
                <Text style={[styles.secondaryText, { fontFamily: f.label }]}>{secondary.label}</Text>
              </Pressable>
            )}
          </View>
        </Animated.View>
      </Animated.View>
    </Modal>
  )
}

const styles = themedStyles(() => StyleSheet.create({
  scrim: { flex: 1, backgroundColor: tint('rgba(5,8,2,.6)'), justifyContent: 'flex-end' },
  sheet: {
    backgroundColor: theme.color.inkDeeper,
    borderTopLeftRadius: theme.radius.sheet,
    borderTopRightRadius: theme.radius.sheet,
    paddingHorizontal: 24,
    // Room under Elfie's feet: the part of her that sits on the card.
    paddingTop: ELFIE_HEIGHT * 0.42 + 14,
    gap: 12,
    width: '100%',
    maxWidth: 768,
    alignSelf: 'center',
  },
  elfie: {
    position: 'absolute',
    top: -ELFIE_HEIGHT * 0.58,
    alignSelf: 'center',
    width: ELFIE_WIDTH,
    height: ELFIE_HEIGHT,
  },
  title: { fontSize: 26, lineHeight: 32, color: theme.color.onInk, textAlign: 'center' },
  body: { textAlign: 'center' },
  actions: { marginTop: 10, gap: 4 },
  secondary: { alignSelf: 'center', paddingVertical: 12, paddingHorizontal: 18 },
  secondaryText: { fontSize: 14.5, color: theme.color.onInkSecondary },
}))
