import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { ActivityIndicator, AppState, KeyboardAvoidingView, Platform, Pressable, StyleSheet, Text, View } from 'react-native'
import { RevealScrollView } from '../../src/components/RevealScrollView'
import { useLocalSearchParams, useRouter } from 'expo-router'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { formatRef } from '@abide/content'
import type { LibraryDay, ScriptureRef } from '@abide/domain'
import { PaperBackdrop } from '../../src/components/Backdrop'
import { Icon } from '../../src/components/Icon'
import { RichTextEditor } from '../../src/components/editor/RichTextEditor'
import { NameDialog } from '../../src/components/notes/NameDialog'
import { OptionSheet, type SheetOption } from '../../src/components/notes/OptionSheet'
import { showUndo } from '../../src/components/notes/UndoToast'
import { BackButton, Body, Kicker, PaperCard } from '../../src/components/ui'
import { getLibraryDays } from '../../src/data/repository'
import {
  createFolder, createNote, deleteNote, getNote, listFolders, listVerseNotesWithin, restoreNote,
  updateNote, type Note, type NoteFolder,
} from '../../src/data/notes'
import { alert } from '../../src/lib/alert'
import {
  cleanFolderName, folderNameProblem, notePreview, overlapsPassage, spanOf, spanRef,
  type NoteKind, type VerseSpan,
} from '../../src/lib/notes-model'
import { passageVerses, type PassageVerse } from '../../src/lib/passage'
import { useProfile } from '../../src/lib/profile'
import { isBlank } from '../../src/lib/rich-text'
import { fonts, theme, themedStyles } from '../../src/lib/theme'
import { useScheme } from '../../src/lib/theme-provider'

/**
 * Writing a note: the one screen for all three kinds.
 *
 * `/note/new` starts one, and says what kind through its params — a devotion (`day`), a run of
 * verses (`book`, `chapter`, `vs`, `ve`), or neither. `/note/<id>` opens one that exists. Nothing
 * is saved until something is written, so opening a note and leaving does not leave an empty one
 * behind; and an existing note that is emptied out and left is removed, since a blank note is
 * not worth keeping.
 *
 * It saves itself as it is typed, the way a reflection does. Saves run one after another, so the
 * first one, which creates the note, can never be raced by the second.
 */
const SAVE_AFTER_MS = 700
const RETRY_AFTER_MS = 5000

