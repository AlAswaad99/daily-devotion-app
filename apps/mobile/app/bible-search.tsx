import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { ActivityIndicator, FlatList, Pressable, StyleSheet, Text, TextInput, View } from 'react-native'
import { useLocalSearchParams, useRouter } from 'expo-router'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { BOOKS } from '@abide/content'
import { PaperBackdrop } from '../src/components/Backdrop'
import { Icon } from '../src/components/Icon'
import { OptionSheet, type SheetOption } from '../src/components/notes/OptionSheet'
import { ScopeSheet } from '../src/components/ScopeSheet'
import { BackButton, Chip, ChipRow } from '../src/components/ui'
import { getMeta, setMeta } from '../src/db/database'
import { countVerses, findVerses } from '../src/lib/bible-find'
import {
  highlight, planSearch, type BibleHit, type FindCounts, type FindRequest, type Plan, type Scope,
  type SearchMode, type SearchSpec,
} from '../src/lib/bible-search'
import { lineHeightFor, type StringKey } from '../src/lib/i18n'
import { log } from '../src/lib/log'
import { useProfile } from '../src/lib/profile'
import { bookName, listTranslations, type Translation } from '../src/lib/scripture'
import { fonts, theme, themedStyles } from '../src/lib/theme'
import { useScheme } from '../src/lib/theme-provider'

/**
 * Searching the whole Bible.
 *
 * The results come a page at a time as the list is scrolled, in Bible order, so a word that is in
 * four thousand verses is no slower to start than one that is in four. The search runs as you type
 * (it is a full-text index on the phone, not a scan), with the matched words picked out in each
 * verse. Where to look — the whole Bible, a testament or one book — and how to match — all the
 * words, any of them, the exact phrase, whole words, forgiving typos — are chips above the list.
 */
const PAGE = 40
const RECENT_KEY = 'reader.recentSearches'
const RECENT_MAX = 8

interface Found {
  /** Nothing matched as typed, so these are the near spellings of it. */
  similar: boolean
  hits: BibleHit[]
  plans: Record<string, Plan>
  hasMore: boolean
  counts: FindCounts
}

const parseRecent = (raw: string | null): string[] => {
  try {
    const list = raw ? (JSON.parse(raw) as unknown) : []
    return Array.isArray(list) ? list.filter((x): x is string => typeof x === 'string').slice(0, RECENT_MAX) : []
  } catch {
    return []
  }
}

