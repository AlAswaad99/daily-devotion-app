import { useKeyboardHeight } from '../lib/keyboard'
import { useEffect, useState } from 'react'
import {
  KeyboardAvoidingView, Modal, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View,
  useWindowDimensions,
} from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import type { Language } from '@abide/domain'
import { Icon } from './Icon'
import { PrimaryButton } from './PrimaryButton'
import { Chip, Kicker } from './ui'
import { translate } from '../lib/i18n'
import { fonts, theme, themedStyles, tint } from '../lib/theme'

/**
 * One filter sheet for the library and the journal.
 *
 * Both screens used to spend two or three rows of chips above the list, which pushed the
 * first card off the screen to show controls most visits never touch. Now there is a single
 * button beside the search bar, a badge on it saying how many filters are on, and this sheet
 * for the rest. The two screens differ only in which groups they pass in.
 *
 * Changes are a draft until Apply: moving a chip does not reshuffle the list behind the
 * sheet, and closing it any other way throws the draft away.
 */
export interface FilterOption {
  value: string
  label: string
}

export interface FilterGroup {
  key: string
  label: string
  options: FilterOption[]
  /** What the group's value is when it is not filtering anything. */
  defaultValue: string
  value: string
}

export interface FilterResult {
  values: Record<string, string>
  from: string
  to: string
}

/** How many groups are narrowing the list: what the badge shows. */
export const activeFilterCount = (groups: FilterGroup[]) =>
  groups.filter((g) => g.value !== g.defaultValue).length

export function FilterButton({
  count,
  onPress,
  language,
}: {
  count: number
  onPress: () => void
  language: Language
}) {
  const label = translate('filtersTitle', language)
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={count > 0 ? `${label}, ${count}` : label}
      style={[styles.button, count > 0 && styles.buttonOn]}
      onPress={onPress}
    >
      <Icon name="sliders" size={19} colour={count > 0 ? theme.color.accentBright : theme.color.inkMuted} />
      {count > 0 && (
        <View style={styles.badge}>
          <Text style={[styles.badgeText, { fontFamily: fonts(language).numeric }]}>{count}</Text>
        </View>
      )}
    </Pressable>
  )
}

