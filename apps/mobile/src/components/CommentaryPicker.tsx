import { useEffect, useMemo, useState } from 'react'
import { Modal, Pressable, ScrollView, StyleSheet, Text, View, useWindowDimensions } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { BOOKS } from '@abide/content'
import type { Language } from '@abide/domain'
import { Icon } from './Icon'
import { OLD_TESTAMENT_LAST } from '../lib/bible-search'
import { translate } from '../lib/i18n'
import { fonts, theme, themedStyles, tint } from '../lib/theme'

/**
 * Where to read the commentary: the books in two tabs, Old Testament and New, as the Bible's own
 * picker has them, and then the chapters of the book chosen.
 *
 * Only what the commentary covers is offered. A book with nothing in it is not listed, and a chapter
 * it skips (Leviticus 19 and Psalm 108 have no commentary) is not a number in the grid, so there is
 * nothing to tap that leads to an empty page.
 */
export function CommentaryPicker({
  visible,
  language,
  readerLanguage,
  book,
  chapter,
  index,
  onSelect,
  onClose,
}: {
  visible: boolean
  language: Language
  readerLanguage: Language
  book: number
  chapter: number
  /** Every (book, chapter) the commentary has, in Bible order. */
  index: Array<{ book: number; chapter: number }>
  onSelect: (book: number, chapter: number) => void
  onClose: () => void
}) {
  const f = fonts(language)
  const { height } = useWindowDimensions()
  const insets = useSafeAreaInsets()
  const t = (key: Parameters<typeof translate>[0]) => translate(key, language)
  const [tab, setTab] = useState<'old' | 'new'>(book <= OLD_TESTAMENT_LAST ? 'old' : 'new')
  const [picked, setPicked] = useState<number | null>(null)

  /* Each time the picker opens it starts on the book being read. */
  useEffect(() => {
    if (!visible) return
    setTab(book <= OLD_TESTAMENT_LAST ? 'old' : 'new')
    setPicked(null)
  }, [visible, book])

  const chaptersOf = useMemo(() => {
    const map = new Map<number, number[]>()
    for (const row of index) map.set(row.book, [...(map.get(row.book) ?? []), row.chapter])
    return map
  }, [index])

  const books = BOOKS.filter(
    (b) => chaptersOf.has(b.index) && (tab === 'old' ? b.index <= OLD_TESTAMENT_LAST : b.index > OLD_TESTAMENT_LAST),
  )
  const name = (n: number) => {
    const b = BOOKS.find((x) => x.index === n)
    return b ? (readerLanguage === 'am' ? b.am : b.en) : String(n)
  }
  const available = picked === null ? [] : (chaptersOf.get(picked) ?? [])

  return (
    <Modal visible={visible} transparent animationType="slide" statusBarTranslucent navigationBarTranslucent onRequestClose={onClose}>
      <View style={styles.scrim}>
        <Pressable style={StyleSheet.absoluteFill} onPress={onClose} accessibilityRole="button" accessibilityLabel={t('cancel')} />
        <View style={[styles.sheet, { height: Math.round(height * 0.8), paddingBottom: 12 + insets.bottom }]}>
          <View style={styles.grabber} />
          <View style={styles.head}>
            {picked !== null ? (
              <Pressable accessibilityRole="button" hitSlop={8} style={styles.back} onPress={() => setPicked(null)}>
                <Icon name="chevronLeft" size={16} colour={theme.color.accent} />
                <Text style={[styles.title, { fontFamily: f.title }]} numberOfLines={1}>
                  {name(picked)}
                </Text>
              </Pressable>
            ) : (
              <Text style={[styles.title, { fontFamily: f.title }]}>{t('commentaryPickBook')}</Text>
            )}
          </View>

          {picked === null && (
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
                    {t(which === 'old' ? 'oldTestament' : 'newTestament')}
                  </Text>
                </Pressable>
              ))}
            </View>
          )}

          <ScrollView style={styles.list} contentContainerStyle={styles.listContent} showsVerticalScrollIndicator={false}>
            {picked === null ? (
              books.map((b) => {
                const on = b.index === book
                return (
                  <Pressable
                    key={b.index}
                    accessibilityRole="button"
                    accessibilityState={{ selected: on }}
                    style={[styles.bookRow, on && styles.bookRowOn]}
                    onPress={() => setPicked(b.index)}
                  >
                    <Text style={[styles.bookName, { fontFamily: fonts(readerLanguage).label }, on && styles.bookNameOn]}>
                      {readerLanguage === 'am' ? b.am : b.en}
                    </Text>
                    <Text style={[styles.bookChevron, on && styles.bookNameOn]}>›</Text>
                  </Pressable>
                )
              })
            ) : (
              <ChapterNumbers
                chapters={available}
                selected={picked === book ? chapter : 0}
                language={readerLanguage}
                onSelect={(n) => onSelect(picked, n)}
              />
            )}
          </ScrollView>
        </View>
      </View>
    </Modal>
  )
}

