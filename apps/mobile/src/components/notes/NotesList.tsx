import { useCallback, useEffect, useMemo, useState, type ReactElement } from 'react'
import { BackHandler, FlatList, Pressable, RefreshControl, StyleSheet, Text, TextInput, View } from 'react-native'
import { useFocusEffect, useRouter } from 'expo-router'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { formatRef } from '@abide/content'
import { formatEthiopic, matchesQuery } from '@abide/domain'
import { Icon } from '../Icon'
import { FilterButton, FilterSheet, activeFilterCount, type FilterGroup } from '../FilterSheet'
import { NameDialog } from './NameDialog'
import { OptionSheet, type SheetOption } from './OptionSheet'
import { showUndo } from './UndoToast'
import {
  createFolder, deleteFolder, deleteNote, listFolders, listNotes, moveNotes, renameFolder,
  restoreNote, type Note, type NoteFolder,
} from '../../data/notes'
import { alert } from '../../lib/alert'
import { onNotesChanged } from '../../lib/notes-events'
import {
  cleanFolderName, effectiveFolder, folderCounts, folderNameProblem, notePreview, spanOf, spanRef,
} from '../../lib/notes-model'
import { RANGES, inRange, type RangeKey } from '../../lib/ranges'
import { toPlain } from '../../lib/rich-text'
import { lineHeightFor } from '../../lib/i18n'
import { useProfile } from '../../lib/profile'
import { fonts, theme, themedStyles } from '../../lib/theme'

/**
 * The Notes tab: verse notes and notes of no particular subject, kept in folders.
 *
 * It opens on the folders. "All notes" and "Untitled" (where a note is when it has no folder, and
 * always there) come first, then the member's own folders; a tap opens one and shows the notes in
 * it, with a way back. Folders are one level deep.
 *
 * Search and filters work in both places. Inside a folder they narrow that folder; on the folders
 * page, the moment there is a search or a filter, the folders give way to the matching notes from
 * all of them, each labelled with its folder — so a note can be found without knowing where it is.
 *
 * A long press on a note starts a selection, from which notes can be moved to a folder or deleted
 * together. Devotion notes are not here — they belong to the Reflections tab, under their series.
 */
const ALL = '__all'
const UNTITLED = '__untitled'

type Naming = { mode: 'create' } | { mode: 'rename'; folder: NoteFolder } | null
type TypeKey = 'all' | 'verse' | 'custom'

type Row =
  | { type: 'folder'; key: string; name: string; count: number; all?: boolean }
  | { type: 'note'; note: Note }

