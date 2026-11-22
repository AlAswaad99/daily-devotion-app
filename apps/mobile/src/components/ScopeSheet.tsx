import { useState } from 'react'
import { Modal, Pressable, ScrollView, StyleSheet, Text, View, useWindowDimensions } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { BOOKS } from '@abide/content'
import type { Language } from '@abide/domain'
import { Icon } from './Icon'
import { OLD_TESTAMENT_LAST, type Scope } from '../lib/bible-search'
import { translate, type StringKey } from '../lib/i18n'
import { fonts, theme, themedStyles, tint } from '../lib/theme'

/**
 * Where to search: everywhere, the book being read, or any other — with the books in two tabs, Old
 * Testament and New, each starting with "all of it".
 *
 * The book being read comes first because it is what is almost always meant. With a search running
 * the books are listed with how many verses match in each, and the ones with none are left out.
 */
export function ScopeSheet({
  visible,
  language,
  readerLanguage,
  scope,
  currentBook,
  counts,
  onSelect,
  onClose,
}: {
  visible: boolean
  language: Language
  readerLanguage: Language
  scope: Scope
  /** The book the member was reading, or null when there is none to offer. */
  currentBook: number | null
  /** Matches per book for the search on screen; null when nothing is being searched. */
  counts: Map<number, number> | null
  onSelect: (scope: Scope) => void
  onClose: () => void
}) {
  const f = fonts(language)
  const { height } = useWindowDimensions()
  const insets = useSafeAreaInsets()
  const t = (key: StringKey, vars?: Record<string, string | number>) => translate(key, language, vars)
  const [tab, setTab] = useState<'old' | 'new'>(
    scope.kind === 'new' || (scope.kind === 'book' && scope.book > OLD_TESTAMENT_LAST) ? 'new' : 'old',
  )

  const name = (index: number) => {
    const b = BOOKS.find((x) => x.index === index)
    return b ? (readerLanguage === 'am' ? b.am : b.en) : String(index)
  }
  const books = BOOKS.filter((b) => (tab === 'old' ? b.index <= OLD_TESTAMENT_LAST : b.index > OLD_TESTAMENT_LAST)).filter(
    (b) => counts === null || (counts.get(b.index) ?? 0) > 0,
  )
  const inTab = (n: number) => n

  const Row = ({ label, hint, on, onPress }: { label: string; hint?: string | undefined; on: boolean; onPress: () => void }) => (
    <Pressable accessibilityRole="button" accessibilityState={{ selected: on }} style={styles.row} onPress={onPress}>
      <View style={styles.rowText}>
        <Text style={[styles.label, { fontFamily: on ? f.uiMedium : f.body }]}>{label}</Text>
        {hint !== undefined && <Text style={[styles.hint, { fontFamily: f.label }]}>{hint}</Text>}
      </View>
      {on && <Icon name="check" size={18} colour={theme.color.accent} />}
    </Pressable>
  )

  const total = (first: number, last: number) =>
    counts === null ? undefined : t('sBookMatches', { count: [...counts].filter(([b]) => b >= first && b <= last).reduce((n, [, c]) => n + c, 0) })

  return (
    <Modal visible={visible} transparent animationType="slide" statusBarTranslucent navigationBarTranslucent onRequestClose={onClose}>
      <View style={styles.scrim}>
        <Pressable style={StyleSheet.absoluteFill} onPress={onClose} accessibilityRole="button" accessibilityLabel={t('cancel')} />
        <View style={[styles.sheet, { maxHeight: Math.round(height * 0.86), paddingBottom: 18 + insets.bottom }]}>
          <View style={styles.grabber} />
          <Text style={[styles.title, { fontFamily: f.title }]}>{t('sScopeTitle')}</Text>

          <Row label={t('sScopeAll')} hint={total(1, 66)} on={scope.kind === 'all'} onPress={() => onSelect({ kind: 'all' })} />
          {currentBook !== null && (
            <Row
              label={t('sScopeThisBook', { book: name(currentBook) })}
              {...(counts ? { hint: t('sBookMatches', { count: counts.get(currentBook) ?? 0 }) } : {})}
              on={scope.kind === 'book' && scope.book === currentBook}
              onPress={() => onSelect({ kind: 'book', book: currentBook })}
            />
          )}

          <Text style={[styles.section, { fontFamily: f.labelStrong }]}>{t('sScopeAnyBook').toUpperCase()}</Text>
          <View style={styles.tabs} accessibilityRole="tablist">
            {(['old', 'new'] as const).map((which) => (
              <Pressable
                key={which}
                accessibilityRole="tab"
                accessibilityState={{ selected: tab === which }}
                style={[styles.tab, tab === which && styles.tabOn]}
                onPress={() => setTab(which)}
              >
                <Text style={[styles.tabText, { fontFamily: f.uiMedium }, tab === which && styles.tabTextOn]}>
                  {t(which === 'old' ? 'sScopeOld' : 'sScopeNew')}
                </Text>
              </Pressable>
            ))}
          </View>

          <ScrollView style={styles.list} showsVerticalScrollIndicator={false} nestedScrollEnabled>
            <Row
              label={t(tab === 'old' ? 'sScopeAllOld' : 'sScopeAllNew')}
              hint={tab === 'old' ? total(1, OLD_TESTAMENT_LAST) : total(OLD_TESTAMENT_LAST + 1, 66)}
              on={scope.kind === tab}
              onPress={() => onSelect({ kind: tab })}
            />
            {books.map((b) => (
              <Row
                key={b.index}
                label={name(b.index)}
                {...(counts ? { hint: t('sBookMatches', { count: counts.get(inTab(b.index)) ?? 0 }) } : {})}
                on={scope.kind === 'book' && scope.book === b.index}
                onPress={() => onSelect({ kind: 'book', book: b.index })}
              />
            ))}
          </ScrollView>
        </View>
      </View>
    </Modal>
  )
}

const styles = themedStyles(() => StyleSheet.create({
  scrim: { flex: 1, backgroundColor: tint('rgba(5,8,2,.55)'), justifyContent: 'flex-end' },
  sheet: {
    backgroundColor: theme.color.bg,
    borderTopLeftRadius: theme.radius.sheet,
    borderTopRightRadius: theme.radius.sheet,
    paddingHorizontal: 22,
    paddingTop: 10,
    width: '100%',
    maxWidth: 768,
    alignSelf: 'center',
  },
  grabber: { alignSelf: 'center', width: 40, height: 4, borderRadius: 2, backgroundColor: theme.color.line, marginBottom: 12 },
  title: { fontSize: 22, color: theme.color.ink, marginBottom: 6 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 12 },
  rowText: { flex: 1, gap: 1 },
  label: { fontSize: 16, color: theme.color.ink },
  hint: { fontSize: 11.5, color: theme.color.inkMuted },
  section: { fontSize: 11, letterSpacing: 1.4, color: theme.color.inkMuted, marginTop: 10, marginBottom: 8 },
  tabs: {
    flexDirection: 'row',
    padding: 4,
    borderRadius: theme.radius.pillSoft,
    backgroundColor: theme.color.panel,
    alignSelf: 'flex-start',
    gap: 4,
  },
  tab: { paddingVertical: 8, paddingHorizontal: 18, borderRadius: theme.radius.pillSoft },
  tabOn: { backgroundColor: theme.color.selected },
  tabText: { fontSize: 13.5, color: theme.color.inkSecondary },
  tabTextOn: { color: theme.color.accentBright },
  list: { marginTop: 4 },
}))
