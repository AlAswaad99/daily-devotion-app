import { useCallback, useEffect, useState } from 'react'
import { LayoutAnimation, Pressable, StyleSheet, Text, View } from 'react-native'
import { formatRef } from '@abide/content'
import type { Language, ScriptureRef } from '@abide/domain'
import { GlassCard } from './GlassCard'
import { Icon } from './Icon'
import { passageVerses, type PassageVerse } from '../lib/passage'
import { lineHeightFor, translate } from '../lib/i18n'
import { fonts, theme, themedStyles } from '../lib/theme'

/**
 * The key verse on frosted glass, with the whole passage one tap below it.
 *
 * The design shows the verse *text*; the content pipeline stores references only, so the
 * text is fetched from the bundled scripture database and the card shows nothing but the
 * "Read more" row when that language has no bundled translation.
 *
 * "Read more" opens the devotion's full passage in place, so reading the verses no longer
 * means leaving the devotion for the Bible tab and finding the way back. It loads on first
 * open rather than with the page: most people read the devotion first.
 */
export function KeyVerseCard({
  reference,
  passage,
  language,
  readerLanguage,
  onOpenBible,
}: {
  /** Absent when the devotion has no key verse of its own; the passage still opens. */
  reference: ScriptureRef | null
  /** The devotion's passage. Absent when there is nothing beyond the key verse to open. */
  passage: ScriptureRef | null
  language: Language
  /** Scripture comes in the member's reading language, which can differ from the UI. */
  readerLanguage: Language
  /** Offered only when the passage text is not bundled, as the way to read it elsewhere. */
  onOpenBible?: () => void
}) {
  const [verse, setVerse] = useState<string | null>(null)
  const [expanded, setExpanded] = useState(false)
  const [verses, setVerses] = useState<PassageVerse[] | null | undefined>(undefined)
  const f = fonts(language)
  const t = (key: Parameters<typeof translate>[0]) => translate(key, language)

  useEffect(() => {
    if (!reference) return
    let cancelled = false
    void passageVerses(readerLanguage, reference).then((picked) => {
      if (cancelled) return
      const text = (picked ?? []).map((v) => v.text).join(' ')
      setVerse(text.length > 0 ? text : null)
    })
    return () => {
      cancelled = true
    }
  }, [reference, readerLanguage])

  const toggle = useCallback(() => {
    LayoutAnimation.configureNext(LayoutAnimation.Presets.easeInEaseOut)
    setExpanded((open) => !open)
  }, [])

  // Loaded the first time it is opened, then kept.
  useEffect(() => {
    if (!expanded || verses !== undefined || !passage) return
    let cancelled = false
    void passageVerses(readerLanguage, passage).then((picked) => {
      if (!cancelled) setVerses(picked)
    })
    return () => {
      cancelled = true
    }
  }, [expanded, verses, passage, readerLanguage])

  const showChapter = passage?.chapterEnd != null

  return (
    <GlassCard>
      {verse !== null && (
        <Text
          style={[
            styles.verse,
            { fontFamily: f.italic, lineHeight: lineHeightFor(language, 17) },
          ]}
        >
          “{verse}”
        </Text>
      )}

      {passage && (
        <>
          {verse !== null && <View style={styles.rule} />}
          <Pressable
            accessibilityRole="button"
            accessibilityState={{ expanded }}
            style={styles.more}
            onPress={toggle}
          >
            <Text style={[styles.moreLabel, { fontFamily: f.label }]}>
              {expanded ? t('showLess') : t('readMore')}
            </Text>
            <View style={[styles.chevron, expanded && styles.chevronUp]}>
              <Icon name="chevronDown" size={15} colour={theme.color.accentDeep} />
            </View>
          </Pressable>

          {expanded && (
            <View style={styles.passage}>
              {verses === undefined && <Text style={[styles.note, { fontFamily: f.ui }]}>…</Text>}

              {verses === null && (
                <View style={styles.missing}>
                  <Text style={[styles.note, { fontFamily: f.ui }]}>{t('passageUnavailable')}</Text>
                  {onOpenBible && (
                    <Pressable accessibilityRole="button" style={styles.openBible} onPress={onOpenBible}>
                      <Text style={[styles.moreLabel, { fontFamily: f.label }]}>{t('openInBible')}</Text>
                    </Pressable>
                  )}
                </View>
              )}

              {verses?.map((v) => (
                <Text
                  key={`${v.chapter}:${v.verse}`}
                  style={[
                    styles.line,
                    { fontFamily: fonts(readerLanguage).body, lineHeight: lineHeightFor(readerLanguage, 16.5) },
                  ]}
                >
                  <Text style={[styles.num, { fontFamily: f.labelStrong }]}>
                    {showChapter ? `${v.chapter}:${v.verse}` : v.verse}
                    {'  '}
                  </Text>
                  {v.text}
                </Text>
              ))}

              {verses && verses.length > 0 && (
                <Text style={[styles.ref, { fontFamily: f.uiMedium }]}>
                  {formatRef(passage, language)}
                </Text>
              )}
            </View>
          )}
        </>
      )}
    </GlassCard>
  )
}

const styles = themedStyles(() => StyleSheet.create({
  verse: { fontSize: 17, color: theme.color.ink },
  rule: { height: StyleSheet.hairlineWidth, backgroundColor: theme.color.line, marginTop: 16 },
  more: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingTop: 14,
  },
  moreLabel: { fontSize: 13.5, color: theme.color.accentDeep },
  chevron: {
    width: 28,
    height: 28,
    borderRadius: 14,
    backgroundColor: theme.color.tagBg,
    alignItems: 'center',
    justifyContent: 'center',
  },
  chevronUp: { transform: [{ rotate: '180deg' }] },
  passage: { marginTop: 14, gap: 10 },
  line: { fontSize: 16.5, color: theme.color.inkBody },
  num: { fontSize: 11, color: theme.color.accent },
  note: { fontSize: 13, color: theme.color.inkMuted },
  missing: { gap: 10, alignItems: 'flex-start' },
  openBible: {
    paddingVertical: 8,
    paddingHorizontal: 14,
    borderRadius: theme.radius.pill,
    backgroundColor: theme.color.tagBg,
  },
  ref: { fontSize: 12, color: theme.color.inkMuted, textAlign: 'right', marginTop: 4 },
}))
