import { useCallback, useEffect, useMemo, useState, type ReactElement } from 'react'
import { BackHandler, FlatList, Pressable, RefreshControl, StyleSheet, Text, TextInput, View } from 'react-native'
import { useFocusEffect, useRouter } from 'expo-router'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { formatEthiopic, matchesQuery } from '@abide/domain'
import { Icon } from '../Icon'
import { FilterButton, FilterSheet, activeFilterCount, type FilterGroup } from '../FilterSheet'
import { showUndo } from './UndoToast'
import { getReflections, saveReflection } from '../../data/repository'
import { deleteNote, restoreNote } from '../../data/notes'
import { listDevotionEntries, listRounds } from '../../data/devotion-entries'
import { alert } from '../../lib/alert'
import { onNotesChanged } from '../../lib/notes-events'
import {
  groupByRound, roundName,
  type DevotionEntry, type RoundGroup, type RoundInfo, type SeriesGroup,
} from '../../lib/notes-model'
import { RANGES, inRange, type RangeKey } from '../../lib/ranges'
import { snippet, toPlain } from '../../lib/rich-text'
import { lineHeightFor } from '../../lib/i18n'
import { useProfile } from '../../lib/profile'
import { fonts, theme, themedStyles } from '../../lib/theme'

/**
 * The Reflections tab: what the member has written about devotions, kept in a folder for each round.
 *
 * It opens on the folders, newest round first. A folder is named for its round (and says its main verse
 * and when it began); a tap opens it and shows what was written in it, under the series it belongs to,
 * with a way back. The first thing written about a devotion is its reflection; anything added beside it
 * on the devotion page is listed with it. Verse notes and notes of no particular subject are not here —
 * they are on the Notes tab.
 *
 * Search and filters work in both places. The moment there is a search or a filter, the folders give
 * way to what matches from every round, each round named above its series, so a reflection can be
 * found without remembering which round it was in.
 *
 * Private: no sharing and no export, and nothing here ever reaches an admin. The filters narrow
 * by the devotion's own date rather than by when it was written, so the date on a card and the
 * date the filter uses are the same date.
 */

type Row =
  | { type: 'folder'; group: RoundGroup }
  | { type: 'round'; group: RoundGroup }
  | { type: 'series'; roundKey: string; group: SeriesGroup }
  | { type: 'entry'; entry: DevotionEntry }

