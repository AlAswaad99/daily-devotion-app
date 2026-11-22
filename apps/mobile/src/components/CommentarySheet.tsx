import { useEffect, useRef, useState } from 'react'
import { ActivityIndicator, Modal, Pressable, ScrollView, StyleSheet, Text, View, useWindowDimensions } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import type { Language } from '@abide/domain'
import { CommentaryText } from './CommentaryText'
import { Icon } from './Icon'
import { PrimaryButton } from './PrimaryButton'
import { commentaryFor, type CommentarySection } from '../lib/commentary'
import { translate } from '../lib/i18n'
import { bookName } from '../lib/scripture'
import { fonts, theme, themedStyles, tint } from '../lib/theme'

/**
 * A quick look at the commentary on the chapter being read, without leaving it: a sheet that rises
 * over the Bible, scrolls, and ends in the way to the whole commentary. The commentary is English;
 * a member reading the Amharic Bible is told so, once, at the top.
 */
export function CommentarySheet({
  visible,
  language,
  readerLanguage,
  book,
  chapter,
  verse,
  onClose,
  onOpen,
}: {
  visible: boolean
  /** The app's language, for the words around the commentary. */
  language: Language
  /** The Bible being read, for the name of the book. */
  readerLanguage: Language
  book: number
  chapter: number
  /** The verse at the top of the Bible, so the sheet can start at the section that speaks to it. */
  verse: number | null
  onClose: () => void
  onOpen: () => void
}) {
  const f = fonts(language)
  const insets = useSafeAreaInsets()
  const { height } = useWindowDimensions()
  const t = (key: Parameters<typeof translate>[0], vars?: Record<string, string | number>) =>
    translate(key, language, vars)

  const [sections, setSections] = useState<CommentarySection[] | null>(null)
  const scroll = useRef<ScrollView>(null)
  /** The section already scrolled to, so a later layout pass (the text loading in) cannot undo the reader's own scrolling. */
  const scrolledTo = useRef<string | null>(null)

  useEffect(() => {
    if (!visible) {
      scrolledTo.current = null
      return
    }
    let live = true
    setSections(null)
    void commentaryFor(book, chapter).then((rows) => live && setSections(rows))
    return () => {
      live = false
    }
  }, [visible, book, chapter])

  /* The section that speaks to the verse being read: the last one that starts at or before it. */
  const marked =
    verse === null || !sections?.length
      ? null
      : (sections.filter((s) => s.verse <= verse).at(-1)?.verse ?? null)

  return (
    <Modal visible={visible} transparent animationType="slide" statusBarTranslucent navigationBarTranslucent onRequestClose={onClose}>
      <View style={styles.scrim}>
        {/* A sibling of the sheet, not its parent: a pressable around the sheet takes the scroll gestures. */}
        <Pressable style={StyleSheet.absoluteFill} onPress={onClose} accessibilityRole="button" accessibilityLabel={t('cancel')} />
        <View style={[styles.sheet, { height: Math.round(height * 0.82), paddingBottom: 16 + insets.bottom }]}>
          <View style={styles.grabber} />
          <View style={styles.head}>
            <Icon name="commentary" size={22} colour={theme.color.accent} />
            <View style={styles.headText}>
              <Text style={[styles.title, { fontFamily: f.title }]} accessibilityRole="header">
                {t('commentaryTitle')}
              </Text>
              <Text style={[styles.where, { fontFamily: f.label }]}>
                {bookName(book, readerLanguage)} {chapter}
              </Text>
            </View>
            <Pressable accessibilityRole="button" accessibilityLabel={t('cancel')} hitSlop={10} onPress={onClose}>
              <Text style={styles.close}>×</Text>
            </Pressable>
          </View>

          {readerLanguage === 'am' && (
            <Text style={[styles.note, { fontFamily: f.ui }]}>{t('commentaryEnglishOnly')}</Text>
          )}

          <ScrollView
            ref={scroll}
            style={styles.scroll}
            contentContainerStyle={styles.content}
            showsVerticalScrollIndicator={false}
            nestedScrollEnabled
          >
            {sections === null ? (
              <ActivityIndicator color={theme.color.accent} style={styles.loading} />
            ) : sections.length === 0 ? (
              <Text style={[styles.none, { fontFamily: f.body }]}>{t('commentaryNone')}</Text>
            ) : (
              <CommentaryText
                sections={sections}
                marked={marked}
                onMarkedLayout={(y) => {
                  const key = `${book}.${chapter}.${marked}`
                  if (scrolledTo.current === key) return
                  scrolledTo.current = key
                  scroll.current?.scrollTo({ y: Math.max(0, y - 8), animated: false })
                }}
              />
            )}
          </ScrollView>

          <View style={styles.actions}>
            <PrimaryButton language={language} label={t('commentaryOpen')} glow={false} onPress={onOpen} />
          </View>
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
  head: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  headText: { flex: 1 },
  title: { fontSize: 22, color: theme.color.ink },
  where: { fontSize: 12.5, color: theme.color.inkMuted, marginTop: 1 },
  close: { fontSize: 28, color: theme.color.inkMuted, paddingHorizontal: 6 },
  note: { fontSize: 12, color: theme.color.inkMuted, marginTop: 8 },
  scroll: { flex: 1, marginTop: 12 },
  content: { paddingBottom: 12 },
  loading: { marginVertical: 30 },
  none: { fontSize: 15, color: theme.color.inkMuted, textAlign: 'center', paddingVertical: 28 },
  actions: { marginTop: 10 },
}))
