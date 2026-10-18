import { useCallback, useEffect, useMemo, useState, type ReactElement } from 'react'
import { FlatList, Pressable, RefreshControl, StyleSheet, Text, TextInput, View } from 'react-native'
import { useFocusEffect, useRouter } from 'expo-router'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { formatEthiopic, matchesQuery } from '@abide/domain'
import { Icon } from '../Icon'
import { FilterButton, FilterSheet, activeFilterCount, type FilterGroup } from '../FilterSheet'
import { showUndo } from './UndoToast'
import { getReflections, saveReflection } from '../../data/repository'
import { deleteNote, restoreNote } from '../../data/notes'
import { listDevotionEntries } from '../../data/devotion-entries'
import { alert } from '../../lib/alert'
import { onNotesChanged } from '../../lib/notes-events'
import { groupBySeries, type DevotionEntry, type SeriesGroup } from '../../lib/notes-model'
import { RANGES, inRange, type RangeKey } from '../../lib/ranges'
import { snippet, toPlain } from '../../lib/rich-text'
import { lineHeightFor } from '../../lib/i18n'
import { useProfile } from '../../lib/profile'
import { fonts, theme, themedStyles } from '../../lib/theme'

/**
 * The Reflections tab: what the member has written about devotions, by series.
 *
 * Each series is a header that folds away, with the devotions written about under it. The first
 * thing written about a devotion is its reflection; anything added beside it on the devotion page
 * is listed with it. Verse notes and notes of no particular subject are not here — they are on
 * the Notes tab.
 *
 * Private: no sharing and no export, and nothing here ever reaches an admin. The filters narrow
 * by the devotion's own date rather than by when it was written, so the date on a card and the
 * date the filter uses are the same date.
 */

type Row =
  | { type: 'group'; group: SeriesGroup; open: boolean }
  | { type: 'entry'; entry: DevotionEntry }

export function ReflectionsList({ top }: { top: ReactElement }) {
  const { language, t, sync } = useProfile()
  const router = useRouter()
  const insets = useSafeAreaInsets()
  const f = fonts(language)

  const [entries, setEntries] = useState<DevotionEntry[]>([])
  const [loading, setLoading] = useState(true)
  const [refreshing, setRefreshing] = useState(false)
  const [search, setSearch] = useState('')
  const [series, setSeries] = useState<string | null>(null)
  const [range, setRange] = useState<RangeKey>('rangeAll')
  const [from, setFrom] = useState('')
  const [to, setTo] = useState('')
  const [filterOpen, setFilterOpen] = useState(false)
  const [folded, setFolded] = useState<ReadonlySet<string>>(new Set())

  const reload = useCallback(async () => {
    try {
      setEntries(await listDevotionEntries(language))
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

  const rows: Row[] = useMemo(() => {
    const kept = entries.filter((e) => {
      if (series !== null && e.bookId !== series) return false
      if (!inRange(e.scheduledDate, range, from, to)) return false
      return matchesQuery(`${toPlain(e.body)} ${e.topicEn} ${e.topicAm}`, search)
    })
    const out: Row[] = []
    for (const group of groupBySeries(kept)) {
      const open = !folded.has(group.bookId)
      out.push({ type: 'group', group, open })
      if (open) for (const entry of group.entries) out.push({ type: 'entry', entry })
    }
    return out
  }, [entries, series, range, from, to, search, folded])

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

  const toggle = (bookId: string) =>
    setFolded((prev) => {
      const next = new Set(prev)
      if (next.has(bookId)) next.delete(bookId)
      else next.add(bookId)
      return next
    })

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
        keyExtractor={(row) => (row.type === 'group' ? `g:${row.group.bookId}` : row.entry.key)}
        contentContainerStyle={[styles.list, { paddingTop: insets.top + theme.space(2) }]}
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => void onRefresh()} />}
        ListHeaderComponent={
          <View style={styles.header}>
            {top}
            <Text style={[styles.count, { fontFamily: f.body }]}>
              {total === 1 ? t('reflectionCountOne') : t('reflectionCount', { count: total })}
            </Text>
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
        renderItem={({ item }) =>
          item.type === 'group' ? (
            <Pressable
              accessibilityRole="button"
              accessibilityState={{ expanded: item.open }}
              style={styles.groupHead}
              onPress={() => toggle(item.group.bookId)}
            >
              <Text style={[styles.groupTitle, { fontFamily: f.subtitle }]} numberOfLines={1}>
                {language === 'am' ? item.group.titleAm : item.group.titleEn}
              </Text>
              <Text style={[styles.groupCount, { fontFamily: f.label }]}>
                {t('seriesGroupCount', { count: item.group.entries.length })}
              </Text>
              <View style={[styles.chevron, item.open && styles.chevronOpen]}>
                <Icon name="chevronRight" size={14} colour={theme.color.inkMuted} />
              </View>
            </Pressable>
          ) : (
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
        }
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

  groupHead: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingTop: theme.space(1.5),
    paddingBottom: theme.space(0.5),
    paddingHorizontal: 4,
  },
  groupTitle: { flex: 1, fontSize: 19, color: theme.color.ink },
  groupCount: { fontSize: 11.5, color: theme.color.inkMuted },
  chevron: { transform: [{ rotate: '0deg' }] },
  chevronOpen: { transform: [{ rotate: '90deg' }] },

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