export default function NoteScreen() {
  useScheme()
  const params = useLocalSearchParams<{
    id: string
    kind?: string
    day?: string
    book?: string
    chapter?: string
    vs?: string
    ve?: string
    folder?: string
  }>()
  const { profile, language, t } = useProfile()
  const router = useRouter()
  const insets = useSafeAreaInsets()
  const f = fonts(language)
  const readerLanguage = profile?.reader_language ?? language

  const isNew = params.id === 'new'

  const [loading, setLoading] = useState(true)
  const [missing, setMissing] = useState(false)
  const [note, setNote] = useState<Note | null>(null)
  const [body, setBody] = useState('')
  const [folderId, setFolderId] = useState<string | null>(
    isNew && params.folder ? params.folder : null,
  )
  const [folders, setFolders] = useState<NoteFolder[]>([])
  const [days, setDays] = useState<LibraryDay[]>([])
  const [verses, setVerses] = useState<PassageVerse[] | null>(null)
  const [related, setRelated] = useState<Note[]>([])
  const [saved, setSaved] = useState(false)
  /** A save that did not go through: said out loud, and tried again shortly. */
  const [saveFailed, setSaveFailed] = useState(false)
  const [pickingFolder, setPickingFolder] = useState(false)
  const [namingFolder, setNamingFolder] = useState(false)

  /* What a new note is, from the route; an existing note says for itself. */
  const draftKind: NoteKind = isNew
    ? params.kind === 'devotion' ? 'devotion' : params.kind === 'verse' ? 'verse' : 'custom'
    : (note?.kind ?? 'custom')
  const draftSpan: VerseSpan | null = useMemo(() => {
    if (note) return spanOf(note)
    if (draftKind !== 'verse') return null
    const book = Number(params.book)
    const chapter = Number(params.chapter)
    const verseStart = Number(params.vs)
    const verseEnd = Number(params.ve ?? params.vs)
    return [book, chapter, verseStart, verseEnd].every((n) => Number.isFinite(n) && n >= 1)
      ? { book, chapter, verseStart, verseEnd }
      : null
  }, [note, draftKind, params.book, params.chapter, params.vs, params.ve])
  const draftDayId = note?.devotion_day_id ?? params.day ?? null

  /* ------------------------------------------------------------------- saving */
  const noteId = useRef<string | null>(isNew ? null : params.id)
  const latest = useRef({ body: '', folderId: folderId as string | null })
  const chain = useRef<Promise<void>>(Promise.resolve())
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null)
  /** Set once the note has been deleted from here, so leaving never writes it back. */
  const closed = useRef(false)
  /** The last words that were not empty: what Undo puts back if the note is emptied out and so removed. */
  const lastWords = useRef('')

  const persist = useCallback(() => {
    chain.current = chain.current.then(async () => {
      if (closed.current) return
      const { body: text, folderId: folder } = latest.current
      try {
        if (noteId.current === null) {
          if (isBlank(text)) return
          if (draftKind === 'devotion' && draftDayId === null) return
          if (draftKind === 'verse' && draftSpan === null) return
          const made = await createNote({
            kind: draftKind,
            body: text,
            ...(draftDayId !== null ? { devotionDayId: draftDayId } : {}),
            ...(draftSpan !== null ? { span: draftSpan } : {}),
            folderId: folder,
          })
          noteId.current = made.id
          setNote(made)
        } else {
          const next = await updateNote(noteId.current, { body: text, folderId: folder })
          if (next) setNote(next)
        }
        setSaved(true)
        setSaveFailed(false)
      } catch {
        setSaved(false)
        setSaveFailed(true)
        if (timer.current) clearTimeout(timer.current)
        timer.current = setTimeout(() => void persist(), RETRY_AFTER_MS)
      }
    })
    return chain.current
  }, [draftKind, draftDayId, draftSpan])

  const change = (html: string) => {
    setBody(html)
    latest.current.body = html
    if (!isBlank(html)) lastWords.current = html
    setSaved(false)
    if (timer.current) clearTimeout(timer.current)
    timer.current = setTimeout(() => void persist(), SAVE_AFTER_MS)
  }

  /** Writes whatever is pending, then removes the note if it was emptied out. */
  const settle = useCallback(async () => {
    if (timer.current) clearTimeout(timer.current)
    timer.current = null
    await persist()
    if (noteId.current !== null && isBlank(latest.current.body)) {
      const id = noteId.current
      noteId.current = null
      const gone = await deleteNote(id)
      // Emptying a note out removes it; the words it had are one tap away.
      if (gone && !isBlank(lastWords.current)) {
        const words = lastWords.current
        showUndo(t('noteDeleted'), () => void restoreNote({ ...gone, body: words }))
      }
    }
  }, [persist, t])

  const settleRef = useRef(settle)
  settleRef.current = settle
  useEffect(() => () => void settleRef.current(), [])

  /*
   * Sending the app to the background writes a pending edit at once, as leaving the screen does:
   * a phone pocketed mid-sentence may have the process reclaimed before the pause in typing
   * would have saved it.
   */
  const persistRef = useRef(persist)
  persistRef.current = persist
  useEffect(() => {
    const sub = AppState.addEventListener('change', (state) => {
      if (state !== 'active' && timer.current) {
        clearTimeout(timer.current)
        timer.current = null
        void persistRef.current()
      }
    })
    return () => sub.remove()
  }, [])

  const leave = async () => {
    await settle()
    router.back()
  }

  /* --------------------------------------------------------------------- load */
  useEffect(() => {
    let cancelled = false
    void (async () => {
      const [all, library] = await Promise.all([listFolders(), getLibraryDays()])
      if (cancelled) return
      setFolders(all)
      setDays(library)

      if (!isNew) {
        const existing = await getNote(params.id)
        if (cancelled) return
        if (!existing) {
          setMissing(true)
        } else {
          setNote(existing)
          setBody(existing.body)
          latest.current = { body: existing.body, folderId: existing.folder_id }
          lastWords.current = existing.body
          setFolderId(existing.folder_id)
        }
      } else {
        latest.current.folderId = folderId
      }
      setLoading(false)
    })()
    return () => {
      cancelled = true
    }
    // Only when the route changes: the state it sets is what the rest of the screen runs on.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [params.id])

  const folderExists = (id: string | null) => id === null || folders.some((x) => x.id === id)
  useEffect(() => {
    if (!loading && !folderExists(folderId)) {
      setFolderId(null)
      latest.current.folderId = null
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [loading, folders])

  /* The words of the verses, for a verse note's quotation. */
  useEffect(() => {
    if (draftSpan === null) {
      setVerses(null)
      return
    }
    let cancelled = false
    void passageVerses(readerLanguage, {
      ...spanRef(draftSpan),
      verseEnd: draftSpan.verseEnd,
    }).then((rows) => {
      if (!cancelled) setVerses(rows)
    })
    return () => {
      cancelled = true
    }
  }, [draftSpan, readerLanguage])

  /* What sits beside it: devotions on the same passage, or verse notes on the devotion's. */
  const dayPassage: ScriptureRef | null = useMemo(
    () => (draftKind === 'devotion' ? (days.find((d) => d.id === draftDayId)?.passage ?? null) : null),
    [draftKind, draftDayId, days],
  )
  useEffect(() => {
    if (dayPassage === null) {
      setRelated([])
      return
    }
    let cancelled = false
    void listVerseNotesWithin(dayPassage).then((rows) => {
      if (!cancelled) setRelated(rows)
    })
    return () => {
      cancelled = true
    }
  }, [dayPassage])

  const relatedDevotions = useMemo(
    () =>
      draftSpan === null
        ? []
        : days.filter((d) => !d.locked && d.passage !== null && overlapsPassage(draftSpan, d.passage)),
    [draftSpan, days],
  )

  /* ------------------------------------------------------------------ actions */
  const chooseFolder = (key: string) => {
    const next = key === '__untitled' ? null : key
    setPickingFolder(false)
    setFolderId(next)
    latest.current.folderId = next
    // An existing note moves at once; a new one carries the choice into its first save.
    if (noteId.current !== null) void persist()
  }

  const makeFolder = async (name: string) => {
    setNamingFolder(false)
    const made = await createFolder(name)
    setFolders(await listFolders())
    setFolderId(made.id)
    latest.current.folderId = made.id
    if (noteId.current !== null) void persist()
  }

  const confirmDelete = () => {
    alert(t('noteDeleteTitle'), t('noteDeleteBody'), [
      { text: t('cancel'), style: 'cancel' },
      {
        text: t('deleteConfirm'),
        style: 'destructive',
        onPress: () => {
          void (async () => {
            if (timer.current) clearTimeout(timer.current)
            await chain.current
            closed.current = true
            const id = noteId.current
            noteId.current = null
            const gone = id === null ? null : await deleteNote(id)
            router.back()
            if (gone) showUndo(t('noteDeleted'), () => void restoreNote(gone))
          })()
        },
      },
    ])
  }

  const openInBible = () => {
    if (draftSpan === null) return
    router.push({
      pathname: '/(tabs)/bible',
      params: {
        book: String(draftSpan.book),
        chapter: String(draftSpan.chapter),
        verse: String(draftSpan.verseStart),
        ...(draftSpan.verseEnd > draftSpan.verseStart ? { verseEnd: String(draftSpan.verseEnd) } : {}),
      },
    })
  }

  const folderName = (id: string | null) =>
    id === null ? t('folderUntitled') : (folders.find((x) => x.id === id)?.name ?? t('folderUntitled'))

  const folderOptions: SheetOption[] = [
    { key: '__untitled', label: t('folderUntitled'), selected: folderId === null, icon: 'folder' },
    ...folders.map((x) => ({ key: x.id, label: x.name, selected: folderId === x.id, icon: 'folder' as const })),
  ]

  const day = days.find((d) => d.id === draftDayId) ?? null
  const kicker =
    draftKind === 'verse' ? t('noteKickerVerse')
    : draftKind === 'devotion' ? t('noteKickerDevotion')
    : t('noteKickerCustom')
  const reference = draftSpan === null ? null : formatRef(spanRef(draftSpan), readerLanguage)

  if (loading) {
    return (
      <View style={styles.centred}>
        <PaperBackdrop />
        <ActivityIndicator color={theme.color.accent} />
      </View>
    )
  }

  if (missing) {
    return (
      <View style={styles.centred}>
        <PaperBackdrop />
        <Body language={language} colour={theme.color.inkSecondary}>{t('noteMissing')}</Body>
        <BackButton onPress={() => router.back()} label={t('back')} />
      </View>
    )
  }

  return (
    <KeyboardAvoidingView style={styles.screen} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <PaperBackdrop />
      <RevealScrollView
        contentContainerStyle={[styles.content, { paddingTop: insets.top, paddingBottom: insets.bottom + 48 }]}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
      >
        <View style={styles.header}>
          <BackButton onPress={() => void leave()} label={t('back')} />
          <Kicker language={language} style={styles.headerKicker}>{kicker}</Kicker>
          {saved && <Text style={[styles.saved, { fontFamily: f.label }]}>{t('savedOnThisPhone')}</Text>}
          {!saved && saveFailed && (
            <Text style={[styles.saved, { fontFamily: f.label }]}>{t('noteNotSaved')}</Text>
          )}
          {note !== null && (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={t('noteDelete')}
              hitSlop={10}
              onPress={confirmDelete}
              style={styles.trash}
            >
              <Icon name="trash" size={19} colour={theme.color.inkMuted} />
            </Pressable>
          )}
        </View>

        <View style={styles.body}>
          {reference !== null && (
            <Pressable accessibilityRole="button" onPress={openInBible} style={styles.refChip}>
              <Text style={[styles.refText, { fontFamily: f.label }]}>{reference}</Text>
              <Text style={[styles.refOpen, { fontFamily: f.label }]}>{t('noteReadInBible')} →</Text>
            </Pressable>
          )}

          {verses !== null && verses.length > 0 && (
            <PaperCard style={styles.quote} lift="none">
              <Text style={[styles.quoteText, { fontFamily: fonts(readerLanguage).body }]}>
                {verses.map((v) => `${v.verse}  ${v.text}`).join('\n')}
              </Text>
            </PaperCard>
          )}

          {draftKind === 'devotion' && day !== null && (
            <Pressable
              accessibilityRole="button"
              onPress={() => router.push(`/day/${day.id}`)}
              style={styles.refChip}
            >
              <Text style={[styles.refText, { fontFamily: f.label }]} numberOfLines={2}>
                {t('noteForDevotion')}: {language === 'am' ? day.topicAm : day.topicEn}
              </Text>
            </Pressable>
          )}

          <RichTextEditor
            value={body}
            onChange={change}
            placeholder={t('notePlaceholder')}
            minHeight={220}
            fontSize={17}
            toolbar="always"
            autoFocus={isNew}
          />

          {draftKind !== 'devotion' && (
            <Pressable accessibilityRole="button" onPress={() => setPickingFolder(true)} style={styles.folderRow}>
              <Icon name="folder" size={18} colour={theme.color.accent} />
              <Text style={[styles.folderLabel, { fontFamily: f.label }]}>{t('noteFolderLabel')}</Text>
              <Text style={[styles.folderName, { fontFamily: f.uiMedium }]} numberOfLines={1}>
                {folderName(folderId)}
              </Text>
              <Icon name="chevronRight" size={14} colour={theme.color.inkMuted} />
            </Pressable>
          )}

          {relatedDevotions.length > 0 && (
            <View style={styles.relatedBlock}>
              <Kicker language={language}>{t('noteRelatedDevotions')}</Kicker>
              {relatedDevotions.map((d) => (
                <Pressable
                  key={d.id}
                  accessibilityRole="button"
                  onPress={() => router.push(`/day/${d.id}`)}
                  style={styles.relatedRow}
                >
                  <Text style={[styles.relatedText, { fontFamily: f.body }]} numberOfLines={2}>
                    {language === 'am' ? d.topicAm : d.topicEn}
                  </Text>
                  <Icon name="chevronRight" size={14} colour={theme.color.inkMuted} />
                </Pressable>
              ))}
            </View>
          )}

          {related.length > 0 && (
            <View style={styles.relatedBlock}>
              <Kicker language={language}>{t('noteRelatedVerseNotes')}</Kicker>
              {related.map((n) => {
                const span = spanOf(n)
                return (
                  <Pressable
                    key={n.id}
                    accessibilityRole="button"
                    onPress={() => router.push(`/note/${n.id}`)}
                    style={styles.relatedRow}
                  >
                    <View style={styles.relatedMain}>
                      {span !== null && (
                        <Text style={[styles.relatedRef, { fontFamily: f.label }]}>
                          {formatRef(spanRef(span), readerLanguage)}
                        </Text>
                      )}
                      <Text style={[styles.relatedText, { fontFamily: f.body }]} numberOfLines={2}>
                        {notePreview(n, 120)}
                      </Text>
                    </View>
                    <Icon name="chevronRight" size={14} colour={theme.color.inkMuted} />
                  </Pressable>
                )
              })}
            </View>
          )}
        </View>
      </RevealScrollView>

      <OptionSheet
        visible={pickingFolder}
        title={t('noteFolderLabel')}
        language={language}
        options={folderOptions}
        onSelect={chooseFolder}
        onClose={() => setPickingFolder(false)}
        footer={{
          label: t('folderNew'),
          icon: 'plus',
          onPress: () => {
            setPickingFolder(false)
            setNamingFolder(true)
          },
        }}
      />
      <NameDialog
        visible={namingFolder}
        title={t('folderNew')}
        initial=""
        confirmLabel={t('folderCreate')}
        language={language}
        problem={(name) => folderNameProblem(name, folders)}
        onConfirm={(name) => void makeFolder(cleanFolderName(name))}
        onCancel={() => setNamingFolder(false)}
      />
    </KeyboardAvoidingView>
  )
}

const styles = themedStyles(() => StyleSheet.create({
  screen: { flex: 1, backgroundColor: theme.color.bg },
  centred: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 18, padding: 28 },
  content: {},
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
    paddingHorizontal: 22,
    paddingBottom: 12,
  },
  headerKicker: { flex: 1 },
  saved: { fontSize: 12, color: theme.color.accent },
  trash: { padding: 6 },

  body: { paddingHorizontal: 22, paddingTop: 6, gap: 14 },
  refChip: {
    alignSelf: 'flex-start',
    gap: 3,
    paddingVertical: 9,
    paddingHorizontal: 14,
    borderRadius: theme.radius.md,
    backgroundColor: theme.color.tagBg,
  },
  refText: { fontSize: 13.5, color: theme.color.tagInk },
  refOpen: { fontSize: 11.5, color: theme.color.accentDeep },
  quote: { paddingVertical: 14, paddingHorizontal: 16 },
  quoteText: { fontSize: 15.5, lineHeight: 24, color: theme.color.inkBodySoft, fontStyle: 'italic' },

  folderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingVertical: 14,
    paddingHorizontal: 16,
    borderRadius: theme.radius.md,
    backgroundColor: theme.color.surface,
    borderWidth: 1,
    borderColor: theme.color.line,
  },
  folderLabel: { fontSize: 12.5, color: theme.color.inkMuted },
  folderName: { flex: 1, fontSize: 15, color: theme.color.ink, textAlign: 'right' },

  relatedBlock: { gap: 8, marginTop: 8 },
  relatedRow: {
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
  relatedMain: { flex: 1, gap: 2 },
  relatedRef: { fontSize: 11.5, color: theme.color.accent },
  relatedText: { flex: 1, fontSize: 14.5, color: theme.color.inkBody },
}))