export function ReflectionsList({ top }: { top: ReactElement }) {
  const { language, t, sync } = useProfile()
  const router = useRouter()
  const insets = useSafeAreaInsets()
  const f = fonts(language)

  const [entries, setEntries] = useState<DevotionEntry[]>([])
  const [rounds, setRounds] = useState<RoundInfo[]>([])
  const [loading, setLoading] = useState(true)
  const [refreshing, setRefreshing] = useState(false)
  const [search, setSearch] = useState('')
  /** The round folder being looked inside, or null on the folders page. */
  const [folder, setFolder] = useState<string | null>(null)
  const [series, setSeries] = useState<string | null>(null)
  const [range, setRange] = useState<RangeKey>('rangeAll')
  const [from, setFrom] = useState('')
  const [to, setTo] = useState('')
  const [filterOpen, setFilterOpen] = useState(false)

  const reload = useCallback(async () => {
    try {
      const [list, known] = await Promise.all([listDevotionEntries(language), listRounds().catch(() => [])])
      setEntries(list)
      setRounds(known)
    } catch {
      // Offline on the web: keep what is shown.
    } finally {
      setLoading(false)
    }
  }, [language])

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

  const seriesChips = useMemo(() => {
    const seen = new Map<string, string>()
    for (const e of entries) {
      if (!seen.has(e.bookId)) seen.set(e.bookId, language === 'am' ? e.bookTitleAm : e.bookTitleEn)
    }
    return [...seen.entries()].map(([id, title]) => ({ id, title }))
  }, [entries, language])

  const roundTitle = useCallback(
    (round: RoundInfo | null): string => {
      if (round === null) return t('folderOthers')
      const name = roundName(round, rounds)
      return name.phase !== null
        ? t('phaseRoundName', { phase: name.phase, round: name.round })
        : t('roundName', { round: name.round })
    },
    [rounds, t],
  )

  /** Every folder, before any search or filter: what the folders page lists, and what a folder looks inside. */
  const folders = useMemo(() => groupByRound(entries, rounds), [entries, rounds])

  const filterGroups: FilterGroup[] = [
    ...(seriesChips.length > 1
      ? [{
          key: 'series',
          label: t('filterSeries'),
          defaultValue: 'all',
          value: series ?? 'all',
          options: [
            { value: 'all', label: t('allSeries') },
            ...seriesChips.map((s) => ({ value: s.id, label: s.title })),
          ],
        }]
      : []),
    {
      key: 'range',
      label: t('filterWhen'),
      defaultValue: 'rangeAll',
      value: range,
      options: RANGES.map((r) => ({ value: r, label: t(r) })),
    },
  ]
  const filtering = activeFilterCount(filterGroups) > 0 || search.trim() !== ''

  // A folder that has since emptied (its last reflection deleted) is no longer a place to look.
  const activeFolder = folder !== null && folders.some((g) => g.key === folder) ? folder : null
  const current = folders.find((g) => g.key === activeFolder) ?? null

  /** What matches the search and the filters, inside the folder being looked at (or in all of them). */
  const matching = useMemo(() => {
    const kept = entries.filter((e) => {
      if (series !== null && e.bookId !== series) return false
      if (!inRange(e.scheduledDate, range, from, to)) return false
      return matchesQuery(`${toPlain(e.body)} ${e.topicEn} ${e.topicAm}`, search)
    })
    return groupByRound(kept, rounds).filter((g) => activeFolder === null || g.key === activeFolder)
  }, [entries, rounds, series, range, from, to, search, activeFolder])

  const overview = activeFolder === null && !filtering
  const rows: Row[] = useMemo(() => {
    if (overview) return folders.map((group): Row => ({ type: 'folder', group }))
    const out: Row[] = []
    for (const group of matching) {
      // Inside a folder its name is already the heading; across all of them each round is named.
      if (activeFolder === null) out.push({ type: 'round', group })
      for (const s of group.series) {
        out.push({ type: 'series', roundKey: group.key, group: s })
        for (const entry of s.entries) out.push({ type: 'entry', entry })
      }
    }
    return out
  }, [overview, folders, matching, activeFolder])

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

  /*
   * Removing a reflection is writing it empty — the same thing the finish screen does when the
   * box is cleared — so it syncs like any other edit, and Undo is writing the words back.
   */
  const remove = (entry: DevotionEntry) => {
    alert(t('reflectionDeleteTitle'), t('noteDeleteBody'), [
      { text: t('cancel'), style: 'cancel' },
      {
        text: t('deleteConfirm'),
        style: 'destructive',
        onPress: () => {
          void (async () => {
            if (entry.noteId !== null) {
              const gone = await deleteNote(entry.noteId)
              await reload()
              if (gone) showUndo(t('reflectionDeleted'), () => void restoreNote(gone).then(reload), { aboveNav: true })
              return
            }
            const rows = (await getReflections(entry.dayId)).filter((r) =>
              entry.key.startsWith('s:') ? r.question_ordinal > 0 : r.question_ordinal === 0)
            for (const r of rows) await saveReflection(entry.dayId, r.question_ordinal, '')
            await reload()
            showUndo(t('reflectionDeleted'), () => {
              void (async () => {
                for (const r of rows) await saveReflection(entry.dayId, r.question_ordinal, r.body)
                await reload()
              })()
            }, { aboveNav: true })
          })()
        },
      },
    ])
  }

  const total = entries.length
  const scopeCount = overview ? total : matching.reduce((n, g) => n + g.count, 0)
  const countText = (n: number) => (n === 1 ? t('reflectionCountOne') : t('reflectionCount', { count: n }))

  return (
    <>
      <FilterSheet
        visible={filterOpen}
        groups={filterGroups}
        from={from}
        to={to}
        customRange={{ groupKey: 'range', value: 'rangeCustom' }}
        language={language}
        onClose={() => setFilterOpen(false)}
        onApply={({ values, from: nextFrom, to: nextTo }) => {
          if (values.series !== undefined) setSeries(values.series === 'all' ? null : values.series)
          setRange((values.range ?? 'rangeAll') as RangeKey)
          setFrom(nextFrom)
          setTo(nextTo)
          setFilterOpen(false)
        }}
      />

      <FlatList
        data={rows}
        keyExtractor={(row) =>
          row.type === 'folder'
            ? `f:${row.group.key}`
            : row.type === 'round'
              ? `r:${row.group.key}`
              : row.type === 'series'
                ? `s:${row.roundKey}:${row.group.bookId}`
                : row.entry.key
        }
        contentContainerStyle={[styles.list, { paddingTop: insets.top + theme.space(2) }]}
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => void onRefresh()} />}
        ListHeaderComponent={
          <View style={styles.header}>
            {top}
            {current !== null && (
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
                    {roundTitle(current.round)}
                  </Text>
                </View>
              </View>
            )}
            <Text style={[styles.count, { fontFamily: f.body }]}>{countText(scopeCount)}</Text>
            {total > 0 && (
              <View style={styles.searchRow}>
                <TextInput
                  style={[styles.search, { fontFamily: f.body }]}
                  placeholder={t('searchReflections')}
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
            )}
          </View>
        }
        ListEmptyComponent={
          loading ? null : (
            <Text style={[styles.empty, { fontFamily: f.body }]}>
              {total === 0 ? t('noReflectionsYet') : t('noResults')}
            </Text>
          )
        }
        renderItem={({ item }) => {
          if (item.type === 'folder') {
            const { round } = item.group
            const verse = round === null ? '' : language === 'am' ? round.mainVerseAm : round.mainVerseEn
            const began = round?.startsOn ? formatEthiopic(round.startsOn, language) : null
            return (
              <Pressable
                accessibilityRole="button"
                style={styles.folderCard}
                onPress={() => setFolder(item.group.key)}
              >
                <View style={styles.folderIcon}>
                  <Icon name="folder" size={22} colour={theme.color.accentDeep} />
                </View>
                <View style={styles.folderText}>
                  <Text style={[styles.folderName, { fontFamily: f.subtitle }]} numberOfLines={1}>
                    {roundTitle(round)}
                  </Text>
                  {verse !== '' && (
                    <Text style={[styles.folderVerse, { fontFamily: f.italic }]} numberOfLines={2}>
                      {verse}
                    </Text>
                  )}
                  <Text style={[styles.folderMeta, { fontFamily: f.label }]}>
                    {countText(item.group.count)}
                    {began !== null ? `  ·  ${began}` : ''}
                  </Text>
                </View>
                <Icon name="chevronRight" size={16} colour={theme.color.inkMuted} />
              </Pressable>
            )
          }

          if (item.type === 'round') {
            return (
              <View style={styles.roundHead}>
                <Icon name="folder" size={16} colour={theme.color.accentDeep} />
                <Text style={[styles.roundTitle, { fontFamily: f.subtitle }]} numberOfLines={1}>
                  {roundTitle(item.group.round)}
                </Text>
              </View>
            )
          }

          if (item.type === 'series') {
            return (
              <View style={styles.seriesHead}>
                <Text style={[styles.seriesTitle, { fontFamily: f.subtitle }]} numberOfLines={1}>
                  {language === 'am' ? item.group.titleAm : item.group.titleEn}
                </Text>
                <Text style={[styles.seriesCount, { fontFamily: f.label }]}>
                  {t('seriesGroupCount', { count: item.group.entries.length })}
                </Text>
              </View>
            )
          }

          return (
            <Pressable
              accessibilityRole="button"
              style={styles.card}
              onPress={() =>
                router.push(item.entry.noteId !== null ? `/note/${item.entry.noteId}` : `/day/${item.entry.dayId}`)
              }
            >
              <View style={styles.cardHead}>
                <View style={styles.dateTag}>
                  <Text style={[styles.dateTagText, { fontFamily: f.label }]}>
                    {formatEthiopic(item.entry.scheduledDate, language)}
                  </Text>
                </View>
                <Text style={[styles.cardTopic, { fontFamily: f.body }]} numberOfLines={1}>
                  {language === 'am' ? item.entry.topicAm : item.entry.topicEn}
                </Text>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={t('noteDelete')}
                  hitSlop={10}
                  onPress={() => remove(item.entry)}
                  style={styles.trash}
                >
                  <Icon name="trash" size={16} colour={theme.color.inkFaint} />
                </Pressable>
              </View>
              <Text
                style={[styles.body, { fontFamily: f.body, lineHeight: lineHeightFor(language, 15) }]}
                numberOfLines={3}
              >
                {snippet(item.entry.body, 240)}
              </Text>
            </Pressable>
          )
        }}
      />
    </>
  )
}

