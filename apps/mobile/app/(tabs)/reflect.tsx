import { useCallback, useMemo, useState } from 'react'
import {
  ActivityIndicator, FlatList, Pressable, RefreshControl, ScrollView, StyleSheet, Text,
  TextInput, View,
} from 'react-native'
import { useFocusEffect, useRouter } from 'expo-router'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { formatEthiopic, matchesQuery } from '@abide/domain'
import { PaperBackdrop } from '../../src/components/Backdrop'
import { listReflections, type ReflectionEntry } from '../../src/data/repository'
import { useProfile } from '../../src/lib/profile'
import { lineHeightFor, translate } from '../../src/lib/i18n'
import { FilterButton, FilterSheet, activeFilterCount, type FilterGroup } from '../../src/components/FilterSheet'
import { RANGES, inRange, type RangeKey } from '../../src/lib/ranges'
import { fonts, theme, themedStyles } from '../../src/lib/theme'
import { useScheme } from '../../src/lib/theme-provider'

/**
 * Everything the user has written, newest first.
 *
 * Private: no sharing and no export in v1, and nothing here ever reaches an admin —
 * the reflections table has no admin policy at all, which is a database guarantee
 * rather than a promise this screen makes. There is deliberately no share affordance
 * anywhere on it, because drawing one would misrepresent that.
 *
 * The filters narrow by the devotion's own date rather than by when the reflection was
 * typed. Those differ whenever someone writes on an old day, and filtering by the
 * hidden one would show a card dated last spring under "last month" — the date on the
 * card and the date the filter uses have to be the same date.
 */

/** Months back, or null for everything. */

export default function Reflect() {
  useScheme()
  const { language, sync } = useProfile()
  const router = useRouter()
  const insets = useSafeAreaInsets()

  const [entries, setEntries] = useState<ReflectionEntry[]>([])
  const [search, setSearch] = useState('')
  const [series, setSeries] = useState<string | null>(null)
  const [range, setRange] = useState<RangeKey>('rangeAll')
  const [from, setFrom] = useState('')
  const [to, setTo] = useState('')
  const [loading, setLoading] = useState(true)
  const [refreshing, setRefreshing] = useState(false)
  const [filterOpen, setFilterOpen] = useState(false)

  const reload = useCallback(async () => {
    const rows = await listReflections()
    setEntries(rows)
    setLoading(false)
  }, [])

  useFocusEffect(
    useCallback(() => {
      void reload()
    }, [reload]),
  )

  const onRefresh = useCallback(async () => {
    setRefreshing(true)
    await sync({ force: true })
    await reload()
    setRefreshing(false)
  }, [sync, reload])

  const t = (key: Parameters<typeof translate>[0], vars?: Record<string, string | number>) =>
    translate(key, language, vars)
  const f = fonts(language)

  /* Only series that actually have something written in them. */
  const seriesChips = useMemo(() => {
    const seen = new Map<string, string>()
    for (const e of entries) {
      if (!seen.has(e.book_id)) {
        seen.set(e.book_id, language === 'am' ? e.book_title_am : e.book_title_en)
      }
    }
    return [...seen.entries()].map(([id, title]) => ({ id, title }))
  }, [entries, language])

  const results = useMemo(() => {
    return entries.filter((e) => {
      if (series !== null && e.book_id !== series) return false
      if (!inRange(e.scheduled_date, range, from, to)) return false
      // Searching your own writing has the same Ethiopic folding problem as the
      // library, and the same fix.
      return matchesQuery(`${e.body} ${e.topic_en} ${e.topic_am}`, search)
    })
  }, [entries, search, series, range, from, to])

  /* The series (when there is more than one) and the date range: what used to be chip rows. */
  const filterGroups: FilterGroup[] = [
    ...(seriesChips.length > 1
      ? [
          {
            key: 'series',
            label: t('filterSeries'),
            defaultValue: 'all',
            value: series ?? 'all',
            options: [
              { value: 'all', label: t('allSeries') },
              ...seriesChips.map((s) => ({ value: s.id, label: s.title })),
            ],
          },
        ]
      : []),
    {
      key: 'range',
      label: t('filterWhen'),
      defaultValue: 'rangeAll',
      value: range,
      options: RANGES.map((r) => ({ value: r, label: t(r) })),
    },
  ]

  if (loading) {
    return (
      <View style={styles.centered}>
        <PaperBackdrop />
        <ActivityIndicator color={theme.color.accent} />
      </View>
    )
  }

  return (
    <View style={styles.screen}>
      <PaperBackdrop />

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
        data={results}
        keyExtractor={(e) => `${e.devotion_day_id}:${e.question_ordinal}`}
        contentContainerStyle={[styles.list, { paddingTop: insets.top + theme.space(2) }]}
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
        refreshControl={
          <RefreshControl refreshing={refreshing} onRefresh={() => void onRefresh()} />
        }
        ListHeaderComponent={
          <View style={styles.header}>
            <Text style={[styles.kicker, { fontFamily: f.label }]}>{t('journalKicker')}</Text>
            <View style={styles.titleRow}>
              <Text
                accessibilityRole="header"
                style={[styles.title, { fontFamily: f.title }]}
              >
                {t('reflectionsTitle')}
              </Text>
              <Text style={[styles.count, { fontFamily: f.body }]}>
                {entries.length === 1
                  ? t('reflectionCountOne')
                  : t('reflectionCount', { count: entries.length })}
              </Text>
            </View>

            {entries.length > 0 && (
              <>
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
              </>
            )}
          </View>
        }
        ListEmptyComponent={
          <Text style={[styles.empty, { fontFamily: f.body }]}>
            {entries.length === 0 ? t('noReflectionsYet') : t('noResults')}
          </Text>
        }
        renderItem={({ item }) => (
          <Pressable
            accessibilityRole="button"
            style={styles.card}
            onPress={() => router.push(`/day/${item.devotion_day_id}`)}
          >
            <View style={styles.cardHead}>
              <View style={styles.dateTag}>
                <Text style={[styles.dateTagText, { fontFamily: f.label }]}>
                  {formatEthiopic(item.scheduled_date, language)}
                </Text>
              </View>
              <Text style={[styles.cardSeries, { fontFamily: f.body }]} numberOfLines={1}>
                {language === 'am' ? item.book_title_am : item.book_title_en}
              </Text>
            </View>

            <Text style={[styles.cardTitle, { fontFamily: f.subtitle }]} numberOfLines={2}>
              {language === 'am' ? item.topic_am : item.topic_en}
            </Text>
            <Text
              style={[
                styles.body,
                { fontFamily: f.body, lineHeight: lineHeightFor(language, 15) },
              ]}
              numberOfLines={2}
            >
              {item.body}
            </Text>
          </Pressable>
        )}
      />
    </View>
  )
}