export default function BibleSearch() {
  useScheme()
  const { profile, language, t } = useProfile()
  const router = useRouter()
  /* The book the member was reading, offered first as a place to search. */
  const params = useLocalSearchParams<{ book?: string }>()
  const currentBook = params.book ? Number(params.book) : null
  const insets = useSafeAreaInsets()
  const f = fonts(language)
  const readerLanguage = profile?.reader_language ?? language

  const [translations, setTranslations] = useState<Translation[]>([])
  const [query, setQuery] = useState('')
  const [mode, setMode] = useState<SearchMode>('all')
  const [whole, setWhole] = useState(false)
  /* Off until asked for, or until nothing matches as typed: then the near spellings are tried. */
  const [fuzzy, setFuzzy] = useState(false)
  const [both, setBoth] = useState(false)
  const [scope, setScope] = useState<Scope>({ kind: 'all' })
  const [sheet, setSheet] = useState<'scope' | 'mode' | null>(null)
  const [failed, setFailed] = useState(false)
  const [found, setFound] = useState<Found | null>(null)
  const [searching, setSearching] = useState(false)
  const [loadingMore, setLoadingMore] = useState(false)
  /** What the shown results were actually searched with (the near spellings, when it came to that). */
  const [requestUsed, setRequestUsed] = useState<FindRequest | null>(null)
  const [recent, setRecent] = useState<string[]>([])
  /** Which search an answer belongs to: an answer to an earlier one is dropped, not shown. */
  const current = useRef(0)

  useEffect(() => {
    void listTranslations().then(setTranslations)
    void getMeta(RECENT_KEY).then((raw) => setRecent(parseRecent(raw)))
  }, [])

  const own = translations.find((x) => x.language === readerLanguage) ?? translations[0] ?? null
  const request: FindRequest | null = useMemo(() => {
    if (!own) return null
    const spec: SearchSpec = { query, mode, whole, fuzzy }
    /* A word in Ethiopic script can only be in the Amharic Bible, and one in Latin letters in the English. */
    const ethiopic = /[ሀ-፿]/.test(query)
    const latin = /[A-Za-z]/.test(query)
    const wanted = ethiopic && !latin
      ? translations.find((x) => x.language === 'am')
      : latin && !ethiopic
        ? translations.find((x) => x.language === 'en')
        : undefined
    const codes = both ? translations.map((x) => x.code) : [(wanted ?? own).code]
    // Both: the reader's own language first.
    codes.sort((a, b) => (a === own.code ? -1 : b === own.code ? 1 : 0))
    return { spec, scope, codes }
  }, [own, translations, query, mode, whole, fuzzy, both, scope])

  /* As you type, a moment after you stop. */
  useEffect(() => {
    if (!request || !planSearch(request.spec)) {
      current.current += 1
      setFound(null)
      setSearching(false)
      return
    }
    const id = ++current.current
    setSearching(true)
    setFailed(false)
    const timer = setTimeout(() => {
      void (async () => {
        try {
        let used = request
        let [page, counts] = await Promise.all([findVerses(used, null, PAGE), countVerses(used)])
        let similar = false
        if (page.hits.length === 0 && !used.spec.fuzzy && used.spec.mode !== 'phrase') {
          // Nothing as typed: it may be a misspelling, so try the words it is probably meant to be.
          used = { ...used, spec: { ...used.spec, fuzzy: true } }
          ;[page, counts] = await Promise.all([findVerses(used, null, PAGE), countVerses(used)])
          similar = page.hits.length > 0
        }
        if (id !== current.current) return
        setFound({ hits: page.hits, plans: page.plans, hasMore: page.hasMore, counts, similar })
        setRequestUsed(used)
        setSearching(false)
        } catch (error) {
          // A search that cannot be answered says so, rather than waiting for ever.
          log.error('search', 'search failed', error)
          if (id !== current.current) return
          setFailed(true)
          setSearching(false)
        }
      })()
    }, 250)
    return () => clearTimeout(timer)
  }, [request])

  const loadMore = useCallback(async () => {
    if (!request || !found || !found.hasMore || loadingMore) return
    const id = current.current
    setLoadingMore(true)
    const page = await findVerses(requestUsed ?? request, found.hits.at(-1)?.id ?? null, PAGE)
    if (id !== current.current) return
    setFound((prev) =>
      prev ? { ...prev, hits: [...prev.hits, ...page.hits], plans: { ...prev.plans, ...page.plans }, hasMore: page.hasMore } : prev,
    )
    setLoadingMore(false)
  }, [request, requestUsed, found, loadingMore])

  const remember = (text: string) => {
    const next = [text, ...recent.filter((r) => r !== text)].slice(0, RECENT_MAX)
    setRecent(next)
    void setMeta(RECENT_KEY, JSON.stringify(next))
  }

  const open = (hit: BibleHit) => {
    remember(query.trim())
    router.navigate({
      pathname: '/(tabs)/bible',
      params: { book: String(hit.book), chapter: String(hit.chapter), verse: String(hit.verse) },
    })
  }

  const languageOf = (code: string): 'en' | 'am' =>
    translations.find((x) => x.code === code)?.language === 'am' ? 'am' : translations.find((x) => x.code === code) ? 'en' : readerLanguage

  /* -------------------------------------------------------------- the choices */
  const t2 = (key: StringKey, vars?: Record<string, string | number>) => t(key, vars)
  const scopeLabel =
    scope.kind === 'old' ? t('sScopeOld')
      : scope.kind === 'new' ? t('sScopeNew')
        : scope.kind === 'book' ? bookName(scope.book, readerLanguage)
          : t('sScopeAll')
  const modeLabel = mode === 'any' ? t('sModeAny') : mode === 'phrase' ? t('sModePhrase') : t('sModeAll')

  const modeOptions: SheetOption[] = (['all', 'any', 'phrase'] as const).map((m) => ({
    key: m,
    label: t(m === 'all' ? 'sModeAll' : m === 'any' ? 'sModeAny' : 'sModePhrase'),
    selected: mode === m,
  }))
  const total = found?.counts.total ?? 0
  const ready = found !== null && planSearch(request?.spec ?? { query: '', mode, whole, fuzzy })

  return (
    <View style={styles.screen}>
      <PaperBackdrop />

      <View style={[styles.top, { paddingTop: insets.top + 6 }]}>
        <View style={styles.searchRow}>
          <BackButton onPress={() => router.back()} label={t('back')} />
          <View style={styles.field}>
            <Icon name="search" size={16} colour={theme.color.inkFaint} />
            <TextInput
              style={[styles.input, { fontFamily: f.body }]}
              value={query}
              onChangeText={setQuery}
              autoFocus
              autoCorrect={false}
              autoCapitalize="none"
              returnKeyType="search"
              placeholder={t('readerSearch')}
              placeholderTextColor={theme.color.inkMuted}
            />
            {query.length > 0 && (
              <Pressable accessibilityRole="button" accessibilityLabel={t('sClear')} hitSlop={8} onPress={() => setQuery('')}>
                <Text style={styles.clear}>×</Text>
              </Pressable>
            )}
          </View>
        </View>

        <ChipRow>
          <Chip label={`${scopeLabel} ▾`} on={scope.kind !== 'all'} language={language} onPress={() => setSheet('scope')} />
          <Chip label={`${modeLabel} ▾`} on={mode !== 'all'} language={language} onPress={() => setSheet('mode')} />
          <Chip label={t('sWhole')} on={whole} language={language} onPress={() => setWhole((v) => !v)} />
          {mode !== 'phrase' && <Chip label={t('sFuzzy')} on={fuzzy} language={language} onPress={() => setFuzzy((v) => !v)} />}
          {translations.length > 1 && <Chip label={t('sBoth')} on={both} language={language} onPress={() => setBoth((v) => !v)} />}
        </ChipRow>

        {ready && (
          <Text style={[styles.count, { fontFamily: f.label }]}>
            {found?.similar ? `${t('sSimilar')} ` : ''}
            {total === 1 ? t('sCountOne') : t('sCount', { count: total.toLocaleString() })}
          </Text>
        )}
      </View>

      {failed ? (
        <Text style={[styles.empty, { fontFamily: f.body }]}>{t('sFailed')}</Text>
      ) : searching && !found ? (
        <ActivityIndicator style={styles.spinner} color={theme.color.accent} />
      ) : found ? (
        <FlatList
          data={found.hits}
          keyExtractor={(h) => String(h.id)}
          contentContainerStyle={[styles.list, { paddingBottom: insets.bottom + 40 }]}
          keyboardShouldPersistTaps="handled"
          onEndReachedThreshold={0.6}
          onEndReached={() => void loadMore()}
          ListEmptyComponent={
            <Text style={[styles.empty, { fontFamily: f.body }]}>{t('readerNoResults')}</Text>
          }
          ListFooterComponent={
            found.hasMore ? <Text style={[styles.more, { fontFamily: f.label }]}>{t('sMore')}</Text> : null
          }
          renderItem={({ item }) => {
            const lang = languageOf(item.code)
            const plan = found.plans[item.code]
            const parts = plan ? highlight(item.text, plan) : [{ text: item.text, hit: false }]
            return (
              <Pressable accessibilityRole="button" style={styles.hit} onPress={() => open(item)}>
                <View style={styles.hitHead}>
                  <Text style={[styles.ref, { fontFamily: f.label }]}>
                    {bookName(item.book, lang)} {item.chapter}:{item.verse}
                  </Text>
                  {both && (
                    <Text style={[styles.tag, { fontFamily: f.label }]}>{lang === 'am' ? 'አማ' : 'EN'}</Text>
                  )}
                </View>
                <Text style={[styles.hitText, { fontFamily: fonts(lang).body, lineHeight: lineHeightFor(lang, 15.5) }]}>
                  {parts.map((p, i) => (
                    <Text key={i} style={p.hit ? styles.mark : undefined}>
                      {p.text}
                    </Text>
                  ))}
                </Text>
              </Pressable>
            )
          }}
        />
      ) : (
        <View style={styles.idle}>
          {recent.length > 0 ? (
            <>
              <View style={styles.recentHead}>
                <Text style={[styles.recentTitle, { fontFamily: f.labelStrong }]}>{t('sRecent')}</Text>
                <Pressable
                  accessibilityRole="button"
                  hitSlop={8}
                  onPress={() => {
                    setRecent([])
                    void setMeta(RECENT_KEY, '[]')
                  }}
                >
                  <Text style={[styles.clearAll, { fontFamily: f.label }]}>{t('sClear')}</Text>
                </Pressable>
              </View>
              {recent.map((r) => (
                <Pressable key={r} accessibilityRole="button" style={styles.recent} onPress={() => setQuery(r)}>
                  <Icon name="search" size={14} colour={theme.color.inkFaint} />
                  <Text style={[styles.recentText, { fontFamily: f.body }]}>{r}</Text>
                </Pressable>
              ))}
            </>
          ) : (
            <Text style={[styles.tip, { fontFamily: f.body }]}>{t('sTip')}</Text>
          )}
        </View>
      )}

      <ScopeSheet
        visible={sheet === 'scope'}
        language={language}
        readerLanguage={readerLanguage}
        scope={scope}
        currentBook={currentBook !== null && currentBook >= 1 && currentBook <= 66 ? currentBook : null}
        counts={found ? found.counts.byBook : null}
        onClose={() => setSheet(null)}
        onSelect={(next) => {
          setScope(next)
          setSheet(null)
        }}
      />
      <OptionSheet
        visible={sheet === 'mode'}
        title={t2('sModeTitle')}
        language={language}
        options={modeOptions}
        onClose={() => setSheet(null)}
        onSelect={(key) => {
          setMode(key as SearchMode)
          setSheet(null)
        }}
      />
    </View>
  )
}

