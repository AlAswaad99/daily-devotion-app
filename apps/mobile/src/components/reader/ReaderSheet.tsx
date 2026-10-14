import { BOOKS } from '@abide/content'
import type { Language } from '@abide/domain'
import {
  BottomSheetBackdrop,
  BottomSheetFlatList,
  BottomSheetModal,
  BottomSheetScrollView,
  BottomSheetTextInput,
  type BottomSheetBackdropProps,
} from '@gorhom/bottom-sheet'
import {
  forwardRef,
  useCallback,
  useImperativeHandle,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react'
import { Pressable, StyleSheet, Text, View } from 'react-native'
import { translate } from '../../lib/i18n'
import {
  bookName,
  chapterCount,
  searchVerses,
  type SearchHit,
  type Translation,
} from '../../lib/scripture'
import { fonts, theme, themedStyles, tint } from '../../lib/theme'
import { Icon } from '../Icon'
import { Kicker, UiText } from '../ui'
import { useScheme } from '../../lib/theme-provider'
import { ChapterGrid } from './ChapterGrid'
import { FontSlider, FontSliderScale } from './FontSlider'

export interface ReaderSheetHandle {
  present: () => void
  dismiss: () => void
}

/** Genesis through Malachi. Everything past it is New Testament. */
const OLD_TESTAMENT_LAST = 39
const SNAP_POINTS = ['90%']
const OPTIONS_SNAP_POINTS = ['44%']
const PAD = 20

/**
 * Everything the reader used to scatter across a header row and an inline picker,
 * now behind one icon.
 *
 * The three sections — text size, version, navigate — share one scrollable list so
 * gesture-handler only ever has to coordinate one scroll surface with the sheet's own
 * pan-to-dismiss; a second nested scroller (a book list *inside* a scrolling panel) is
 * what actually breaks that coordination. Which list component is mounted — the book
 * index, a chapter grid, or search hits — swaps with `BOOKS`/search state, but there is
 * only ever one.
 */
export const ReaderSheet = forwardRef<
  ReaderSheetHandle,
  {
    /**
     * Which of the reader's two sheets this is. Tapping the chapter opens `navigate` — books,
     * chapters and search, and nothing else. The sliders icon opens `options` — text size.
     * They used to be one sheet, which put a book list under a text-size slider.
     */
    variant?: 'navigate' | 'options'
    language: Language
    readerLanguage: Language
    translation: Translation | null
    scale: number
    onChangeScale: (next: number) => void
    book: number
    chapter: number
    onNavigate: (book: number, chapter: number, verse?: number) => void
    bookmarked: boolean
    onToggleBookmark: () => void
  }
>(function ReaderSheet(
  {
    variant = 'navigate',
    language,
    readerLanguage,
    translation,
    scale,
    onChangeScale,
    book,
    chapter,
    onNavigate,
    bookmarked,
    onToggleBookmark,
  },
  ref,
) {
  useScheme()
  const sheet = useRef<BottomSheetModal>(null)
  const [pickerBook, setPickerBook] = useState<number | null>(null)
  const [pickerChapters, setPickerChapters] = useState(0)
  const [query, setQuery] = useState('')
  const [hits, setHits] = useState<SearchHit[] | null>(null)
  /** Which testament's books are listed. It opens on the one the reader is in. */
  const [testament, setTestament] = useState<'old' | 'new'>(book <= OLD_TESTAMENT_LAST ? 'old' : 'new')

  useImperativeHandle(ref, () => ({
    present: () => {
      setTestament(book <= OLD_TESTAMENT_LAST ? 'old' : 'new')
      sheet.current?.present()
    },
    dismiss: () => sheet.current?.dismiss(),
  }))

  const reset = useCallback(() => {
    setPickerBook(null)
    setPickerChapters(0)
    setQuery('')
    setHits(null)
  }, [])

  const t = useCallback(
    (key: Parameters<typeof translate>[0]) => translate(key, language),
    [language],
  )

  const runSearch = useCallback(async () => {
    if (!translation || query.trim().length < 2) {
      setHits(null)
      return
    }
    setHits(await searchVerses(translation.code, query))
  }, [translation, query])

  const openBook = useCallback(
    async (index: number) => {
      if (!translation) return
      setPickerBook(index)
      setPickerChapters(await chapterCount(translation.code, index))
    },
    [translation],
  )

  const pickChapter = useCallback(
    (n: number) => {
      if (pickerBook === null) return
      onNavigate(pickerBook, n)
      reset()
      sheet.current?.dismiss()
    },
    [pickerBook, onNavigate, reset],
  )

  const pickHit = useCallback(
    (hit: SearchHit) => {
      onNavigate(hit.book, hit.chapter, hit.verse)
      reset()
      sheet.current?.dismiss()
    },
    [onNavigate, reset],
  )

  const books = useMemo(
    () =>
      BOOKS.filter((b) => (testament === 'old' ? b.index <= OLD_TESTAMENT_LAST : b.index > OLD_TESTAMENT_LAST)),
    [testament],
  )

  const renderBackdrop = useCallback(
    (props: BottomSheetBackdropProps) => (
      <BottomSheetBackdrop {...props} appearsOnIndex={0} disappearsOnIndex={-1} opacity={0.5} />
    ),
    [],
  )

  const previewSize = 15 * scale
  const showingPicker = pickerBook !== null && hits === null

  /* Text size, and only that: the language moved to the reader's header. */
  const optionsControls: ReactNode = (
    <View style={styles.controls}>
      <Section label={t('readerTextSize')} language={language}>
        <View style={styles.sliderRow}>
          <FontSliderScale label="small" />
          <View style={styles.sliderTrack}>
            <FontSlider value={scale} onChange={onChangeScale} />
          </View>
          <FontSliderScale label="large" />
        </View>
        <View style={styles.preview}>
          <Text
            style={[
              styles.previewText,
              {
                fontFamily: fonts(readerLanguage).body,
                fontSize: previewSize,
                lineHeight: Math.round(previewSize * 1.5),
              },
            ]}
          >
            {translate('readerPreviewSample', readerLanguage)}
          </Text>
        </View>
      </Section>
    </View>
  )

  const controls: ReactNode = (
    <View style={styles.controls}>
      <View style={styles.navigateHeader}>
        <Kicker language={language}>{t('readerNavigate')}</Kicker>
        {showingPicker && (
          <Pressable
            accessibilityRole="button"
            hitSlop={8}
            style={styles.backRow}
            onPress={() => setPickerBook(null)}
          >
            <Icon name="chevronLeft" size={15} colour={theme.color.accent} />
            <UiText language={language} size={12.5} colour={theme.color.accent} strong>
              {t('back')}
            </UiText>
          </Pressable>
        )}
      </View>

      <View style={styles.searchRow}>
        <Icon name="search" size={16} colour={theme.color.inkFaint} />
        <BottomSheetTextInput
          style={[styles.search, { fontFamily: fonts(language).body }]}
          value={query}
          onChangeText={(next) => {
            setQuery(next)
            if (next.trim().length === 0) setHits(null)
          }}
          onSubmitEditing={() => void runSearch()}
          returnKeyType="search"
          placeholder={t('readerSearch')}
          placeholderTextColor={theme.color.inkMuted}
        />
        {query.length > 0 && (
          <Pressable
            accessibilityRole="button"
            hitSlop={8}
            onPress={() => {
              setQuery('')
              setHits(null)
            }}
          >
            <Text style={styles.clear}>×</Text>
          </Pressable>
        )}
      </View>

      {!showingPicker && hits === null && (
        <View style={styles.tabs} accessibilityRole="tablist">
          {(['old', 'new'] as const).map((which) => {
            const on = testament === which
            return (
              <Pressable
                key={which}
                accessibilityRole="tab"
                accessibilityState={{ selected: on }}
                style={[styles.tab, on && styles.tabOn]}
                onPress={() => setTestament(which)}
              >
                <UiText language={language} size={13.5} colour={on ? theme.color.accentBright : theme.color.inkSecondary} strong>
                  {t(which === 'old' ? 'oldTestament' : 'newTestament')}
                </UiText>
              </Pressable>
            )
          })}
        </View>
      )}

      {showingPicker && (
        <UiText
          language={language}
          size={13}
          colour={theme.color.inkSecondary}
          strong
          style={styles.chapterHeading}
        >
          {bookName(pickerBook, readerLanguage)}
        </UiText>
      )}
    </View>
  )

  if (variant === 'options') {
    return (
      <BottomSheetModal
        ref={sheet}
        snapPoints={OPTIONS_SNAP_POINTS}
        enablePanDownToClose
        backgroundStyle={styles.sheetBg}
        handleIndicatorStyle={styles.grip}
        backdropComponent={renderBackdrop}
      >
        <BottomSheetScrollView contentContainerStyle={styles.listContent}>
          {optionsControls}
        </BottomSheetScrollView>
      </BottomSheetModal>
    )
  }

  return (
    <BottomSheetModal
      ref={sheet}
      snapPoints={SNAP_POINTS}
      enablePanDownToClose
      keyboardBehavior="interactive"
      keyboardBlurBehavior="restore"
      backgroundStyle={styles.sheetBg}
      handleIndicatorStyle={styles.grip}
      backdropComponent={renderBackdrop}
      onDismiss={reset}
    >
      {hits !== null ? (
        <BottomSheetFlatList
          data={hits}
          keyExtractor={(h) => `${h.book}.${h.chapter}.${h.verse}`}
          contentContainerStyle={styles.listContent}
          ListHeaderComponent={
            <>
              {controls}
              {hits.length === 0 && (
                <UiText
                  language={language}
                  size={13}
                  colour={theme.color.inkFaint}
                  style={styles.noResults}
                >
                  {t('readerNoResults')}
                </UiText>
              )}
            </>
          }
          renderItem={({ item }) => (
            <Pressable
              accessibilityRole="button"
              style={styles.hit}
              onPress={() => pickHit(item)}
            >
              <UiText language={language} size={11.5} colour={theme.color.accent} strong>
                {bookName(item.book, readerLanguage)} {item.chapter}:{item.verse}
              </UiText>
              <Text
                numberOfLines={2}
                style={[styles.hitText, { fontFamily: fonts(readerLanguage).body }]}
              >
                {item.text}
              </Text>
            </Pressable>
          )}
        />
      ) : showingPicker ? (
        <BottomSheetScrollView contentContainerStyle={styles.listContent}>
          {controls}
          <View style={styles.chapterGrid}>
            <ChapterGrid
              count={pickerChapters}
              selected={pickerBook === book ? chapter : 0}
              onSelect={pickChapter}
              language={readerLanguage}
            />
          </View>
        </BottomSheetScrollView>
      ) : (
        <BottomSheetFlatList
          data={books}
          keyExtractor={(item) => String(item.index)}
          contentContainerStyle={styles.listContent}
          ListHeaderComponent={<>{controls}</>}
          renderItem={({ item }) => {
            const on = item.index === book
            return (
              <Pressable
                accessibilityRole="button"
                accessibilityState={{ selected: on }}
                style={[styles.bookRow, on && styles.bookRowOn]}
                onPress={() => void openBook(item.index)}
              >
                <Text
                  style={[
                    styles.bookName,
                    { fontFamily: fonts(readerLanguage).label },
                    on && styles.bookNameOn,
                  ]}
                >
                  {readerLanguage === 'am' ? item.am : item.en}
                </Text>
                <Text style={[styles.bookChevron, on && styles.bookNameOn]}>›</Text>
              </Pressable>
            )
          }}
        />
      )}
    </BottomSheetModal>
  )
})

function Section({
  label,
  language,
  children,
}: {
  label: string
  language: Language
  children: ReactNode
}) {
  return (
    <View style={styles.section}>
      <Kicker language={language} style={styles.sectionLabel}>
        {label}
      </Kicker>
      {children}
    </View>
  )
}

const styles = themedStyles(() => StyleSheet.create({
  sheetBg: {
    backgroundColor: theme.color.bg,
    borderTopLeftRadius: theme.radius.sheet,
    borderTopRightRadius: theme.radius.sheet,
  },
  grip: { backgroundColor: theme.color.line, width: 40 },

  listContent: { paddingBottom: 40 },
  controls: { paddingHorizontal: PAD, gap: 20, paddingTop: 4 },
  section: { gap: 10 },
  sectionLabel: {},

  sliderRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  sliderTrack: { flex: 1 },
  preview: {
    marginTop: 2,
    backgroundColor: theme.color.field,
    borderRadius: 14,
    padding: 14,
  },
  previewText: { color: theme.color.inkBody },

  bookmarkRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 13,
    paddingHorizontal: 16,
    borderRadius: theme.radius.md,
    borderWidth: 1,
    borderColor: theme.color.line,
    backgroundColor: theme.color.surface,
  },
  bookmarkLabel: { flexDirection: 'row', alignItems: 'center', gap: 10 },

  navigateHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: 2,
  },
  backRow: { flexDirection: 'row', alignItems: 'center', gap: 3 },

  searchRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginTop: -8,
    backgroundColor: theme.color.surface,
    borderWidth: 1,
    borderColor: theme.color.line,
    borderRadius: 16,
    paddingHorizontal: 14,
  },
  search: {
    flex: 1,
    paddingVertical: 11,
    fontSize: 15,
    color: theme.color.inputText,
  },
  clear: { fontSize: 18, lineHeight: 20, color: theme.color.inkFaint },

  chapterHeading: { marginTop: -6 },
  chapterGrid: { paddingHorizontal: PAD, paddingTop: 6 },

  /* Two tabs, the chosen one filled: the Old and the New Testament are two lists, not one long one. */
  tabs: {
    flexDirection: 'row',
    backgroundColor: theme.color.panel,
    borderRadius: theme.radius.pill,
    padding: 4,
    marginBottom: 4,
  },
  tab: {
    flex: 1,
    alignItems: 'center',
    paddingVertical: 10,
    borderRadius: theme.radius.pill,
  },
  tabOn: { backgroundColor: theme.color.selected },
  bookRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 13,
    paddingHorizontal: PAD,
    borderBottomWidth: 1,
    borderBottomColor: theme.color.line,
  },
  bookRowOn: { backgroundColor: tint('rgba(94,126,51,.08)') },
  bookName: { fontSize: 14.5, color: theme.color.inkBody, includeFontPadding: false },
  bookNameOn: { color: theme.color.accentDeep },
  bookChevron: { fontSize: 16, color: theme.color.inkFaint },

  noResults: { paddingHorizontal: PAD, paddingTop: 20, textAlign: 'center' },
  hit: {
    paddingHorizontal: PAD,
    paddingVertical: 13,
    borderBottomWidth: 1,
    borderBottomColor: theme.color.line,
    gap: 4,
  },
  hitText: { fontSize: 14, color: theme.color.inkBody },
}))
