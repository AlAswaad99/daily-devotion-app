import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native'
import { useLocalSearchParams, useRouter } from 'expo-router'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { PaperBackdrop } from '../src/components/Backdrop'
import { CommentaryPicker } from '../src/components/CommentaryPicker'
import { CommentaryText } from '../src/components/CommentaryText'
import { Icon } from '../src/components/Icon'
import { BackButton } from '../src/components/ui'
import { readerFontScale } from '../src/data/reader'
import { commentaryFor, commentaryIndex, type CommentarySection } from '../src/lib/commentary'
import { useProfile } from '../src/lib/profile'
import { bookName } from '../src/lib/scripture'
import { fonts, theme, themedStyles } from '../src/lib/theme'
import { useScheme } from '../src/lib/theme-provider'

type Place = { book: number; chapter: number }

const before = (a: Place, b: Place) => a.book < b.book || (a.book === b.book && a.chapter < b.chapter)

/**
 * The commentary, read in full: one chapter at a time, with the Bible one tap away.
 *
 * It opens on the chapter that was being read, at the section for the verse that was at the top of
 * the screen. The title opens the book and chapter picker; the arrows float above the bottom edge as
 * the Bible's do and step through the chapters the commentary has, skipping the few it has not
 * (Leviticus 19, Psalm 108) and stopping at the first and the last. The text size is the one chosen
 * in the Bible's options.
 */
export default function Commentary() {
  useScheme()
  const { profile, language, t } = useProfile()
  const router = useRouter()
  const insets = useSafeAreaInsets()
  const params = useLocalSearchParams<{ book?: string; chapter?: string; verse?: string }>()
  const f = fonts(language)
  const readerLanguage = profile?.reader_language ?? language

  const [here, setHere] = useState<Place>({ book: Number(params.book) || 1, chapter: Number(params.chapter) || 1 })
  const [verse, setVerse] = useState<number | null>(params.verse ? Number(params.verse) : null)
  const [index, setIndex] = useState<Place[]>([])
  const [sections, setSections] = useState<CommentarySection[] | null>(null)
  const [scale, setScale] = useState(1)
  const [picking, setPicking] = useState(false)
  const scroll = useRef<ScrollView>(null)
  /** The section already scrolled to, so a later layout pass does not pull the page back to it. */
  const scrolledTo = useRef<string | null>(null)

  useEffect(() => {
    void readerFontScale().then(setScale)
    void commentaryIndex().then(setIndex)
  }, [])

  useEffect(() => {
    let live = true
    setSections(null)
    void commentaryFor(here.book, here.chapter).then((rows) => live && setSections(rows))
    return () => {
      live = false
    }
  }, [here])

  const go = useCallback((book: number, chapter: number) => {
    setHere({ book, chapter })
    setVerse(null)
    scrolledTo.current = null
    scroll.current?.scrollTo({ y: 0, animated: false })
  }, [])

  /* The chapter on either side that has commentary, whether or not this one does. */
  const previous = useMemo(() => index.filter((p) => before(p, here)).at(-1) ?? null, [index, here])
  const next = useMemo(() => index.find((p) => before(here, p)) ?? null, [index, here])

  /* The section for the verse the reader came from: the last one that starts at or before it. */
  const marked = useMemo(
    () => (verse === null || !sections?.length ? null : (sections.filter((s) => s.verse <= verse).at(-1)?.verse ?? null)),
    [verse, sections],
  )

  return (
    <View style={styles.screen}>
      <PaperBackdrop />

      <View style={[styles.header, { paddingTop: insets.top + 6 }]}>
        <View style={styles.topRow}>
          <BackButton onPress={() => router.back()} label={t('commentaryBible')} />
          <Text style={[styles.kicker, { fontFamily: f.label }]}>{t('commentaryTitle').toUpperCase()}</Text>
        </View>

        <Pressable accessibilityRole="button" style={styles.titleButton} onPress={() => setPicking(true)}>
          <Text style={[styles.title, { fontFamily: fonts(readerLanguage).title }]} numberOfLines={1}>
            {bookName(here.book, readerLanguage)} {here.chapter}
          </Text>
          <Icon name="chevronDown" size={16} colour={theme.color.accent} />
        </Pressable>
        {readerLanguage === 'am' && (
          <Text style={[styles.note, { fontFamily: f.ui }]}>{t('commentaryEnglishOnly')}</Text>
        )}
      </View>

      <ScrollView
        ref={scroll}
        contentContainerStyle={[styles.content, { paddingBottom: insets.bottom + 110 }]}
        showsVerticalScrollIndicator={false}
      >
        {sections === null ? (
          <ActivityIndicator color={theme.color.accent} style={styles.loading} />
        ) : sections.length === 0 ? (
          <Text style={[styles.none, { fontFamily: f.body }]}>{t('commentaryNone')}</Text>
        ) : (
          <CommentaryText
            sections={sections}
            scale={scale}
            marked={marked}
            onMarkedLayout={(y) => {
              const key = `${here.book}.${here.chapter}.${marked}`
              if (scrolledTo.current === key) return
              scrolledTo.current = key
              scroll.current?.scrollTo({ y: Math.max(0, y - 8), animated: false })
            }}
          />
        )}
        <Text style={[styles.source, { fontFamily: f.ui }]}>{t('commentarySource')}</Text>
      </ScrollView>

      {/* Always within reach, as in the Bible; none before the first chapter or after the last. */}
      <View style={[styles.arrows, { bottom: insets.bottom + 14 }]} pointerEvents="box-none">
        {previous ? (
          <Arrow glyph="‹" label={t('readerPrevious')} onPress={() => go(previous.book, previous.chapter)} />
        ) : (
          <View />
        )}
        {next ? (
          <Arrow glyph="›" label={t('readerNext')} onPress={() => go(next.book, next.chapter)} />
        ) : (
          <View />
        )}
      </View>

      <CommentaryPicker
        visible={picking}
        language={language}
        readerLanguage={readerLanguage}
        book={here.book}
        chapter={here.chapter}
        index={index}
        onClose={() => setPicking(false)}
        onSelect={(book, chapter) => {
          setPicking(false)
          go(book, chapter)
        }}
      />
    </View>
  )
}