const styles = themedStyles(() => StyleSheet.create({
  screen: { flex: 1, backgroundColor: theme.color.bg },
  centered: { flex: 1, alignItems: 'center', justifyContent: 'center' },

  list: {
    paddingHorizontal: theme.layout.screenPadding,
    paddingBottom: theme.layout.navClearance,
    gap: theme.space(1.5),
  },
  header: { gap: theme.space(1.5), marginBottom: theme.space(0.5) },
  kicker: {
    fontSize: theme.size.kicker,
    letterSpacing: theme.tracking.kicker,
    color: theme.color.kicker,
  },
  titleRow: { flexDirection: 'row', alignItems: 'baseline', gap: theme.space(1.5) },
  title: { flex: 1, fontSize: 36, color: theme.color.ink },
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

  card: {
    backgroundColor: theme.color.surface,
    borderRadius: theme.radius.xl,
    borderWidth: 1,
    borderColor: theme.color.line,
    paddingTop: 15,
    paddingBottom: 16,
    paddingLeft: 18,
    paddingRight: 16,
    gap: theme.space(0.75),
  },
  cardHead: { flexDirection: 'row', alignItems: 'center', gap: theme.space(1) },
  /* Lime, so the date reads as a tag rather than as more meta text. */
  dateTag: {
    paddingVertical: 3,
    paddingHorizontal: 9,
    borderRadius: theme.radius.pillSoft,
    backgroundColor: theme.color.tagBg,
  },
  dateTagText: { fontSize: 9, letterSpacing: 1.6, color: theme.color.tagInk },
  cardSeries: { flex: 1, fontSize: 12, color: theme.color.inkMuted },
  cardTitle: { fontSize: 21, lineHeight: 25, color: theme.color.ink },
  body: { fontSize: 15, color: theme.color.inkBodySoft },
}))
