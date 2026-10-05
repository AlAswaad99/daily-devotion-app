import { useState } from 'react'
import { Modal, Pressable, StyleSheet, Text, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import type { Language } from '@abide/domain'
import { Icon } from './Icon'
import { PrimaryButton } from './PrimaryButton'
import { Body } from './ui'
import { translate } from '../lib/i18n'
import { fonts, theme, themedStyles } from '../lib/theme'

/**
 * The beat before a devotion opens: a reminder that this is time set apart.
 *
 * It is a prompt, not a gate — "Not now" and a tap outside both close it without
 * starting — and "don't show again" is on the sheet rather than buried in Settings,
 * because the first time it is useful and the fifth time it is friction.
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
  const insets = useSafeAreaInsets()
  const f = fonts(language)
  const t = (key: Parameters<typeof translate>[0]) => translate(key, language)

  return (
    <Modal
      visible={visible}
      transparent
      animationType="fade"
      statusBarTranslucent
      navigationBarTranslucent
      onRequestClose={onCancel}
    >
      <Pressable style={styles.scrim} onPress={onCancel} accessibilityLabel={t('notNow')}>
        {/* Swallows taps so touching the sheet itself does not dismiss it. */}
        <Pressable
          style={[styles.sheet, { paddingBottom: 34 + insets.bottom }]}
          onPress={() => {}}
          accessibilityRole="none"
        >
          <View style={styles.grabber} />

          <Text style={[styles.title, { fontFamily: f.title }]}>{t('disclaimerTitle')}</Text>

          <View style={styles.lines}>
            {(['disclaimerQuiet', 'disclaimerSilence', 'disclaimerOpen'] as const).map((key) => (
              <View key={key} style={styles.line}>
                <View style={styles.bullet}>
                  <Icon name="check" size={13} colour={theme.color.accentBright} strokeWidth={2.6} />
                </View>
                <Body language={language} size={15.5} colour={theme.color.onInkSecondary} style={styles.lineText}>
                  {t(key)}
                </Body>
              </View>
            ))}
          </View>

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
        </Pressable>
      </Pressable>
    </Modal>
  )
}

const styles = themedStyles(() => StyleSheet.create({
  scrim: { flex: 1, backgroundColor: 'rgba(5,8,2,.6)', justifyContent: 'flex-end' },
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
  lines: { gap: 12 },
  line: { flexDirection: 'row', alignItems: 'flex-start', gap: 12 },
  bullet: {
    width: 22,
    height: 22,
    borderRadius: 11,
    marginTop: 1,
    backgroundColor: 'rgba(169,200,106,.16)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  lineText: { flex: 1 },
  remember: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 4 },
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
