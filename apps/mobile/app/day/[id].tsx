import { formatRef } from '@abide/content'
import { meetsCompletionBar } from '@abide/domain'
import AsyncStorage from '@react-native-async-storage/async-storage'
import { useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router'
import { useCallback, useEffect, useRef, useState } from 'react'
import { ActivityIndicator, AppState, Pressable, StyleSheet, Text, View, type NativeScrollEvent, type NativeSyntheticEvent } from 'react-native'
import { RevealScrollView } from '../../src/components/RevealScrollView'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { PaperBackdrop } from '../../src/components/Backdrop'
import { ElfieCard } from '../../src/components/ElfieCard'
import { Icon } from '../../src/components/Icon'
import { KeyVerseCard } from '../../src/components/KeyVerseCard'
import { PrimaryButton } from '../../src/components/PrimaryButton'
import { SectionAside, SectionTitle } from '../../src/components/SectionTitle'
import { SummaryQuestions } from '../../src/components/SummaryQuestions'
import { ThemeToggleButton } from '../../src/components/ThemeControls'
import { BackButton, Body, Kicker, Title } from '../../src/components/ui'
import {
  completeDay,
  getCompletion,
  getDay,
  getReflections,
  getSummaryQuestions,
  isFavourite,
  saveReflection,
  toggleFavourite,
  type LocalDay,
} from '../../src/data/repository'
import { listDevotionNotes, listVerseNotesWithin, type Note } from '../../src/data/notes'
import { WEEKDAYS, translate } from '../../src/lib/i18n'
import { notePreview, spanOf, spanRef } from '../../src/lib/notes-model'
import { log } from '../../src/lib/log'
import { useProfile } from '../../src/lib/profile'
import { fonts, theme, themedStyles, tint } from '../../src/lib/theme'
import { useScheme } from '../../src/lib/theme-provider'

interface SummaryQuestion {
  ordinal: number
  question_en: string
  question_am: string
}

/** Reading time is checkpointed so progress survives an app kill. */
const CHECKPOINT_MS = 10_000
const progressKey = (dayId: string) => `abide.reading.${dayId}`

/**
 * A devotion, read.
 *
 * A title, the verse range straight under it, then the devotion in four parts that each
 * open with an icon: the devotion itself, the key verse on glass (with the whole passage
 * under "Read more"), the prayer, and the cross references. Finishing is its own page —
 * the reflection — so reading stays reading.
 */
export default function DevotionDetail() {
  useScheme()
  const { id } = useLocalSearchParams<{ id: string }>()
  const { profile, language, t, today, refresh } = useProfile()
  const router = useRouter()
  const insets = useSafeAreaInsets()

  const [day, setDay] = useState<LocalDay | null>(null)
  const [questions, setQuestions] = useState<SummaryQuestion[]>([])
  const [completedMethod, setCompletedMethod] = useState<string | null>(null)
  const [reflections, setReflections] = useState<Record<number, string>>({})
  const [favourite, setFavourite] = useState(false)
  /** Notes the member added beside the reflection, and their verse notes on this passage. */
  const [notes, setNotes] = useState<Note[]>([])
  const [passageNotes, setPassageNotes] = useState<Note[]>([])
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const [scrollDepth, setScrollDepth] = useState(0)
  /** Elfie's "finished already?" card, and which finish it leads to. */
  const [earlyCard, setEarlyCard] = useState<'finish' | 'done' | null>(null)
  const [seconds, setSeconds] = useState(0)
  /** Foregrounded seconds only — the timer pauses on background and resumes. */
  const foregrounded = useRef(true)

  useEffect(() => {
    const sub = AppState.addEventListener('change', (state) => {
      foregrounded.current = state === 'active'
    })
    const tick = setInterval(() => {
      if (foregrounded.current) setSeconds((s) => s + 1)
    }, 1000)
    return () => {
      sub.remove()
      clearInterval(tick)
    }
  }, [])

  useEffect(() => {
    let cancelled = false
    void (async () => {
      const row = await getDay(id)
      if (cancelled) return
      setDay(row)

      if (row?.kind === 'summary') {
        const qs = await getSummaryQuestions(row.book_id)
        if (!cancelled) setQuestions(qs)
      }

      const [done, written, starred] = await Promise.all([
        getCompletion(id),
        getReflections(id),
        isFavourite(id),
      ])
      if (!cancelled) {
        setCompletedMethod(done?.method ?? null)
        setReflections(Object.fromEntries(written.map((r) => [r.question_ordinal, r.body])))
        setFavourite(starred)
        setLoading(false)
      }
    })()
    return () => {
      cancelled = true
    }
  }, [id])

  /* Reloaded whenever the page is shown again, so a note written and saved is already here. */
  const passage = day?.passage ?? null
  useFocusEffect(
    useCallback(() => {
      if (!id) return
      let cancelled = false
      void (async () => {
        const [added, near] = await Promise.all([
          // The devotion reads whether or not its notes can be loaded.
          listDevotionNotes(id).catch(() => [] as Note[]),
          passage ? listVerseNotesWithin(passage).catch(() => [] as Note[]) : Promise.resolve([] as Note[]),
        ])
        if (cancelled) return
        setNotes(added)
        setPassageNotes(near)
      })()
      return () => {
        cancelled = true
      }
    }, [id, passage]),
  )

  // Reading time is checkpointed locally every 10s, so closing the app halfway
  // through a devotion does not reset the progress toward the completion bar.
  useEffect(() => {
    if (!id) return
    let cancelled = false
    void AsyncStorage.getItem(progressKey(id)).then((stored) => {
      if (!cancelled && stored) setSeconds((s) => Math.max(s, Number(stored) || 0))
    })
    return () => {
      cancelled = true
    }
  }, [id])

  useEffect(() => {
    if (!id || completedMethod) return
    const timer = setInterval(() => {
      void AsyncStorage.setItem(progressKey(id), String(seconds))
    }, CHECKPOINT_MS)
    return () => clearInterval(timer)
  }, [id, seconds, completedMethod])

  const onScroll = useCallback((e: NativeSyntheticEvent<NativeScrollEvent>) => {
    const { contentOffset, layoutMeasurement, contentSize } = e.nativeEvent
    const reachable = Math.max(contentSize.height - layoutMeasurement.height, 1)
    const depth = Math.min(1, Math.max(0, contentOffset.y / reachable))
    setScrollDepth((current) => Math.max(current, depth))
  }, [])

  const submit = useCallback(
    async (confirmedEarly: boolean) => {
      if (!day) return
      setSaving(true)
      setError(null)

      try {
        // Local write, queued for the server. Never blocks on the network: a
        // devotion read in airplane mode is finished the moment Done is tapped.
        await completeDay({
          id: day.id,
          scheduledDate: day.scheduled_date,
          readingSeconds: seconds,
          scrollDepth: scrollDepth,
          confirmedEarly,
        })
        await AsyncStorage.removeItem(progressKey(day.id))
        await refresh()
        /*
         * A summary is the last thing in a series, so finishing one ends the series
         * rather than returning to it. `replace` because the reader is not somewhere
         * to come back to from the celebration.
         */
        if (day.kind === 'summary') router.replace(`/series/${day.book_id}/complete`)
        else router.back()
      } catch (e) {
        log.error('devotion', 'could not record completion', e)
        setError(e instanceof Error ? e.message : String(e))
      } finally {
        setSaving(false)
      }
    },
    [day, seconds, scrollDepth, refresh, router],
  )

  const onDone = useCallback(() => {
    if (!day) return
    const met = meetsCompletionBar({
      scrollDepth,
      foregroundSeconds: seconds,
      expectedSeconds: day.expected_seconds,
    })

    // Done is always tappable. If the bar is not met we ask once, and record it —
    // the flag is analytics signal, never a penalty.
    if (met) {
      void submit(false)
      return
    }

    setEarlyCard('done')
  }, [day, scrollDepth, seconds, submit])

  /*
   * The reflection is its own page now. What the reading page knows — how long it was
   * open and how far down it went — has to travel with the member, because the completion
   * is recorded there, not here.
   */
  const openFinish = useCallback(
    (early: boolean) => {
      if (!day) return
      router.push({
        pathname: '/finish/[id]',
        params: {
          id: day.id,
          seconds: String(seconds),
          depth: String(scrollDepth),
          early: early ? '1' : '0',
        },
      })
    },
    [day, router, seconds, scrollDepth],
  )

  /*
   * Finish is always tappable. If the completion bar is not met Elfie asks once here — where
   * "keep reading" has somewhere to go back to — and the answer travels to the next page.
   */
  const onFinish = useCallback(() => {
    if (!day) return
    const met = meetsCompletionBar({
      scrollDepth,
      foregroundSeconds: seconds,
      expectedSeconds: day.expected_seconds,
    })
    if (met) {
      openFinish(false)
      return
    }
    setEarlyCard('finish')
  }, [day, scrollDepth, seconds, openFinish])

  const openBible = useCallback(() => {
    if (!day?.passage) return
    router.push({
      pathname: '/(tabs)/bible',
      params: {
        book: String(day.passage.book),
        chapter: String(day.passage.chapter),
        /*
         * The passage itself is highlighted, as a cross reference's verse is. A passage that runs
         * into the next chapter highlights the rest of this one; the reader holds one chapter.
         */
        ...(day.passage.verseStart
          ? {
              verse: String(day.passage.verseStart),
              verseEnd: String(
                day.passage.chapterEnd != null
                  ? 999
                  : (day.passage.verseEnd ?? day.passage.verseStart),
              ),
            }
          : {}),
        fromDay: day.id,
      },
    })
  }, [day, router])

  if (loading) {
    return (
      <View style={styles.centered}>
        <PaperBackdrop />
        <ActivityIndicator color={theme.color.accent} />
      </View>
    )
  }
  if (!day) {
    return (
      <View style={styles.centered}>
        <PaperBackdrop />
        <Text style={styles.error}>{error ?? t('noDevotionToday')}</Text>
      </View>
    )
  }
  // Defensive: DayRow disables the tap on a locked day, but a stale deep link or
  // notification could still land here directly — before its own date, purpose/
  // prayer/passage are empty strings, not something to render as a devotion.
  if (day.locked) {
    return (
      <View style={styles.centered}>
        <PaperBackdrop />
        <Text style={styles.error}>{t('dayLocked')}</Text>
      </View>
    )
  }

  const f = fonts(language)
  const pick = (en: string, am: string) => (language === 'am' ? am : en)
  const isBackfill = today !== null && day.scheduled_date < today
  const isSummary = day.kind === 'summary'
  const readerLanguage = profile?.reader_language ?? language
  const keyVerse = day.key_verses[0] ?? null

  /*
   * The kicker names where you are in the series — or, for today's reading, what day it
   * is. Both are the design's; it draws "JOHN · PART 2" on an older day and
   * "FRIDAY READING" on the current one.
   */
  const weekday = WEEKDAYS[language][new Date(`${day.scheduled_date}T00:00:00`).getDay()]
  const kicker = isSummary
    ? translate('summaryKicker', language)
    : day.scheduled_date === today
      ? `${weekday} · ${translate('readingWord', language)}`
      : `${pick(day.book_title_en ?? '', day.book_title_am ?? '').toUpperCase()} · ${translate('partWord', language, { n: day.day_number })}`

  return (
    <View style={styles.screen}>
      <PaperBackdrop />

      <RevealScrollView
        contentContainerStyle={[
          styles.content,
          { paddingTop: insets.top, paddingBottom: insets.bottom + 40 },
        ]}
        onScroll={onScroll}
        scrollEventThrottle={64}
        showsVerticalScrollIndicator={false}
      >
        <View style={styles.header}>
          <BackButton onPress={() => router.back()} label={t('back')} />
          <Kicker language={language} style={styles.headerKicker}>
            {kicker}
          </Kicker>
          <ThemeToggleButton language={language} />
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={favourite ? t('readerUnbookmark') : t('readerBookmark')}
            hitSlop={8}
            style={styles.star}
            onPress={() => void toggleFavourite(day.id).then(setFavourite)}
          >
            <Text style={[styles.starGlyph, favourite && styles.starOn]}>
              {favourite ? '★' : '☆'}
            </Text>
          </Pressable>
        </View>

        <View style={styles.body}>
          <Title
            language={language}
            size={isSummary ? 36 : 40}
            accessibilityRole="header"
            style={styles.title}
          >
            {isSummary
              ? pick(day.book_title_en ?? '', day.book_title_am ?? '')
              : pick(day.topic_en, day.topic_am)}
          </Title>

          {isSummary ? (
            <Body
              language={language}
              size={15.5}
              colour={theme.color.inkSecondary}
              style={styles.lede}
            >
              {t('summaryLede')}
            </Body>
          ) : (
            <>
              {/*
               * The verse range, where it can be seen: right under the title, at a size
               * that reads, with the book icon so it is plainly "what we are reading".
               * It used to be a small spaced-out line above the title.
               */}
              {day.passage && (
                <Pressable
                  accessibilityRole="link"
                  accessibilityLabel={formatRef(day.passage, language)}
                  accessibilityHint={t('openInBible')}
                  hitSlop={8}
                  style={styles.rangeRow}
                  onPress={openBible}
                >
                  <Icon name="bible" size={19} colour={theme.color.accentDeep} />
                  <Text style={[styles.range, { fontFamily: f.labelStrong }]}>
                    {formatRef(day.passage, language)}
                  </Text>
                  <Icon name="chevronRight" size={16} colour={theme.color.accentDeep} />
                </Pressable>
              )}
              <Text style={[styles.meta, { fontFamily: f.uiMedium }]}>
                {[
                  // pick(day.book_title_en ?? '', day.book_title_am ?? ''),
                  translate('partWord', language, { n: day.day_number }),
                  translate('minutesRead', language, {
                    n: Math.max(1, Math.round(day.expected_seconds / 60)),
                  }),
                  isBackfill ? t('backfilled') : null,
                ]
                  .filter(Boolean)
                  .join(' · ')}
              </Text>
            </>
          )}

          {day.kind === 'devotion' && (
            <>
              <View style={styles.section}>
                <SectionTitle icon="devotionLeaf" language={language}>
                  {t('sectionAbout')}
                </SectionTitle>
                <Body language={language} size={17.5} colour={theme.color.inkBody}>
                  {pick(day.purpose_en, day.purpose_am)}
                </Body>
              </View>

              {(keyVerse || day.passage) && (
                <View style={styles.section}>
                  <SectionTitle
                    icon="quote"
                    language={language}
                    right={
                      keyVerse ? (
                        <SectionAside language={language}>
                          {formatRef(keyVerse, language)}
                        </SectionAside>
                      ) : undefined
                    }
                  >
                    {t('sectionKeyVerse')}
                  </SectionTitle>
                  <KeyVerseCard
                    reference={keyVerse}
                    passage={day.passage}
                    language={language}
                    readerLanguage={readerLanguage}
                    onOpenBible={openBible}
                  />
                </View>
              )}

              {pick(day.prayer_en, day.prayer_am).trim().length > 0 && (
                <View style={styles.section}>
                  <SectionTitle
                    icon="heart"
                    language={language}
                    right={
                      /* Straight into the timer: the prayer is a thing to sit with, not only read. */
                      <Pressable
                        accessibilityRole="button"
                        style={styles.prayNow}
                        onPress={() => router.push('/(tabs)/focus')}
                      >
                        <Icon name="focus" size={14} colour={theme.color.accentDeep} />
                        <Text style={[styles.prayNowText, { fontFamily: f.label }]}>
                          {t('prayNow')}
                        </Text>
                      </Pressable>
                    }
                  >
                    {t('prayer')}
                  </SectionTitle>
                  <Body language={language} size={17.5} colour={theme.color.inkBody}>
                    {pick(day.prayer_en, day.prayer_am)}
                  </Body>
                </View>
              )}

              {day.cross_refs.length > 0 && (
                <View style={styles.section}>
                  <SectionTitle icon="link" language={language}>
                    {t('crossReferences')}
                  </SectionTitle>
                  <View style={styles.refRow}>
                    {day.cross_refs.map((ref, i) => (
                      /*
                       * The reference travels as numbers rather than as its printed
                       * form: the reader resolves a canonical book index, and
                       * re-parsing a string we already parsed at import would be a
                       * second chance to disagree with ourselves.
                       */
                      <Pressable
                        accessibilityRole="button"
                        key={i}
                        style={styles.refChip}
                        onPress={() =>
                          router.push({
                            pathname: '/(tabs)/bible',
                            params: {
                              book: String(ref.book),
                              chapter: String(ref.chapter),
                              ...(ref.verseStart ? { verse: String(ref.verseStart) } : {}),
                              fromDay: day.id,
                            },
                          })
                        }
                      >
                        <Text style={[styles.refChipText, { fontFamily: f.label }]}>
                          {formatRef(ref, language)}
                        </Text>
                      </Pressable>
                    ))}
                  </View>
                </View>
              )}

              {/* What the member has added beside the reflection, and their notes on these verses. */}
              <View style={styles.section}>
                <SectionTitle icon="note" language={language}>
                  {t('devotionNotesTitle')}
                </SectionTitle>
                {notes.map((n) => (
                  <Pressable
                    key={n.id}
                    accessibilityRole="button"
                    style={styles.noteRow}
                    onPress={() => router.push(`/note/${n.id}`)}
                  >
                    <Text style={[styles.noteRowText, { fontFamily: f.body }]} numberOfLines={3}>
                      {notePreview(n, 200)}
                    </Text>
                    <Icon name="chevronRight" size={14} colour={theme.color.inkMuted} />
                  </Pressable>
                ))}
                <Pressable
                  accessibilityRole="button"
                  style={styles.noteAdd}
                  onPress={() =>
                    router.push({ pathname: '/note/[id]', params: { id: 'new', kind: 'devotion', day: day.id } })
                  }
                >
                  <Icon name="plus" size={16} colour={theme.color.accentDeep} />
                  <Text style={[styles.noteAddText, { fontFamily: f.uiMedium }]}>{t('devotionNoteAdd')}</Text>
                </Pressable>

                {passageNotes.length > 0 && (
                  <View style={styles.passageNotes}>
                    <Kicker language={language}>{t('noteRelatedVerseNotes')}</Kicker>
                    {passageNotes.map((n) => {
                      const span = spanOf(n)
                      return (
                        <Pressable
                          key={n.id}
                          accessibilityRole="button"
                          style={styles.noteRow}
                          onPress={() => router.push(`/note/${n.id}`)}
                        >
                          <View style={styles.noteRowMain}>
                            {span !== null && (
                              <Text style={[styles.noteRowRef, { fontFamily: f.label }]}>
                                {formatRef(spanRef(span), readerLanguage)}
                              </Text>
                            )}
                            <Text style={[styles.noteRowText, { fontFamily: f.body }]} numberOfLines={2}>
                              {notePreview(n, 140)}
                            </Text>
                          </View>
                          <Icon name="chevronRight" size={14} colour={theme.color.inkMuted} />
                        </Pressable>
                      )
                    })}
                  </View>
                )}
              </View>
            </>
          )}

          {isSummary && (
            <View style={styles.summary}>
              <SummaryQuestions
                questions={questions}
                answers={reflections}
                language={language}
                onAnswer={(ordinal, text) => {
                  setReflections((r) => ({ ...r, [ordinal]: text }))
                  return saveReflection(day.id, ordinal, text)
                }}
              />
            </View>
          )}

          {error !== null && <Text style={styles.error}>{error}</Text>}

          <View style={styles.footer}>
            {completedMethod ? (
              <>
                <Pressable
                  accessibilityRole="button"
                  /* Only the summary has somewhere to go; elsewhere this stays a label. */
                  disabled={!isSummary}
                  style={styles.doneAlready}
                  onPress={() => router.replace(`/series/${day.book_id}/complete`)}
                >
                  <Text style={[styles.doneAlreadyText, { fontFamily: f.label }]}>
                    ✓ {completedMethod === 'repair' ? t('repaired') : t('completed')}
                  </Text>
                </Pressable>
                {!isSummary && (
                  <Pressable
                    accessibilityRole="button"
                    style={styles.editReflection}
                    onPress={() => openFinish(false)}
                  >
                    <Text style={[styles.editReflectionText, { fontFamily: f.label }]}>
                      {t('editReflection')}
                    </Text>
                  </Pressable>
                )}
              </>
            ) : (
              <PrimaryButton
                language={language}
                label={isSummary ? t('finishSeries') : t('finishDevotion')}
                arrow
                glow={false}
                busy={saving}
                onPress={isSummary ? onDone : onFinish}
              />
            )}
          </View>
        </View>
      </RevealScrollView>

      <ElfieCard
        visible={earlyCard !== null}
        language={language}
        mood="waiting"
        title={t('elfieEarlyTitle')}
        body={t('elfieEarlyBody', { seconds })}
        primary={{ label: t('elfieStay'), onPress: () => setEarlyCard(null) }}
        secondary={{
          label: t('elfieFinishAnyway'),
          onPress: () => {
            const which = earlyCard
            setEarlyCard(null)
            if (which === 'done') void submit(true)
            else openFinish(true)
          },
        }}
        onClose={() => setEarlyCard(null)}
      />
    </View>
  )
}

const styles = themedStyles(() =>
  StyleSheet.create({
    screen: { flex: 1, backgroundColor: theme.color.bg },
    centered: { flex: 1, alignItems: 'center', justifyContent: 'center' },
    content: { paddingBottom: 130 },

    header: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 14,
      paddingHorizontal: 22,
      paddingBottom: 12,
    },
    headerKicker: { flex: 1 },
    star: {
      width: 38,
      height: 38,
      borderRadius: 19,
      backgroundColor: theme.color.surface,
      borderWidth: 1,
      borderColor: theme.color.line,
      alignItems: 'center',
      justifyContent: 'center',
    },
    starGlyph: { fontSize: 17, lineHeight: 20, color: theme.color.inkMuted },
    starOn: { color: theme.color.flame },

    body: { paddingHorizontal: 26, paddingTop: 4 },
    title: { marginTop: 7 },
    meta: { marginTop: 8, fontSize: 12, color: theme.color.inkMuted },
    lede: { marginTop: 8 },

    rangeRow: {
      flexDirection: 'row',
      alignItems: 'center',
      alignSelf: 'flex-start',
      gap: 9,
      marginTop: 14,
      paddingVertical: 9,
      paddingHorizontal: 14,
      borderRadius: theme.radius.pill,
      backgroundColor: theme.color.tagBg,
    },
    range: { fontSize: 17, color: theme.color.accentDeep },

    section: { marginTop: 30, gap: 14 },
    prayNow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 6,
      paddingVertical: 6,
      paddingHorizontal: 12,
      borderRadius: theme.radius.pill,
      backgroundColor: theme.color.tagBg,
    },
    prayNowText: { fontSize: 12, color: theme.color.accentDeep },

    refRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
    refChip: {
      paddingVertical: 7,
      paddingHorizontal: 14,
      borderRadius: theme.radius.pillSoft,
      backgroundColor: theme.color.tagBg,
    },
    refChipText: { fontSize: 12, color: theme.color.accentDeep },
    noteRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 10,
      paddingVertical: 12,
      paddingHorizontal: 14,
      borderRadius: theme.radius.md,
      backgroundColor: theme.color.surface,
      borderWidth: 1,
      borderColor: theme.color.line,
    },
    noteRowMain: { flex: 1, gap: 2 },
    noteRowRef: { fontSize: 11.5, color: theme.color.accent },
    noteRowText: { flex: 1, fontSize: 15, color: theme.color.inkBody },
    noteAdd: {
      flexDirection: 'row',
      alignItems: 'center',
      alignSelf: 'flex-start',
      gap: 8,
      paddingVertical: 10,
      paddingHorizontal: 16,
      borderRadius: theme.radius.pillSoft,
      backgroundColor: theme.color.tagBg,
    },
    noteAddText: { fontSize: 13.5, color: theme.color.accentDeep },
    passageNotes: { gap: 8, marginTop: 6 },

    summary: { marginTop: 22 },

    footer: { marginTop: 30, gap: 10 },
    doneAlready: {
      height: theme.layout.ctaHeight,
      borderRadius: theme.radius.md,
      backgroundColor: tint('rgba(94,126,51,.13)'),
      alignItems: 'center',
      justifyContent: 'center',
    },
    doneAlreadyText: { fontSize: 14.5, color: theme.color.accentDeep },
    editReflection: { alignItems: 'center', paddingVertical: 10 },
    editReflectionText: { fontSize: 13.5, color: theme.color.accentDeep },
    error: { marginTop: 16, color: theme.color.danger, textAlign: 'center' },
  }),
)