const styles = themedStyles(() => StyleSheet.create({
  screen: { flex: 1, backgroundColor: theme.color.bg },
  top: { paddingHorizontal: theme.layout.screenPadding, gap: theme.space(1.25), paddingBottom: theme.space(1) },
  searchRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  field: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: theme.color.surface,
    borderRadius: theme.radius.md,
    borderWidth: 1,
    borderColor: theme.color.line,
    paddingHorizontal: theme.space(1.75),
  },
  input: { flex: 1, paddingVertical: theme.space(1.5), fontSize: 16, color: theme.color.ink },
  clear: { fontSize: 22, color: theme.color.inkMuted, paddingHorizontal: 4 },
  count: { fontSize: 12.5, color: theme.color.inkMuted },
  spinner: { marginTop: 40 },
  list: { paddingHorizontal: theme.layout.screenPadding, gap: 10, paddingTop: 4 },
  empty: { textAlign: 'center', color: theme.color.inkMuted, marginTop: theme.space(5) },
  more: { textAlign: 'center', color: theme.color.inkMuted, fontSize: 12, paddingVertical: 14 },
  hit: {
    backgroundColor: theme.color.surface,
    borderRadius: theme.radius.xl,
    borderWidth: 1,
    borderColor: theme.color.line,
    paddingVertical: 12,
    paddingHorizontal: 16,
    gap: 5,
  },
  hitHead: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  ref: { fontSize: 12, color: theme.color.accent },
  tag: {
    fontSize: 10,
    color: theme.color.tagInk,
    backgroundColor: theme.color.tagBg,
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: 8,
    overflow: 'hidden',
  },
  hitText: { fontSize: 15.5, color: theme.color.inkBodySoft },
  mark: { backgroundColor: 'rgba(246,188,69,.38)', color: theme.color.ink, fontWeight: '700' },
  idle: { paddingHorizontal: theme.layout.screenPadding, paddingTop: theme.space(2), gap: 4 },
  recentHead: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 },
  recentTitle: { fontSize: 12, letterSpacing: 1, color: theme.color.inkMuted, textTransform: 'uppercase' },
  clearAll: { fontSize: 12.5, color: theme.color.accent },
  recent: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 11 },
  recentText: { fontSize: 15.5, color: theme.color.ink },
  tip: { color: theme.color.inkMuted, fontSize: 14, lineHeight: 21, textAlign: 'center', marginTop: theme.space(4) },
}))