const styles = themedStyles(() => StyleSheet.create({
  list: {
    paddingHorizontal: theme.layout.screenPadding,
    paddingBottom: theme.layout.navClearance,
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
  empty: {
    textAlign: 'center',
    color: theme.color.inkMuted,
    marginTop: theme.space(6),
    paddingHorizontal: theme.space(3),
  },

  insideHead: { gap: theme.space(1) },
  backRow: { flexDirection: 'row', alignItems: 'center', gap: 6, alignSelf: 'flex-start' },
  backChevron: { transform: [{ rotate: '180deg' }] },
  insideTitleRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  insideTitle: { flex: 1, fontSize: 24, color: theme.color.ink },
  tool: { fontSize: 13, color: theme.color.accent },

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
  folderText: { flex: 1, gap: 2 },
  folderName: { fontSize: 18, color: theme.color.ink },
  folderVerse: { fontSize: 13, lineHeight: 18, color: theme.color.inkSecondary },
  folderMeta: { fontSize: 12, color: theme.color.inkMuted, marginTop: 1 },

  roundHead: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingTop: theme.space(1.5),
    paddingHorizontal: 4,
  },
  roundTitle: { flex: 1, fontSize: 20, color: theme.color.ink },
  seriesHead: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingTop: theme.space(1),
    paddingHorizontal: 4,
  },
  seriesTitle: { flex: 1, fontSize: 16, color: theme.color.inkSecondary },
  seriesCount: { fontSize: 11.5, color: theme.color.inkMuted },

  card: {
    backgroundColor: theme.color.surface,
    borderRadius: theme.radius.xl,
    borderWidth: 1,
    borderColor: theme.color.line,
    paddingTop: 13,
    paddingBottom: 15,
    paddingLeft: 16,
    paddingRight: 12,
    gap: theme.space(0.75),
  },
  cardHead: { flexDirection: 'row', alignItems: 'center', gap: theme.space(1) },
  dateTag: {
    paddingVertical: 3,
    paddingHorizontal: 9,
    borderRadius: theme.radius.pillSoft,
    backgroundColor: theme.color.tagBg,
  },
  dateTagText: { fontSize: 9, letterSpacing: 1.6, color: theme.color.tagInk },
  cardTopic: { flex: 1, fontSize: 13.5, color: theme.color.inkSecondary },
  trash: { padding: 4 },
  body: { fontSize: 15, color: theme.color.inkBodySoft },
}))
