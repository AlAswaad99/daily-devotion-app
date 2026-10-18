import { useEffect, useState } from 'react'
import { Modal, Pressable, StyleSheet, Text, TextInput, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import type { Language } from '@abide/domain'
import { PrimaryButton } from './PrimaryButton'
import { useKeyboardHeight } from '../lib/keyboard'
import { MAX_PRESET, MIN_PRESET } from '../lib/focus-presets'
import { translate } from '../lib/i18n'
import { fonts, theme, themedStyles, tint } from '../lib/theme'

/**
 * Pick a prayer length of your own.
 *
 * Two ways out, because they are two different intentions: "Save and use" adds the time to
 * the row of chips so it is one tap next time, and "Use once" runs it without leaving a mark.
 * A member who wants forty minutes today should not end up with a chip for it forever.
 */
export function CustomTimeSheet({
  visible,
  initial,
  language,
  onSave,
  onUseOnce,
  onClose,
}: {
  visible: boolean
  initial: number
  language: Language
  onSave: (minutes: number) => void
  onUseOnce: (minutes: number) => void
  onClose: () => void
}) {
  const [value, setValue] = useState(initial)
  const insets = useSafeAreaInsets()
  /* A sheet in its own window is not shrunk with the app: it lifts itself above the keyboard. */
  const keyboard = useKeyboardHeight()
  const f = fonts(language)
  const t = (key: Parameters<typeof translate>[0]) => translate(key, language)

  // Each opening starts from the time currently chosen.
  useEffect(() => {
    if (visible) setValue(initial)
  }, [visible, initial])

  const clamp = (n: number) => Math.min(MAX_PRESET, Math.max(MIN_PRESET, Math.round(n)))
  const step = (by: number) => setValue((v) => clamp(v + by))

  return (
    <Modal
      visible={visible}
      transparent
      animationType="fade"
      statusBarTranslucent
      navigationBarTranslucent
      onRequestClose={onClose}
    >
      <Pressable style={[styles.scrim, { paddingBottom: keyboard }]} onPress={onClose} accessibilityLabel={t('cancel')}>
        <Pressable
          style={[styles.sheet, { paddingBottom: 34 + insets.bottom }]}
          onPress={() => {}}
          accessibilityRole="none"
        >
          <View style={styles.grabber} />
          <Text style={[styles.title, { fontFamily: f.title }]}>{t('presetTitle')}</Text>
          <Text style={[styles.hint, { fontFamily: f.ui }]}>{t('presetHint')}</Text>

          <View style={styles.stepper}>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="−"
              style={styles.stepButton}
              onPress={() => step(-1)}
              onLongPress={() => step(-5)}
            >
              <Text style={styles.stepGlyph}>−</Text>
            </Pressable>

            <View style={styles.readout}>
              <TextInput
                style={[styles.number, { fontFamily: f.numeric }]}
                value={String(value)}
                keyboardType="number-pad"
                maxLength={3}
                selectTextOnFocus
                onChangeText={(text) => {
                  const n = Number(text.replace(/[^0-9]/g, ''))
                  setValue(Number.isFinite(n) ? Math.min(MAX_PRESET, n) : MIN_PRESET)
                }}
                onEndEditing={() => setValue((v) => clamp(v))}
              />
              <Text style={[styles.unit, { fontFamily: f.label }]}>{t('minShort')}</Text>
            </View>

            <Pressable
              accessibilityRole="button"
              accessibilityLabel="+"
              style={styles.stepButton}
              onPress={() => step(1)}
              onLongPress={() => step(5)}
            >
              <Text style={styles.stepGlyph}>+</Text>
            </Pressable>
          </View>

          <PrimaryButton
            language={language}
            label={t('presetSaveUse')}
            arrow={false}
            glow={false}
            onPress={() => onSave(clamp(value))}
          />
          <Pressable accessibilityRole="button" style={styles.once} onPress={() => onUseOnce(clamp(value))}>
            <Text style={[styles.onceText, { fontFamily: f.label }]}>{t('presetUseOnce')}</Text>
          </Pressable>
        </Pressable>
      </Pressable>
    </Modal>
  )
}

const styles = themedStyles(() => StyleSheet.create({
  scrim: { flex: 1, backgroundColor: tint('rgba(5,8,2,.62)'), justifyContent: 'flex-end' },
  sheet: {
    backgroundColor: theme.color.inkDeeper,
    borderTopLeftRadius: theme.radius.sheet,
    borderTopRightRadius: theme.radius.sheet,
    paddingHorizontal: 24,
    paddingTop: 12,
    paddingBottom: 34,
    gap: 16,
    width: '100%',
    maxWidth: 768,
    alignSelf: 'center',
  },
  grabber: {
    alignSelf: 'center',
    width: 38,
    height: 4,
    borderRadius: 2,
    backgroundColor: 'rgba(255,255,255,.18)',
    marginBottom: 6,
  },
  title: { fontSize: 26, lineHeight: 32, color: theme.color.onInk },
  hint: { fontSize: 13.5, color: theme.color.onInkMuted, marginTop: -8 },

  stepper: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 6,
  },
  stepButton: {
    width: 56,
    height: 56,
    borderRadius: 28,
    backgroundColor: 'rgba(255,255,255,.08)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  stepGlyph: { fontSize: 26, lineHeight: 30, color: theme.color.accentBright },
  readout: { flexDirection: 'row', alignItems: 'baseline', gap: 8, flexShrink: 1 },
  number: {
    /* A fixed width: a web text input otherwise sizes itself to ~20 characters and shoves the + away. */
    width: 112,
    textAlign: 'center',
    fontSize: 64,
    lineHeight: 74,
    color: theme.color.onInk,
    padding: 0,
  },
  unit: { fontSize: 15, color: theme.color.onInkMuted },
  once: { alignItems: 'center', paddingVertical: 8 },
  onceText: { fontSize: 13.5, color: theme.color.onInkMuted },
}))
