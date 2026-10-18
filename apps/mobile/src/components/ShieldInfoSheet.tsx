import { Modal, Pressable, StyleSheet, Text, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import type { Language } from '@abide/domain'
import { PrimaryButton } from './PrimaryButton'
import { ShieldIcon } from './ShieldIcon'
import { translate, type StringKey } from '../lib/i18n'
import { fonts, theme, themedStyles, tint } from '../lib/theme'

/**
 * How shields work, in five short lines, with the round's own numbers in the first. It is where the
 * 15% rule lives now: the Streak screen itself only says what is left and what a tap will do.
 */
const POINTS: StringKey[] = ['shieldInfo1', 'shieldInfo2', 'shieldInfo3', 'shieldInfo4', 'shieldInfo5']

export function ShieldInfoSheet({
  visible,
  language,
  roundDays,
  total,
  onClose,
}: {
  visible: boolean
  language: Language
  roundDays: number
  total: number
  onClose: () => void
}) {
  const f = fonts(language)
  const insets = useSafeAreaInsets()
  const t = (key: StringKey) => translate(key, language, { days: roundDays, total })

  return (
    <Modal visible={visible} transparent animationType="slide" statusBarTranslucent navigationBarTranslucent onRequestClose={onClose}>
      <Pressable style={styles.scrim} onPress={onClose} accessibilityLabel={t('shieldInfoClose')}>
        <Pressable style={[styles.sheet, { paddingBottom: 28 + insets.bottom }]} onPress={() => {}} accessibilityRole="none">
          <View style={styles.grabber} />
          <View style={styles.head}>
            <ShieldIcon size={34} />
            <Text style={[styles.title, { fontFamily: f.title }]} accessibilityRole="header">
              {t('shieldInfoLabel')}
            </Text>
          </View>
          {POINTS.map((key, i) => (
            <View key={key} style={styles.point}>
              <Text style={[styles.index, { fontFamily: f.numeric }]}>{i + 1}</Text>
              <Text style={[styles.text, { fontFamily: f.body }]}>{t(key)}</Text>
            </View>
          ))}
          <View style={styles.actions}>
            <PrimaryButton language={language} label={t('shieldInfoClose')} glow={false} arrow={false} onPress={onClose} />
          </View>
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
    paddingTop: 10,
    gap: 14,
    width: '100%',
    maxWidth: 768,
    alignSelf: 'center',
  },
  grabber: { alignSelf: 'center', width: 40, height: 4, borderRadius: 2, backgroundColor: 'rgba(255,255,255,.2)', marginBottom: 6 },
  head: { flexDirection: 'row', alignItems: 'center', gap: 12, marginBottom: 2 },
  title: { fontSize: 24, color: theme.color.onInk, flex: 1 },
  point: { flexDirection: 'row', gap: 12, alignItems: 'flex-start' },
  index: { width: 22, fontSize: 18, color: theme.color.flame, textAlign: 'center', lineHeight: 24 },
  text: { flex: 1, fontSize: 15, lineHeight: 22, color: theme.color.onInkSecondary },
  actions: { marginTop: 8 },
}))