/**
 * The chapter grid, for a list of chapter numbers that may have gaps. `ChapterGrid` counts from one,
 * so it is given the position in the list and shown the chapter number that stands there.
 */
function ChapterNumbers({
  chapters,
  selected,
  language,
  onSelect,
}: {
  chapters: number[]
  selected: number
  language: Language
  onSelect: (chapter: number) => void
}) {
  const f = fonts(language)
  return (
    <View style={styles.grid}>
      {chapters.map((n) => {
        const on = n === selected
        return (
          <View key={n} style={styles.slot}>
            <Pressable
              accessibilityRole="button"
              accessibilityState={{ selected: on }}
              onPress={() => onSelect(n)}
              style={[styles.cell, on && styles.cellOn]}
            >
              <Text style={[styles.num, { fontFamily: f.numeric }, on && styles.numOn]}>{n}</Text>
            </Pressable>
          </View>
        )
      })}
    </View>
  )
}

const styles = themedStyles(() => StyleSheet.create({
  scrim: { flex: 1, backgroundColor: tint('rgba(5,8,2,.55)'), justifyContent: 'flex-end' },
  sheet: {
    backgroundColor: theme.color.bg,
    borderTopLeftRadius: theme.radius.sheet,
    borderTopRightRadius: theme.radius.sheet,
    paddingTop: 10,
    width: '100%',
    maxWidth: 768,
    alignSelf: 'center',
  },
  grabber: { alignSelf: 'center', width: 40, height: 4, borderRadius: 2, backgroundColor: theme.color.line, marginBottom: 12 },
  head: { paddingHorizontal: 22, minHeight: 34, justifyContent: 'center' },
  back: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  title: { fontSize: 22, color: theme.color.ink },
  tabs: {
    flexDirection: 'row',
    backgroundColor: theme.color.panel,
    borderRadius: theme.radius.pill,
    padding: 4,
    marginHorizontal: 22,
    marginTop: 10,
  },
  tab: { flex: 1, alignItems: 'center', paddingVertical: 10, borderRadius: theme.radius.pill },
  tabOn: { backgroundColor: theme.color.selected },
  tabText: { fontSize: 13.5, color: theme.color.inkSecondary },
  tabTextOn: { color: theme.color.accentBright },
  list: { flex: 1, marginTop: 6 },
  listContent: { paddingBottom: 16 },
  bookRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 13,
    paddingHorizontal: 22,
    borderBottomWidth: 1,
    borderBottomColor: theme.color.line,
  },
  bookRowOn: { backgroundColor: tint('rgba(94,126,51,.08)') },
  bookName: { fontSize: 14.5, color: theme.color.inkBody, includeFontPadding: false },
  bookNameOn: { color: theme.color.accentDeep },
  bookChevron: { fontSize: 16, color: theme.color.inkFaint },
  grid: { flexDirection: 'row', flexWrap: 'wrap', paddingHorizontal: 18, paddingTop: 8 },
  slot: { width: `${100 / 6}%`, padding: 4 },
  cell: {
    aspectRatio: 1,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: theme.color.panel,
  },
  cellOn: { backgroundColor: theme.color.selected },
  num: { fontSize: 14, color: theme.color.inkBody, includeFontPadding: false },
  numOn: { color: theme.color.accentBright },
}))
