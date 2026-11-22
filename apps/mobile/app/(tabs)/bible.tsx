import { useCallback, useEffect, useRef, useState } from 'react'
import {
  ActivityIndicator, BackHandler, FlatList, Platform, Pressable, StyleSheet, Text, View,
} from 'react-native'
import { useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router'
import Animated, { Easing, useAnimatedStyle, useReducedMotion, useSharedValue, withTiming } from 'react-native-reanimated'
import { Gesture, GestureDetector } from 'react-native-gesture-handler'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import type { Language } from '@abide/domain'
import { useProfile } from '../../src/lib/profile'
import { useNavVisibility } from '../../src/lib/nav-visibility'
import { supabase } from '../../src/lib/supabase'
import { alert } from '../../src/lib/alert'
import { PaperBackdrop } from '../../src/components/Backdrop'
import { Icon } from '../../src/components/Icon'
import { PrimaryButton } from '../../src/components/PrimaryButton'
import { ReaderSheet, type ReaderSheetHandle } from '../../src/components/reader/ReaderSheet'
import { BackButton, Body, Kicker, Title } from '../../src/components/ui'
import { fonts, theme, themedStyles, tint } from '../../src/lib/theme'
import {
  bookName, chapterCount, chapterVerses, listTranslations, openExternally,
  translationFor, type Translation, type Verse,
} from '../../src/lib/scripture'
import { CommentarySheet } from '../../src/components/CommentarySheet'
import { commentaryChapters } from '../../src/lib/commentary'
import {
  isBookmarked, listHighlights, loadReadPosition, saveReadPosition, setHighlight, readerFontScale,
  setReaderFontScale, toggleBookmark,
} from '../../src/data/reader'
import { useScheme } from '../../src/lib/theme-provider'
import type { StringKey } from '../../src/lib/i18n'
import { ThemeToggleButton } from '../../src/components/ThemeControls'
import { LanguageToggle } from '../../src/components/LanguageToggle'
import { OptionSheet, type SheetOption } from '../../src/components/notes/OptionSheet'
import { listVerseNotes, type Note } from '../../src/data/notes'
import { coversVerse, extendSelection, notePreview } from '../../src/lib/notes-model'
import {
  HIGHLIGHT_COLOURS, HIGHLIGHT_DOT, HIGHLIGHT_WASH, sharedColour, type HighlightColour,
} from '../../src/lib/highlight-colours'

/**
 * The reader.
 *
 * Reader language is deliberately independent of UI language: plenty of members
 * navigate an English interface and read scripture in Amharic, and the spec treats
 * these as two settings rather than one.
 *
 * When no text is bundled for that language the screen does not pretend to be
 * broken — it says the passage can be opened elsewhere and offers to do it. That is
 * the shipping path until Biblica grants permission, not a fallback for errors.
 */
/** Spoken names of the colour dots, for screen readers. */
const COLOUR_LABEL = {
  yellow: 'colourYellow',
  green: 'colourGreen',
  blue: 'colourBlue',
  pink: 'colourPink',
  purple: 'colourPurple',
} as const satisfies Record<HighlightColour, StringKey>

export default function Bible() {
  useScheme()
  const { profile, language, t, updateProfile } = useProfile()
  const readerLanguage = profile?.reader_language ?? language
  const insets = useSafeAreaInsets()
  const { setHidden } = useNavVisibility()
  const router = useRouter()

  // Set when a cross-reference chip or "read the full chapter" in a devotion opens
  // the reader at a passage. `fromDay` additionally means "and back should return
  // to that devotion" — see the back-handling effect below for why that needs
  // saying explicitly rather than just working.
  const params = useLocalSearchParams<{
    book?: string
    chapter?: string
    verse?: string
    /** With `verse`: the last verse of a passage, so the whole range is highlighted. */
    verseEnd?: string
    fromDay?: string
  }>()
  const backToDay = params.fromDay
    ? () => router.replace(`/day/${params.fromDay}`)
    : null

  const [translation, setTranslation] = useState<Translation | null>(null)
  const [translationCount, setTranslationCount] = useState(1)
  const [loading, setLoading] = useState(true)
  /* Genesis 1 is only where a brand-new install starts; after that, wherever you stopped. */
  const [book, setBook] = useState(1)
  const [chapter, setChapter] = useState(1)
  const [chapters, setChapters] = useState(0)
  const [verses, setVerses] = useState<Verse[]>([])
  const [highlights, setHighlights] = useState<Map<number, HighlightColour>>(new Map())
  const [bookmarked, setBookmarked] = useState(false)
  /* The commentary on this chapter: whether there is any, and whether its sheet is up. */
  const [hasCommentary, setHasCommentary] = useState(false)
  const [commentaryOpen, setCommentaryOpen] = useState(false)
  /** This chapter's verse notes, for the markers and the notes behind a selection. */
  const [verseNotes, setVerseNotes] = useState<Note[]>([])
  /** The verses being worked on: the first tap anchors, later taps stretch the range. */
  const [anchor, setAnchor] = useState<number | null>(null)
  const [selection, setSelection] = useState<[number, number] | null>(null)
  const [choosingNote, setChoosingNote] = useState<Note[] | null>(null)
  const [scale, setScale] = useState(1)
  const [target, setTarget] = useState<number | null>(null)
  /** The last verse of the linked passage; `target` is its first. */
  const [targetEnd, setTargetEnd] = useState<number | null>(null)

  /* Two sheets: the chapter opens the book picker, the sliders icon opens text size. */
  const navSheet = useRef<ReaderSheetHandle>(null)
  const optionsSheet = useRef<ReaderSheetHandle>(null)
  /* Persisting the font scale on every frame of a drag would hammer SQLite; the live
     value still drives the UI immediately, only the write is debounced. */
  const scaleWrite = useRef<ReturnType<typeof setTimeout> | null>(null)

  /*
   * What hides on a scroll is the *bottom* nav, not this screen's header.
   *
   * The header carries which book and chapter you are in, which is the one thing a
   * reader loses track of; the tab bar carries nothing while you are reading. The
   * design hides the latter and keeps the former, and it was the wrong way round here.
   */
  const [navVisible, setNavVisible] = useState(true)
  const lastOffset = useRef(0)
  const list = useRef<FlatList<Verse>>(null)
  /*
   * When a programmatic scroll last happened. Jumping to a referenced verse fires
   * `onScroll` like any downward swipe, which hid the nav exactly when someone
   * arriving from a cross-reference most needs to see which chapter they landed in.
   */
  const jumpedAt = useRef(0)
  /* The verse at the top of the screen, as state so that stopping scrolling saves it. */
  const [scrolledVerse, setScrolledVerse] = useState(1)

  /*
   * Where you left off. On the first open of the day's session — and only when no link has said
   * where to go — the reader returns to the place this translation was last read at: book,
   * chapter and the verse that was at the top of the screen. Until that has been looked for,
   * nothing is saved, so the default never overwrites a real place.
   */
  const [positionReady, setPositionReady] = useState(false)
  /** The place to go back to, until the chapter it is in has been shown and scrolled to. */
  const [resume, setResume] = useState<{ book: number; chapter: number; verse: number } | null>(null)
  /** Which chapter the verses on screen belong to, so a stale list is never scrolled to a verse of another. */
  const [shown, setShown] = useState('')
  const restored = useRef(false)
  const topVerse = useRef(1)

  useEffect(() => {
    void (async () => {
      const found = await translationFor(readerLanguage)
      setScale(await readerFontScale())
      // Only once the member's own reader language is known: before that it is a guess.
      if (found && profile && !restored.current) {
        restored.current = true
        if (!params.book) {
          const place = await loadReadPosition(found.code)
          if (place) {
            setBook(place.book)
            setChapter(place.chapter)
            if (place.verse > 1) setResume(place)
          }
        }
        setPositionReady(true)
      }
      // After the place is known, so that the chapter first shown is the right one.
      setTranslation(found)
      setLoading(false)
    })()
    // `params.book` is read once, on the first open: later links are handled where they are applied.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [readerLanguage, profile?.id])

  /* A new chapter starts at its top, until scrolling says otherwise. */
  useEffect(() => {
    const back = resume && resume.book === book && resume.chapter === chapter ? resume.verse : 1
    topVerse.current = back
    setScrolledVerse(back)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [book, chapter])

  /* Remember the place: straight away for a new chapter, after a pause for scrolling within one. */
  useEffect(() => {
    if (!positionReady || !translation) return
    const code = translation.code
    const timer = setTimeout(() => {
      void saveReadPosition(code, { book, chapter, verse: topVerse.current })
    }, 600)
    return () => clearTimeout(timer)
  }, [positionReady, translation, book, chapter, scrolledVerse])

  useEffect(() => {
    void listTranslations().then((all) => setTranslationCount(all.length))
  }, [])

  /*
   * A deep link wins over whatever was last open. Applied during render rather than
   * in an effect so the reader never paints the previous chapter first.
   */
  const linked = params.book
    ? `${params.book}:${params.chapter}:${params.verse ?? ''}:${params.verseEnd ?? ''}`
    : null
  const [appliedLink, setAppliedLink] = useState<string | null>(null)
  if (linked && linked !== appliedLink) {
    setAppliedLink(linked)
    setBook(Number(params.book))
    setChapter(Number(params.chapter ?? 1))
    setTarget(params.verse ? Number(params.verse) : null)
    setTargetEnd(params.verse && params.verseEnd ? Number(params.verseEnd) : null)
    setNavVisible(true)
  }

  const load = useCallback(async () => {
    if (!translation) return
    const [rows, count, marks, mark, written] = await Promise.all([
      chapterVerses(translation.code, book, chapter),
      chapterCount(translation.code, book),
      listHighlights(book, chapter),
      isBookmarked(book, chapter),
      // A note marker is extra: the chapter must read even when the notes cannot be.
      listVerseNotes(book, chapter).catch(() => [] as Note[]),
    ])
    setVerses(rows)
    setShown(`${book}:${chapter}`)
    setChapters(count)
    setHighlights(marks)
    setBookmarked(mark)
    setVerseNotes(written)
  }, [translation, book, chapter])

  useEffect(() => {
    void load()
  }, [load])

  /* Coming back from writing a note: its marker should already be on the verse. */
  useFocusEffect(
    useCallback(() => {
      void load()
    }, [load]),
  )

  useEffect(() => {
    let live = true
    void commentaryChapters(book).then((list) => live && setHasCommentary(list.includes(chapter)))
    return () => {
      live = false
    }
  }, [book, chapter])

  /* The arrows follow the tab bar: above it while it shows, down at the screen's edge once it has gone. */
  const reduced = useReducedMotion()
  const arrowShift = useSharedValue(0)
  useEffect(() => {
    const gone = theme.layout.navClearance - 12 - (insets.bottom + 18)
    const to = navVisible ? 0 : gone
    arrowShift.value = reduced ? to : withTiming(to, { duration: 400, easing: Easing.bezier(0.4, 0, 0.2, 1) })
  }, [navVisible, insets.bottom, reduced, arrowShift])
  const arrowsShift = useAnimatedStyle(() => ({ transform: [{ translateY: arrowShift.value }] }))

  /* Drive the shared switch while this tab is showing. */
  useEffect(() => {
    /* The action bar takes the nav's place while verses are selected. */
    setHidden(!navVisible || selection !== null)
  }, [navVisible, selection, setHidden])

  /*
   * Always give the bar back the moment this tab loses focus, not just on
   * unmount — React Navigation keeps a tab screen mounted when you switch
   * away from it rather than unmounting it, so an unmount-only reset left
   * the nav hidden on every other tab once you'd scrolled down here and
   * left without scrolling back up first.
   */
  useFocusEffect(useCallback(() => () => setHidden(false), [setHidden]))

  /*
   * Android's hardware back, when it reaches this screen at all, is handled by
   * the tab navigator before the stack ever sees it — its default is to jump to
   * whichever tab was active before this one (Today, almost always), not to pop
   * back through the stack screen that pushed this route. So arriving here from
   * a devotion's "read the full chapter" or a cross-reference chip would land
   * back on Today instead of the devotion that sent you here. Intercepting back
   * only when `fromDay` is set (i.e. only for that entry path — ordinary
   * tab-to-tab switching is untouched) fixes it by handling the press ourselves.
   */
  useEffect(() => {
    if (!backToDay || Platform.OS !== 'android') return
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      backToDay()
      return true
    })
    return () => sub.remove()
  }, [backToDay])

  /*
   * Bring the referenced verse into view.
   *
   * Opening the right chapter is not the same as showing the verse: Psalm 18:20 is
   * well below the fold, and a cross-reference that lands you at verse 1 has not
   * really resolved. Runs after the chapter is in state so the row exists to scroll
   * to.
   */
  useEffect(() => {
    if (target === null || verses.length === 0) return
    const index = verses.findIndex((v) => v.verse === target)
    if (index <= 0) return
    /*
     * Twice, deliberately. The first call usually cannot reach a verse far down the
     * chapter because those rows are not rendered yet, and the failure handler can
     * only scroll to a guess. That guess renders the rows around it, so the second
     * call lands exactly — without it, Psalm 18:20 stopped at verse 2.
     */
    const timers = [
      setTimeout(() => {
        list.current?.scrollToIndex({ index, animated: false, viewPosition: 0.25 })
      }, 60),
      setTimeout(() => {
        jumpedAt.current = Date.now()
        list.current?.scrollToIndex({ index, animated: false, viewPosition: 0.25 })
        setNavVisible(true)
      }, 400),
    ]
    return () => timers.forEach(clearTimeout)
  }, [target, verses])

  /* Back to the verse you were reading: the chapter's rows must exist before there is a place to scroll to. */
  useEffect(() => {
    if (resume === null || verses.length === 0 || shown !== `${resume.book}:${resume.chapter}`) return
    const index = verses.findIndex((v) => v.verse === resume.verse)
    setResume(null)
    if (index <= 0) return
    const timers = [
      setTimeout(() => list.current?.scrollToIndex({ index, animated: false, viewPosition: 0 }), 60),
      setTimeout(() => {
        jumpedAt.current = Date.now()
        list.current?.scrollToIndex({ index, animated: false, viewPosition: 0 })
      }, 400),
    ]
    // Not cleaned up on purpose: this runs once, and clearing it would cancel the jump itself.
    void timers
  }, [resume, verses, shown])

  /* Which verse is at the top, for remembering the place. */
  const viewable = useRef(({ viewableItems }: { viewableItems: Array<{ item: Verse }> }) => {
    const first = viewableItems.reduce<number | null>(
      (min, v) => (min === null || v.item.verse < min ? v.item.verse : min),
      null,
    )
    if (first !== null) {
      topVerse.current = first
      setScrolledVerse(first)
    }
  }).current
  const viewabilityConfig = useRef({ itemVisiblePercentThreshold: 60 }).current

  const clearSelection = () => {
    setAnchor(null)
    setSelection(null)
  }

  const go = (nextBook: number, nextChapter: number) => {
    clearSelection()
    setBook(nextBook)
    setChapter(nextChapter)
    setTarget(null)
    setTargetEnd(null)
    setNavVisible(true)
  }

  const step = (by: number) => {
    const next = chapter + by
    if (next >= 1 && next <= chapters) return go(book, next)
    // Past either end, roll into the neighbouring book rather than stopping dead.
    const nextBook = book + by
    if (nextBook >= 1 && nextBook <= 66) {
      void (async () => {
        const count = translation ? await chapterCount(translation.code, nextBook) : 1
        go(nextBook, by > 0 ? 1 : Math.max(count, 1))
      })()
    }
  }

  /*
   * Swipe to turn the page: left for the next chapter, right for the previous, rolling over into
   * the neighbouring book at either end just as the arrows do. It only claims a gesture that goes
   * sideways first — 24dp across before it activates, and it gives up the moment the finger drifts
   * 14dp up or down — so scrolling a chapter and highlighting a verse are untouched.
   */
  const swipe = Gesture.Pan()
    .runOnJS(true)
    .activeOffsetX([-24, 24])
    .failOffsetY([-14, 14])
    .onEnd((e) => {
      const far = Math.abs(e.translationX) > 70
      const quick = Math.abs(e.velocityX) > 600 && Math.abs(e.translationX) > 40
      if (!far && !quick) return
      step(e.translationX < 0 ? 1 : -1)
    })

  /* ------------------------------------------------------ selected verses */
  const selectedVerses = selection === null
    ? []
    : verses.filter((v) => v.verse >= selection[0] && v.verse <= selection[1]).map((v) => v.verse)
  const chosenColour = sharedColour(selectedVerses, highlights)
  const anyHighlighted = selectedVerses.some((v) => highlights.has(v))
  const notesOnSelection = selection === null
    ? []
    : verseNotes.filter((n) => n.verse_start !== null && n.verse_end !== null &&
        n.verse_start <= selection[1] && n.verse_end >= selection[0])

  /*
   * A colour from the bar. Choosing the colour the whole selection already has takes it off, so
   * the same dot that put the highlight on is the one that removes it; the slashed dot removes
   * whatever is there.
   */
  const applyColour = async (colour: HighlightColour | null) => {
    const next = colour !== null && colour === chosenColour ? null : colour
    for (const verse of selectedVerses) await setHighlight(book, chapter, verse, next)
    setHighlights((prev) => {
      const map = new Map(prev)
      for (const verse of selectedVerses) {
        if (next === null) map.delete(verse)
        else map.set(verse, next)
      }
      return map
    })
  }

  const addNote = () => {
    if (selection === null) return
    const [vs, ve] = selection
    clearSelection()
    router.push({
      pathname: '/note/[id]',
      params: { id: 'new', kind: 'verse', book: String(book), chapter: String(chapter), vs: String(vs), ve: String(ve) },
    })
  }

  /** One note opens straight away; several are listed to choose from. */
  const openNotes = (list: Note[]) => {
    if (list.length === 1) {
      clearSelection()
      router.push(`/note/${list[0]!.id}`)
    } else if (list.length > 1) {
      setChoosingNote(list)
    }
  }

  const noteOptions: SheetOption[] = (choosingNote ?? []).map((n) => {
    const option: SheetOption = {
      key: n.id,
      label: notePreview(n, 90) || t('noteKickerCustom'),
      icon: 'note',
    }
    if (n.verse_start !== null) {
      option.hint = n.verse_end === n.verse_start
        ? `${chapter}:${n.verse_start}`
        : `${chapter}:${n.verse_start}–${n.verse_end}`
    }
    return option
  })

  const onChangeScale = (next: number) => {
    setScale(next)
    if (scaleWrite.current) clearTimeout(scaleWrite.current)
    scaleWrite.current = setTimeout(() => void setReaderFontScale(next), 300)
  }

  /* Instant: the toggle flips and the chapter re-reads in the new language; the server hears later. */
  const changeReaderLanguage = (next: Language) => {
    if (!profile || next === readerLanguage) return
    updateProfile({ reader_language: next })
  }

  const openCompare = () => {
    if (translationCount < 2) {
      alert(t('readerCompare'), t('readerCompareUnavailable'))
      return
    }
    router.push({ pathname: '/bible-compare', params: { book: String(book), chapter: String(chapter) } })
  }

  const title = `${bookName(book, readerLanguage)} ${chapter}`
  /* Scripture is set at the design's 18.5, scaled by whatever the member chose. */
  const bodySize = 18.5 * scale
  const f = fonts(language)

  if (loading) {
    return (
      <View style={styles.centre}>
        <PaperBackdrop />
        <ActivityIndicator color={theme.color.accent} />
      </View>
    )
  }

  /*
   * No bundled text for this language. Not an error state: it is what ships until
   * the licensing gate clears, so it reads as an offer rather than an apology.
   */
  if (!translation) {
    return (
      <View style={styles.centre}>
        <PaperBackdrop />
        <Title language={language} size={30} style={styles.emptyTitle}>
          {t('readerElsewhereTitle')}
        </Title>
        <Body language={language} colour={theme.color.inkSecondary} style={styles.emptyBody}>
          {t('readerElsewhereBody')}
        </Body>
        <PrimaryButton
          language={language}
          label={t('readerOpenElsewhere')}
          arrow={false}
          style={styles.emptyCta}
          onPress={() => void openExternally(book, chapter, target, readerLanguage)}
        />
      </View>
    )
  }

  return (
    <View style={styles.screen}>
      <PaperBackdrop />

      {/*
        * Always on screen: it is the only thing saying where you are.
        *
        * The kicker row carries the two icons the design has no counterpart for —
        * reader options and compare — because that row is otherwise empty, and putting
        * them beside the chapter arrows would have made four circles competing for the
        * same corner.
        */}
      <View style={[styles.header, { paddingTop: insets.top + 2 }]}>
        <View style={styles.kickerRow}>
          {backToDay && <BackButton onPress={backToDay} label={t('back')} />}
          {/* Which scripture is on the page, and the way to switch it. */}
          <LanguageToggle value={readerLanguage} onChange={changeReaderLanguage} />
          <View style={styles.kicker} />

          <ThemeToggleButton language={language} bare />

          <Pressable
            accessibilityRole="button"
            accessibilityLabel={t('readerOptions')}
            hitSlop={8}
            onPress={() => optionsSheet.current?.present()}
            style={styles.iconButton}
          >
            <Icon name="sliders" size={18} colour={theme.color.inkMuted} />
          </Pressable>
        </View>

        <View style={styles.titleRow}>
          {/*
            * The title is the way to move: tapping the book and chapter opens the picker.
            * The chevron is there because a heading does not look tappable on its own.
            */}
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={t('readerNavigate')}
            style={styles.titleButton}
            onPress={() => navSheet.current?.present()}
          >
            <Title language={readerLanguage} size={34} accessibilityRole="header" style={styles.titleText}>
              {title}
            </Title>
            <Icon name="chevronDown" size={18} colour={theme.color.accent} />
          </Pressable>

          {/*
            * The two tools that are about this passage and this translation, opposite the title and
            * just under the settings above: outlined round buttons, so they read as a different kind
            * of control from the bare theme and text-size icons.
            */}
          <View style={styles.tools}>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={t('readerCompare')}
              hitSlop={6}
              onPress={openCompare}
              style={[styles.toolButton, translationCount < 2 && styles.iconButtonDim]}
            >
              <Icon name="compare" size={17} colour={theme.color.accentDeep} />
            </Pressable>

            {hasCommentary && (
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={t('commentaryIconLabel')}
                hitSlop={6}
                onPress={() => setCommentaryOpen(true)}
                style={[styles.toolButton, styles.toolButtonOn]}
              >
                <Icon name="commentary" size={17} colour={theme.color.accentBright} />
              </Pressable>
            )}
          </View>

        </View>

        {/* The translation's name stays on the page, under the title, as attribution. */}
        <Kicker language={language} size={10.5} colour={theme.color.inkFaint} style={styles.versionLine}>
          {readerLanguage === 'am' ? t('bibleHeaderAm') : t('bibleHeaderEn')}
        </Kicker>
      </View>

      <GestureDetector gesture={swipe}>
      <View style={styles.swipeArea}>
      <FlatList
        ref={list}
        data={verses}
        keyExtractor={(v) => String(v.verse)}
        contentContainerStyle={styles.page}
        /*
         * Verses are of wildly different lengths, so there is no `getItemLayout` to
         * give. Without this handler a scroll past the rendered window throws
         * instead of scrolling.
         */
        onScrollToIndexFailed={({ index, averageItemLength }) => {
          list.current?.scrollToOffset({
            offset: index * (averageItemLength || 80),
            animated: false,
          })
        }}
        onScroll={(event) => {
          const y = event.nativeEvent.contentOffset.y
          if (Date.now() - jumpedAt.current < 800) {
            // Settling after a jump, not a gesture. Record the position so the
            // next real swipe is measured from here.
            lastOffset.current = y
            return
          }
          // A small threshold: without one, the nav flickers on the jitter of a
          // finger resting on the screen.
          if (Math.abs(y - lastOffset.current) > 12) {
            setNavVisible(y < lastOffset.current || y < 40)
            lastOffset.current = y
          }
        }}
        scrollEventThrottle={32}
        onViewableItemsChanged={viewable}
        viewabilityConfig={viewabilityConfig}
        extraData={[selection, verseNotes, highlights]}
        renderItem={({ item }) => {
          const marked = verseNotes.filter((n) => coversVerse(n, book, chapter, item.verse))
          const picked = selection !== null && item.verse >= selection[0] && item.verse <= selection[1]
          return (
            <View>
              <Pressable
                accessibilityRole="button"
                accessibilityState={{ selected: picked }}
                onPress={() => {
                  const next = extendSelection(anchor, selection, item.verse)
                  setAnchor(next.anchor)
                  setSelection(next.range)
                }}
                style={[
                  styles.verseRow,
                  highlights.has(item.verse) && { backgroundColor: HIGHLIGHT_WASH[highlights.get(item.verse)!] },
                  target !== null && item.verse >= target && item.verse <= (targetEnd ?? target) &&
                    styles.verseTarget,
                  picked && styles.verseSelected,
                  marked.length > 0 && styles.verseWithNote,
                ]}
              >
                {/*
                  * One paragraph per verse, with the number set into the first line —
                  * not a number column beside a text column. The design sets scripture as
                  * prose, and a two-column row put every verse first line on its own
                  * indent.
                  */}
                <Text
                  style={[
                    styles.verseText,
                    {
                      /* The reading face follows the *scripture* language, not the interface. */
                      fontFamily: fonts(readerLanguage).body,
                      fontSize: bodySize,
                      lineHeight: Math.round(bodySize * 1.66),
                    },
                  ]}
                >
                  <Text style={[styles.verseNumber, { fontFamily: f.labelStrong }]}>
                    {item.verse}
                  </Text>
                  {'  '}
                  {item.text}
                </Text>
              </Pressable>

              {/* A note on this verse: a small mark at the edge; tapping it opens the note. */}
              {marked.length > 0 && (
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={t('verseNoteMarker')}
                  hitSlop={8}
                  style={styles.noteMarker}
                  onPress={() => openNotes(marked)}
                >
                  <Icon name="note" size={15} colour={theme.color.accent} />
                </Pressable>
              )}
            </View>
          )
        }}
      />
      </View>
      </GestureDetector>

      {/*
        * The chapter arrows, always within reach: one on each side, just above the tab bar, and
        * following it down when it slides away. There is no "previous" in Genesis 1 and no "next"
        * in Revelation 22. They give way to the action bar while verses are selected.
        */}
      {selection === null && (
        <Animated.View style={[styles.arrows, { bottom: theme.layout.navClearance - 12 }, arrowsShift]} pointerEvents="box-none">
          {book === 1 && chapter === 1 ? <View /> : (
            <Arrow glyph="‹" label={t('readerPrevious')} onPress={() => step(-1)} />
          )}
          {book === 66 && chapters > 0 && chapter >= chapters ? <View /> : (
            <Arrow glyph="›" label={t('readerNext')} onPress={() => step(1)} />
          )}
        </Animated.View>
      )}

      {selection !== null && (
        <View style={[styles.actionBar, { bottom: insets.bottom + 14 }]}>
          {/* Row one: the five colours, and the slashed dot that takes a highlight off. */}
          <View style={styles.colourRow}>
            {HIGHLIGHT_COLOURS.map((colour) => (
              <Pressable
                key={colour}
                accessibilityRole="button"
                accessibilityLabel={t(COLOUR_LABEL[colour])}
                accessibilityState={{ selected: chosenColour === colour }}
                hitSlop={6}
                style={[
                  styles.colourDot,
                  { backgroundColor: HIGHLIGHT_DOT[colour] },
                  chosenColour === colour && styles.colourDotOn,
                ]}
                onPress={() => void applyColour(colour)}
              />
            ))}
            {anyHighlighted && (
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={t('verseUnhighlight')}
                hitSlop={6}
                style={[styles.colourDot, styles.colourDotNone]}
                onPress={() => void applyColour(null)}
              >
                <Text style={styles.colourNone}>⊘</Text>
              </Pressable>
            )}
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={t('verseSelectionClear')}
              hitSlop={8}
              style={styles.actionClear}
              onPress={clearSelection}
            >
              <Text style={styles.actionClearText}>✕</Text>
            </Pressable>
          </View>

          {/* Row two: which verses, and the notes on them. */}
          <View style={styles.actionRow}>
            <Text style={[styles.actionRef, { fontFamily: f.label }]} numberOfLines={1}>
              {selection[0] === selection[1]
                ? `${chapter}:${selection[0]}`
                : `${chapter}:${selection[0]}–${selection[1]}`}
            </Text>
            {notesOnSelection.length > 0 && (
              <Pressable accessibilityRole="button" style={styles.actionButton} onPress={() => openNotes(notesOnSelection)}>
                <Icon name="note" size={15} colour={theme.color.accentBright} />
                <Text style={[styles.actionText, { fontFamily: f.label }]}>
                  {notesOnSelection.length === 1 ? t('verseOpenNote') : String(notesOnSelection.length)}
                </Text>
              </Pressable>
            )}
            <Pressable accessibilityRole="button" style={[styles.actionButton, styles.actionPrimary]} onPress={addNote}>
              <Icon name="plus" size={15} colour={theme.color.inkDeep} strokeWidth={2.6} />
              <Text style={[styles.actionText, styles.actionPrimaryText, { fontFamily: f.label }]}>{t('verseAddNote')}</Text>
            </Pressable>
          </View>
        </View>
      )}

      <OptionSheet
        visible={choosingNote !== null}
        title={t('verseNotesOn')}
        language={language}
        options={noteOptions}
        onSelect={(id) => {
          setChoosingNote(null)
          clearSelection()
          router.push(`/note/${id}`)
        }}
        onClose={() => setChoosingNote(null)}
      />

      <CommentarySheet
        visible={commentaryOpen}
        language={language}
        readerLanguage={readerLanguage}
        book={book}
        chapter={chapter}
        verse={scrolledVerse}
        onClose={() => setCommentaryOpen(false)}
        onOpen={() => {
          setCommentaryOpen(false)
          router.push({
            pathname: '/commentary',
            params: { book: String(book), chapter: String(chapter), verse: String(scrolledVerse) },
          })
        }}
      />

      <ReaderSheet
        ref={optionsSheet}
        variant="options"
        language={language}
        readerLanguage={readerLanguage}
        translation={translation}
        scale={scale}
        onChangeScale={onChangeScale}
        book={book}
        chapter={chapter}
        onNavigate={() => {}}
        onSearch={() => {}}
        bookmarked={bookmarked}
        onToggleBookmark={async () => setBookmarked(await toggleBookmark(book, chapter))}
      />

      <ReaderSheet
        ref={navSheet}
        variant="navigate"
        onSearch={() => router.push({ pathname: '/bible-search', params: { book: String(book) } })}
        language={language}
        readerLanguage={readerLanguage}
        translation={translation}
        scale={scale}
        onChangeScale={onChangeScale}
        book={book}
        chapter={chapter}
        onNavigate={(nextBook, nextChapter, verse) => {
          go(nextBook, nextChapter)
          if (verse) {
            setTarget(verse)
            setTargetEnd(null)
          }
        }}
        bookmarked={bookmarked}
        onToggleBookmark={async () => setBookmarked(await toggleBookmark(book, chapter))}
      />
    </View>
  )
}

/** One of the two ink circles beside the chapter title. */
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
  centre: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 26,
    gap: 14,
  },
  emptyTitle: { textAlign: 'center' },
  emptyBody: { textAlign: 'center' },
  emptyCta: { alignSelf: 'stretch', marginTop: 8 },

  header: { paddingHorizontal: 24, paddingBottom: 14 },
  kickerRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  kicker: { flex: 1 },
  iconButton: {
    width: 28,
    height: 28,
    alignItems: 'center',
    justifyContent: 'center',
  },
  iconButtonDim: { opacity: 0.45 },

  titleRow: { flexDirection: 'row', alignItems: 'center', gap: 10, marginTop: 6 },
  versionLine: { marginTop: 4 },
  tools: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  toolButton: {
    width: 36,
    height: 36,
    borderRadius: 18,
    borderWidth: 1.5,
    borderColor: theme.color.accent,
    alignItems: 'center',
    justifyContent: 'center',
  },
  toolButtonOn: { backgroundColor: theme.color.selected, borderColor: theme.color.selected },
  titleButton: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 8 },
  titleText: { flexShrink: 1 },
  /* The chapter arrows: one on each side, floating above the tab bar. */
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

  swipeArea: { flex: 1 },
  page: { paddingTop: 6, paddingHorizontal: 26, paddingBottom: theme.layout.navClearance },
  verseRow: {
    marginBottom: 13,
    marginHorizontal: -6,
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: theme.radius.sm,
  },
  verseTarget: { backgroundColor: tint('rgba(94,126,51,.13)') },
  verseSelected: { backgroundColor: tint('rgba(94,126,51,.28)') },
  /* Room at the right edge for the note mark. */
  verseWithNote: { paddingRight: 26 },
  noteMarker: { position: 'absolute', right: -2, top: 4 },
  actionBar: {
    position: 'absolute',
    left: 16,
    right: 16,
    gap: 10,
    paddingVertical: 12,
    paddingHorizontal: 16,
    borderRadius: 24,
    backgroundColor: theme.color.selected,
    ...theme.shadow.cardBig,
  },
  colourRow: { flexDirection: 'row', alignItems: 'center', gap: 14 },
  colourDot: {
    width: 30,
    height: 30,
    borderRadius: 15,
    borderWidth: 2,
    borderColor: 'transparent',
  },
  colourDotOn: { borderColor: '#FFFFFF' },
  colourDotNone: {
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'transparent',
    borderColor: 'rgba(255,255,255,.35)',
  },
  colourNone: { fontSize: 17, lineHeight: 20, color: 'rgba(255,255,255,.8)' },
  actionRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  actionRef: { fontSize: 12, color: theme.color.onInkSecondary, minWidth: 44 },
  actionButton: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingVertical: 8,
    paddingHorizontal: 11,
    borderRadius: 16,
  },
  actionText: { fontSize: 12.5, color: theme.color.accentBright },
  actionPrimary: { backgroundColor: theme.color.accentBright, marginLeft: 'auto' },
  actionPrimaryText: { color: theme.color.inkDeep },
  actionClear: { marginLeft: 'auto', paddingHorizontal: 8, paddingVertical: 6 },
  actionClearText: { fontSize: 15, color: theme.color.onInkSecondary },
  /*
   * Set inline, in the reading face. The size comes from the member's own scale, which
   * is why this style has no `fontSize` for a font to hang on.
   */
  verseNumber: { fontSize: 11, color: theme.color.accent },
  verseText: { color: theme.color.verseText },
}))