export function NotesList({ top }: { top: ReactElement }) {
  const { profile, language, t, sync } = useProfile()
  const router = useRouter()
  const insets = useSafeAreaInsets()
  const f = fonts(language)
  const readerLanguage = profile?.reader_language ?? language

  const [notes, setNotes] = useState<Note[]>([])
  const [folders, setFolders] = useState<NoteFolder[]>([])
  const [loading, setLoading] = useState(true)
  const [refreshing, setRefreshing] = useState(false)
  const [search, setSearch] = useState('')
  /** The folder being looked inside, or null on the folders page. */
  const [folder, setFolder] = useState<string | null>(null)
  const [type, setType] = useState<TypeKey>('all')
  const [range, setRange] = useState<RangeKey>('rangeAll')
  const [from, setFrom] = useState('')
  const [to, setTo] = useState('')
  const [filterOpen, setFilterOpen] = useState(false)
  const [selected, setSelected] = useState<ReadonlySet<string> | null>(null)
  const [moving, setMoving] = useState(false)
  const [naming, setNaming] = useState<Naming>(null)
  /** Set when a folder is created from the move sheet, so the notes follow into it. */
  const [moveAfterCreate, setMoveAfterCreate] = useState(false)

  const reload = useCallback(async () => {
    try {
      const [n, fs] = await Promise.all([listNotes(), listFolders()])
      setNotes(n.filter((x) => x.kind !== 'devotion'))
      setFolders(fs)
    } catch {
      // Offline on the web, or a server without notes yet: show what there is, which is nothing.
    } finally {
      setLoading(false)
    }
  }, [])

  useFocusEffect(
    useCallback(() => {
      void reload()
    }, [reload]),
  )

  /* A note put back by Undo, or changed from elsewhere, shows without leaving and returning. */
  useEffect(() => onNotesChanged(() => void reload()), [reload])

  const onRefresh = useCallback(async () => {
    setRefreshing(true)
    await sync({ force: true })
    await reload()
    setRefreshing(false)
  }, [sync, reload])

  // A folder that has since gone (deleted on another phone) is no longer a place to look.
  const activeFolder =
    folder === null || folder === ALL || folder === UNTITLED || folders.some((x) => x.id === folder)
      ? folder
      : null
  const current = folders.find((x) => x.id === activeFolder) ?? null

  const counts = useMemo(() => folderCounts(notes), [notes])
  const untitledCount = notes.filter((n) => effectiveFolder(n, folders) === null).length

  const filterGroups: FilterGroup[] = [
    {
      key: 'type',
      label: t('filterType'),
      defaultValue: 'all',
      value: type,
      options: [
        { value: 'all', label: t('typeAll') },
        { value: 'verse', label: t('typeVerse') },
        { value: 'custom', label: t('typeCustom') },
      ],
    },
    {
      key: 'range',
      label: t('filterWhen'),
      defaultValue: 'rangeAll',
      value: range,
      options: RANGES.map((r) => ({ value: r, label: t(r) })),
    },
  ]
  const filtering = activeFilterCount(filterGroups) > 0 || search.trim() !== ''

  /** The notes that match the search and the filters, inside the folder being looked at (or in all of them). */
  const shown = useMemo(
    () =>
      notes.filter((n) => {
        const where = effectiveFolder(n, folders)
        if (activeFolder === UNTITLED && where !== null) return false
        if (activeFolder !== null && activeFolder !== ALL && activeFolder !== UNTITLED && where !== activeFolder) {
          return false
        }
        if (type !== 'all' && (type === 'verse') !== (n.kind === 'verse')) return false
        if (!inRange(n.updated_at.slice(0, 10), range, from, to)) return false
        const span = spanOf(n)
        const reference = span === null ? '' : formatRef(spanRef(span), readerLanguage)
        return matchesQuery(`${toPlain(n.body)} ${reference}`, search)
      }),
    [notes, folders, activeFolder, search, type, range, from, to, readerLanguage],
  )

  /* The folders page, until there is something to search or filter for. */
  const overview = activeFolder === null && !filtering
  const rows: Row[] = useMemo(() => {
    if (overview) {
      return [
        { type: 'folder', key: ALL, name: t('folderAll'), count: notes.length, all: true },
        { type: 'folder', key: UNTITLED, name: t('folderUntitled'), count: untitledCount },
        ...folders.map((x): Row => ({ type: 'folder', key: x.id, name: x.name, count: counts.get(x.id) ?? 0 })),
      ]
    }
    return shown.map((note): Row => ({ type: 'note', note }))
  }, [overview, notes.length, untitledCount, folders, counts, shown, t])

  /* Android's back button leaves a folder before it leaves the tab. */
  useFocusEffect(
    useCallback(() => {
      if (folder === null) return undefined
      const sub = BackHandler.addEventListener('hardwareBackPress', () => {
        setFolder(null)
        return true
      })
      return () => sub.remove()
    }, [folder]),
  )

  const folderName = (id: string | null) =>
    id === null ? t('folderUntitled') : (folders.find((x) => x.id === id)?.name ?? t('folderUntitled'))

  /* ----------------------------------------------------------------- selecting */
  const toggleSelected = (id: string) =>
    setSelected((prev) => {
      const next = new Set(prev ?? [])
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next.size === 0 ? null : next
    })

  const deleteSelected = () => {
    const ids = [...(selected ?? [])]
    alert(t('notesDeleteTitle', { count: ids.length }), t('noteDeleteBody'), [
      { text: t('cancel'), style: 'cancel' },
      {
        text: t('deleteConfirm'),
        style: 'destructive',
        onPress: () => {
          void (async () => {
            const gone: Note[] = []
            for (const id of ids) {
              const note = await deleteNote(id)
              if (note) gone.push(note)
            }
            setSelected(null)
            await reload()
            showUndo(
              gone.length === 1 ? t('noteDeleted') : t('notesDeleted', { count: gone.length }),
              () => void Promise.all(gone.map((n) => restoreNote(n))).then(reload),
              { aboveNav: true },
            )
          })()
        },
      },
    ])
  }

  const moveSelected = async (target: string | null) => {
    const ids = [...(selected ?? [])]
    setMoving(false)
    await moveNotes(ids, target)
    setSelected(null)
    await reload()
  }

  /* ------------------------------------------------------------------ folders */
  const confirmDeleteFolder = (target: NoteFolder) => {
    const inside = notes.filter((n) => n.folder_id === target.id).length
    const title = t('deleteFolderTitle', { name: target.name })
    const run = (what: 'move' | 'delete') =>
      void (async () => {
        await deleteFolder(target.id, what)
        setFolder(null)
        await reload()
      })()
    if (inside === 0) {
      alert(title, t('deleteFolderEmpty'), [
        { text: t('cancel'), style: 'cancel' },
        { text: t('deleteConfirm'), style: 'destructive', onPress: () => run('move') },
      ])
      return
    }
    alert(title, inside === 1 ? t('deleteFolderBodyOne') : t('deleteFolderBody', { count: inside }), [
      { text: t('cancel'), style: 'cancel' },
      { text: t('deleteFolderMove'), onPress: () => run('move') },
      { text: t('deleteFolderAll'), style: 'destructive', onPress: () => run('delete') },
    ])
  }

  const submitName = async (raw: string) => {
    const name = cleanFolderName(raw)
    const mode = naming
    setNaming(null)
    if (mode === null) return
    if (mode.mode === 'rename') {
      await renameFolder(mode.folder.id, name)
    } else {
      const made = await createFolder(name)
      if (moveAfterCreate) {
        setMoveAfterCreate(false)
        await moveSelected(made.id)
        return
      }
      setFolder(made.id)
    }
    await reload()
  }

  const moveOptions: SheetOption[] = [
    { key: UNTITLED, label: t('folderUntitled'), icon: 'folder' },
    ...folders.map((x) => ({ key: x.id, label: x.name, icon: 'folder' as const })),
  ]

  /* -------------------------------------------------------------------- render */
  const selecting = selected !== null

  const bar = selecting ? (
    <View style={styles.selectBar}>
      <Pressable accessibilityRole="button" hitSlop={8} onPress={() => setSelected(null)}>
        <Text style={[styles.barAction, { fontFamily: f.label }]}>{t('cancel')}</Text>
      </Pressable>
      <Text style={[styles.barCount, { fontFamily: f.uiMedium }]}>
        {t('noteSelectedCount', { count: selected.size })}
      </Text>
      <Pressable accessibilityRole="button" hitSlop={8} onPress={() => setMoving(true)} style={styles.barButton}>
        <Icon name="folder" size={18} colour={theme.color.accentBright} />
        <Text style={[styles.barButtonText, { fontFamily: f.label }]}>{t('noteMove')}</Text>
      </Pressable>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={t('noteDelete')}
        hitSlop={8}
        onPress={deleteSelected}
        style={styles.barButton}
      >
        <Icon name="trash" size={18} colour={theme.color.accentBright} />
      </Pressable>
    </View>
  ) : null

  const insideTitle =
    activeFolder === ALL ? t('folderAll') : activeFolder === UNTITLED ? t('folderUntitled') : (current?.name ?? '')
  const scopeCount = overview ? notes.length : shown.length

  return (
    <View style={styles.root}>
      <FilterSheet
        visible={filterOpen}
        groups={filterGroups}
        from={from}
        to={to}
        customRange={{ groupKey: 'range', value: 'rangeCustom' }}
        language={language}
        onClose={() => setFilterOpen(false)}
        onApply={({ values, from: nextFrom, to: nextTo }) => {
          setType((values.type ?? 'all') as TypeKey)
          setRange((values.range ?? 'rangeAll') as RangeKey)
          setFrom(nextFrom)
          setTo(nextTo)
          setFilterOpen(false)
        }}
      />

      <FlatList
        data={rows}
        keyExtractor={(row) => (row.type === 'folder' ? `f:${row.key}` : row.note.id)}
        contentContainerStyle={[styles.list, { paddingTop: insets.top + theme.space(2) }]}
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => void onRefresh()} />}
        ListHeaderComponent={
          <View style={styles.header}>
            {top}
            {activeFolder !== null ? (
              <View style={styles.insideHead}>
                <Pressable
                  accessibilityRole="button"
                  hitSlop={8}
                  style={styles.backRow}
                  onPress={() => setFolder(null)}
                >
                  <View style={styles.backChevron}>
                    <Icon name="chevronRight" size={14} colour={theme.color.accent} />
                  </View>
                  <Text style={[styles.tool, { fontFamily: f.label }]}>{t('folderBack')}</Text>
                </Pressable>
                <View style={styles.insideTitleRow}>
                  <Icon name="folder" size={20} colour={theme.color.accentDeep} />
                  <Text style={[styles.insideTitle, { fontFamily: f.subtitle }]} numberOfLines={1}>
                    {insideTitle}
                  </Text>
                </View>
              </View>
            ) : null}
            <Text style={[styles.count, { fontFamily: f.body }]}>
              {scopeCount === 1 ? t('notesCountOne') : t('notesCount', { count: scopeCount })}
            </Text>
            {bar}
            <View style={styles.searchRow}>
              <TextInput
                style={[styles.search, { fontFamily: f.body }]}
                placeholder={t('searchNotes')}
                placeholderTextColor={theme.color.inkMuted}
                value={search}
                onChangeText={setSearch}
              />
              <FilterButton
                count={activeFilterCount(filterGroups)}
                onPress={() => setFilterOpen(true)}
                language={language}
              />
            </View>
            {current !== null && (
              <View style={styles.folderTools}>
                <Pressable accessibilityRole="button" hitSlop={8} onPress={() => setNaming({ mode: 'rename', folder: current })}>
                  <Text style={[styles.tool, { fontFamily: f.label }]}>{t('folderRename')}</Text>
                </Pressable>
                <Pressable accessibilityRole="button" hitSlop={8} onPress={() => confirmDeleteFolder(current)}>
                  <Text style={[styles.tool, styles.toolDanger, { fontFamily: f.label }]}>{t('folderDelete')}</Text>
                </Pressable>
              </View>
            )}
          </View>
        }
        ListFooterComponent={
          overview ? (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={t('folderNew')}
              style={styles.newFolderCard}
              onPress={() => setNaming({ mode: 'create' })}
            >
              <Icon name="plus" size={18} colour={theme.color.accentDeep} />
              <Text style={[styles.newFolderText, { fontFamily: f.label }]}>{t('folderNew')}</Text>
            </Pressable>
          ) : null
        }
        ListEmptyComponent={
          loading ? null : (
            <Text style={[styles.empty, { fontFamily: f.body }]}>
              {notes.length === 0
                ? t('noNotesYet')
                : !filtering && activeFolder !== null
                  ? t('noNotesInFolder')
                  : t('noResults')}
            </Text>
          )
        }
        renderItem={({ item: row }) => {
          if (row.type === 'folder') {
            return (
              <Pressable
                accessibilityRole="button"
                style={styles.folderCard}
                onPress={() => setFolder(row.key)}
              >
                <View style={[styles.folderIcon, row.all && styles.folderIconAll]}>
                  <Icon name="folder" size={22} colour={row.all ? theme.color.accentBright : theme.color.accentDeep} />
                </View>
                <View style={styles.folderText}>
                  <Text style={[styles.folderName, { fontFamily: f.subtitle }]} numberOfLines={1}>
                    {row.name}
                  </Text>
                  <Text style={[styles.folderMeta, { fontFamily: f.label }]}>
                    {row.count === 0
                      ? t('folderEmpty')
                      : row.count === 1
                        ? t('notesCountOne')
                        : t('notesCount', { count: row.count })}
                  </Text>
                </View>
                <Icon name="chevronRight" size={16} colour={theme.color.inkMuted} />
              </Pressable>
            )
          }
          const item = row.note
          const span = spanOf(item)
          const on = selected?.has(item.id) === true
          return (
            <Pressable
              accessibilityRole="button"
              accessibilityState={{ selected: on }}
              style={[styles.card, on && styles.cardOn]}
              delayLongPress={350}
              onLongPress={() => toggleSelected(item.id)}
              onPress={() => (selecting ? toggleSelected(item.id) : router.push(`/note/${item.id}`))}
            >
              <View style={styles.cardHead}>
                {selecting && (
                  <View style={[styles.check, on && styles.checkOn]}>
                    {on && <Icon name="check" size={13} colour={theme.color.accentBright} strokeWidth={3} />}
                  </View>
                )}
                {span !== null ? (
                  <View style={styles.refTag}>
                    <Text style={[styles.refTagText, { fontFamily: f.label }]}>
                      {formatRef(spanRef(span), readerLanguage)}
                    </Text>
                  </View>
                ) : (
                  <Icon name="note" size={15} colour={theme.color.inkFaint} />
                )}
                <Text style={[styles.cardMeta, { fontFamily: f.label }]} numberOfLines={1}>
                  {formatEthiopic(item.updated_at.slice(0, 10), language)}
                  {activeFolder === null || activeFolder === ALL
                    ? `  ·  ${folderName(effectiveFolder(item, folders))}`
                    : ''}
                </Text>
              </View>
              <Text
                style={[styles.body, { fontFamily: f.body, lineHeight: lineHeightFor(language, 15) }]}
                numberOfLines={3}
              >
                {notePreview(item, 240)}
              </Text>
            </Pressable>
          )
        }}
      />

      {!selecting && (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={t('addNote')}
          style={({ pressed }) => [styles.fab, pressed && styles.fabPressed]}
          onPress={() =>
            router.push({
              pathname: '/note/[id]',
              params: {
                id: 'new',
                kind: 'custom',
                folder: current !== null ? current.id : '',
              },
            })
          }
        >
          <Icon name="plus" size={26} colour={theme.color.accentBright} strokeWidth={2.4} />
        </Pressable>
      )}

      <OptionSheet
        visible={moving}
        title={t('noteMove')}
        language={language}
        options={moveOptions}
        onSelect={(key) => void moveSelected(key === UNTITLED ? null : key)}
        onClose={() => setMoving(false)}
        footer={{
          label: t('folderNew'),
          icon: 'plus',
          onPress: () => {
            setMoving(false)
            setMoveAfterCreate(true)
            setNaming({ mode: 'create' })
          },
        }}
      />

      <NameDialog
        visible={naming !== null}
        title={naming?.mode === 'rename' ? t('folderRename') : t('folderNew')}
        initial={naming?.mode === 'rename' ? naming.folder.name : ''}
        confirmLabel={naming?.mode === 'rename' ? t('folderSave') : t('folderCreate')}
        language={language}
        problem={(name) =>
          folderNameProblem(name, folders, naming?.mode === 'rename' ? naming.folder.id : undefined)
        }
        onConfirm={(name) => void submitName(name)}
        onCancel={() => {
          setNaming(null)
          setMoveAfterCreate(false)
        }}
      />
    </View>
  )
}