function Arrow({ glyph, label, onPress }: { glyph: string; label: string; onPress: () => void }) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      hitSlop={8}
      style={({ pressed }) => [styles.arrow, pressed && styles.arrowPressed]}
      onPress={onPress}
    >
      <Text style={styles.arrowGlyph}>{glyph}</Text>
    </Pressable>
  )
}

const styles = themedStyles(() => StyleSheet.create({
  screen: { flex: 1, backgroundColor: theme.color.bg },
  header: { paddingHorizontal: theme.layout.screenPadding, gap: 10, paddingBottom: 10 },
  topRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  kicker: { flex: 1, fontSize: theme.size.kicker, letterSpacing: theme.tracking.kicker, color: theme.color.kicker },
  titleButton: { flexDirection: 'row', alignItems: 'center', gap: 8, alignSelf: 'flex-start', maxWidth: '100%' },
  title: { fontSize: 30, color: theme.color.ink, flexShrink: 1 },
  note: { fontSize: 12, color: theme.color.inkMuted },
  content: { paddingHorizontal: theme.layout.screenPadding, paddingTop: 6 },
  loading: { marginTop: 40 },
  none: { fontSize: 15, color: theme.color.inkMuted, textAlign: 'center', marginTop: 40 },
  source: { fontSize: 11.5, color: theme.color.inkFaint, marginTop: 28, textAlign: 'center', lineHeight: 17 },
  arrows: {
    position: 'absolute',
    left: 18,
    right: 18,
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    zIndex: 5,
  },
  arrow: {
    width: 50,
    height: 50,
    borderRadius: 25,
    backgroundColor: theme.color.selected,
    alignItems: 'center',
    justifyContent: 'center',
    ...theme.shadow.cardBig,
  },
  arrowPressed: { opacity: 0.8 },
  arrowGlyph: { fontSize: 26, lineHeight: 29, color: theme.color.accentBright },
}))