export function FilterSheet({
  visible,
  groups,
  from,
  to,
  customRange,
  language,
  onApply,
  onClose,
}: {
  visible: boolean
  groups: FilterGroup[]
  from: string
  to: string
  /** When this group has this value, two date fields appear under it. */
  customRange?: { groupKey: string; value: string }
  language: Language
  onApply: (result: FilterResult) => void
  onClose: () => void
}) {
  const [draft, setDraft] = useState<Record<string, string>>({})
  const [draftFrom, setDraftFrom] = useState(from)
  const [draftTo, setDraftTo] = useState(to)
  const f = fonts(language)
  const t = (key: Parameters<typeof translate>[0]) => translate(key, language)
  const { height } = useWindowDimensions()
  const insets = useSafeAreaInsets()
  /* A sheet in its own window is not shrunk with the app: it lifts itself above the keyboard. */
  const keyboard = useKeyboardHeight()
  /*
   * Pixel limits, not percentages. A percentage max-height resolves against a parent whose own
   * height is "as tall as its content", which on a phone came out too small and cut the list of
   * chips off mid-row. The sheet may use most of the screen; the list takes what the header,
   * the Apply button and the padding leave.
   */
  const sheetMax = Math.round(height * 0.9)
  const listMax = sheetMax - 190 - insets.bottom

  // Every opening starts from what is actually applied.
  useEffect(() => {
    if (!visible) return
    setDraft(Object.fromEntries(groups.map((g) => [g.key, g.value])))
    setDraftFrom(from)
    setDraftTo(to)
    // Only when it opens: the parent's groups change identity on every render.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visible])

  const reset = () => {
    setDraft(Object.fromEntries(groups.map((g) => [g.key, g.defaultValue])))
    setDraftFrom('')
    setDraftTo('')
  }

  return (
    <Modal
      visible={visible}
      transparent
      animationType="slide"
      statusBarTranslucent
      navigationBarTranslucent
      onRequestClose={onClose}
    >
      <Pressable style={styles.scrim} onPress={onClose} accessibilityLabel={t('cancel')}>
        <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={[styles.avoid, { paddingBottom: keyboard }]}>
          <Pressable
            style={[styles.sheet, { maxHeight: sheetMax, paddingBottom: 30 + insets.bottom }]}
            onPress={() => {}}
            accessibilityRole="none"
          >
            <View style={styles.grabber} />

            <View style={styles.head}>
              <Text style={[styles.title, { fontFamily: f.title }]}>{t('filtersTitle')}</Text>
              <Pressable accessibilityRole="button" hitSlop={8} onPress={reset}>
                <Text style={[styles.reset, { fontFamily: f.label }]}>{t('resetFilters')}</Text>
              </Pressable>
            </View>

            <ScrollView
              style={[styles.scroll, { maxHeight: listMax }]}
              contentContainerStyle={styles.groups}
              keyboardShouldPersistTaps="handled"
              showsVerticalScrollIndicator={false}
            >
              {groups.map((group) => (
                <View key={group.key} style={styles.group}>
                  <Kicker language={language}>{group.label}</Kicker>
                  <View style={styles.chips}>
                    {group.options.map((option) => (
                      <Chip
                        key={option.value}
                        label={option.label}
                        on={draft[group.key] === option.value}
                        language={language}
                        onPress={() => setDraft((d) => ({ ...d, [group.key]: option.value }))}
                      />
                    ))}
                  </View>

                  {customRange?.groupKey === group.key && draft[group.key] === customRange.value && (
                    /*
                     * Two plain fields rather than a date picker, as the library always
                     * had: a picker is another native dependency, and a typed ISO date
                     * works offline, reads the same in both languages and is what the
                     * filter compares anyway.
                     */
                    <View style={styles.dates}>
                      <TextInput
                        style={[styles.date, { fontFamily: f.body }]}
                        placeholder="YYYY-MM-DD"
                        placeholderTextColor={theme.color.inkMuted}
                        keyboardType="numbers-and-punctuation"
                        value={draftFrom}
                        onChangeText={setDraftFrom}
                      />
                      <Text style={[styles.toWord, { fontFamily: f.label }]}>{t('toWord')}</Text>
                      <TextInput
                        style={[styles.date, { fontFamily: f.body }]}
                        placeholder="YYYY-MM-DD"
                        placeholderTextColor={theme.color.inkMuted}
                        keyboardType="numbers-and-punctuation"
                        value={draftTo}
                        onChangeText={setDraftTo}
                      />
                    </View>
                  )}
                </View>
              ))}
            </ScrollView>

            <PrimaryButton
              language={language}
              label={t('applyFilters')}
              arrow={false}
              glow={false}
              onPress={() => onApply({ values: draft, from: draftFrom, to: draftTo })}
            />
          </Pressable>
        </KeyboardAvoidingView>
      </Pressable>
    </Modal>
  )
}

const styles = themedStyles(() => StyleSheet.create({
  button: {
    width: 48,
    alignSelf: 'stretch',
    borderRadius: 16,
    backgroundColor: theme.color.surface,
    borderWidth: 1,
    borderColor: theme.color.line,
    alignItems: 'center',
    justifyContent: 'center',
  },
  buttonOn: { backgroundColor: theme.color.selected, borderColor: theme.color.selected },
  badge: {
    position: 'absolute',
    top: -6,
    right: -6,
    minWidth: 20,
    height: 20,
    paddingHorizontal: 5,
    borderRadius: 10,
    backgroundColor: theme.color.flame,
    alignItems: 'center',
    justifyContent: 'center',
  },
  badgeText: { fontSize: 12, lineHeight: 14, color: '#2a1a05', includeFontPadding: false },

  scrim: { flex: 1, backgroundColor: tint('rgba(5,8,2,.55)'), justifyContent: 'flex-end' },
  avoid: { width: '100%', maxWidth: 768, alignSelf: 'center' },
  sheet: {
    backgroundColor: theme.color.bg,
    borderTopLeftRadius: theme.radius.sheet,
    borderTopRightRadius: theme.radius.sheet,
    paddingHorizontal: 24,
    paddingTop: 12,
    paddingBottom: 30,
    gap: 16,
  },
  grabber: {
    alignSelf: 'center',
    width: 40,
    height: 4,
    borderRadius: 2,
    backgroundColor: theme.color.line,
  },
  head: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  title: { fontSize: 26, lineHeight: 32, color: theme.color.ink },
  reset: { fontSize: 13.5, color: theme.color.accent },
  scroll: { flexGrow: 0 },
  groups: { gap: 22, paddingBottom: 4 },
  group: { gap: 10 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  dates: { flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 4 },
  date: {
    flex: 1,
    paddingVertical: 10,
    paddingHorizontal: 12,
    borderRadius: 12,
    backgroundColor: theme.color.field,
    color: theme.color.inputText,
    fontSize: 14,
  },
  toWord: { fontSize: 12, color: theme.color.inkFaint },
}))