const styles = themedStyles(() => StyleSheet.create({
  root: { flex: 1 },
  list: {
    paddingHorizontal: theme.layout.screenPadding,
    paddingBottom: theme.layout.navClearance + 70,
    gap: theme.space(1.25),
  },
  header: { gap: theme.space(1.5), marginBottom: theme.space(0.5) },
  count: { fontSize: 12.5, color: theme.color.inkMuted },
  searchRow: { flexDirection: 'row', gap: 10 },
  search: {
    flex: 1,
    backgroundColor: theme.color.surface,
    borderRadius: theme.radius.md,
    borderWidth: 1,
    borderColor: theme.color.line,
    paddingHorizontal: theme.space(2),
    paddingVertical: theme.space(1.5),
    fontSize: 15,
    color: theme.color.ink,
  },
  newFolderCard: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    marginTop: theme.space(0.5),
    paddingVertical: 15,
    borderRadius: theme.radius.xl,
    borderWidth: 1.5,
    borderStyle: 'dashed',
    borderColor: theme.color.line,
  },
  newFolderText: { fontSize: 13.5, color: theme.color.accentDeep },

  insideHead: { gap: theme.space(1) },
  backRow: { flexDirection: 'row', alignItems: 'center', gap: 6, alignSelf: 'flex-start' },
  backChevron: { transform: [{ rotate: '180deg' }] },
  insideTitleRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  insideTitle: { flex: 1, fontSize: 24, color: theme.color.ink },

  folderCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
    backgroundColor: theme.color.surface,
    borderRadius: theme.radius.xl,
    borderWidth: 1,
    borderColor: theme.color.line,
    paddingVertical: 14,
    paddingHorizontal: 16,
  },
  folderIcon: {
    width: 44,
    height: 44,
    borderRadius: 14,
    backgroundColor: theme.color.tagBg,
    alignItems: 'center',
    justifyContent: 'center',
  },
  folderIconAll: { backgroundColor: theme.color.selected },
  folderText: { flex: 1, gap: 2 },
  folderName: { fontSize: 18, color: theme.color.ink },
  folderMeta: { fontSize: 12, color: theme.color.inkMuted },
  folderTools: { flexDirection: 'row', gap: 22, paddingHorizontal: 4 },
  tool: { fontSize: 13, color: theme.color.accent },
  toolDanger: { color: theme.color.danger },
  empty: {
    textAlign: 'center',
    color: theme.color.inkMuted,
    marginTop: theme.space(5),
    paddingHorizontal: theme.space(3),
  },

  selectBar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
    paddingVertical: 10,
    paddingHorizontal: 16,
    borderRadius: theme.radius.md,
    backgroundColor: theme.color.selected,
  },
  barAction: { fontSize: 13, color: theme.color.onInkSecondary },
  barCount: { flex: 1, fontSize: 14, color: theme.color.onInk, textAlign: 'center' },
  barButton: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  barButtonText: { fontSize: 13, color: theme.color.accentBright },

  card: {
    backgroundColor: theme.color.surface,
    borderRadius: theme.radius.xl,
    borderWidth: 1,
    borderColor: theme.color.line,
    paddingVertical: 14,
    paddingHorizontal: 16,
    gap: theme.space(0.75),
  },
  cardOn: { borderColor: theme.color.accent, backgroundColor: theme.color.tagBg },
  cardHead: { flexDirection: 'row', alignItems: 'center', gap: theme.space(1) },
  check: {
    width: 20,
    height: 20,
    borderRadius: 10,
    borderWidth: 1.5,
    borderColor: theme.color.line,
    alignItems: 'center',
    justifyContent: 'center',
  },
  checkOn: { backgroundColor: theme.color.selected, borderColor: theme.color.selected },
  refTag: {
    paddingVertical: 3,
    paddingHorizontal: 9,
    borderRadius: theme.radius.pillSoft,
    backgroundColor: theme.color.tagBg,
  },
  refTagText: { fontSize: 11, color: theme.color.tagInk },
  cardMeta: { flex: 1, fontSize: 11.5, color: theme.color.inkMuted },
  body: { fontSize: 15, color: theme.color.inkBodySoft },

  fab: {
    position: 'absolute',
    right: 22,
    bottom: theme.layout.navClearance - 6,
    width: 58,
    height: 58,
    borderRadius: 29,
    backgroundColor: theme.color.selected,
    alignItems: 'center',
    justifyContent: 'center',
    ...theme.shadow.cardBig,
  },
  fabPressed: { opacity: 0.85 },
}))
