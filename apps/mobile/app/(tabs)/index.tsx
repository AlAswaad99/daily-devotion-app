import { formatRef } from '@abide/content'
import { fromSqlTime, monthName, toEthiopic } from '@abide/domain'
import { BlurView } from 'expo-blur'
import { LinearGradient } from 'expo-linear-gradient'
import { Redirect, useFocusEffect, useRouter } from 'expo-router'
import { useCallback, useEffect, useRef, useState } from 'react'
import {
  ActivityIndicator,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { DayScene } from '../../src/components/DayScene'
import { FlameButton } from '../../src/components/Flame'
import { Icon } from '../../src/components/Icon'
import { useRestoreFlow } from '../../src/components/RestoreFlow'
import { ShieldIcon } from '../../src/components/ShieldIcon'
import { Mascot } from '../../src/components/Mascot'
import { accessoryForPart } from '../../src/lib/mascot-accessory'
import { InkCard, Kicker, RiseFade, Subtitle, UiText } from '../../src/components/ui'
import {
  contentCounts,
  getCompletion,
  getDayForDate,
  type LocalDay,
} from '../../src/data/repository'
import { useAudit } from '../../src/lib/audit'
import { WEEKDAYS, lineHeightFor, translate } from '../../src/lib/i18n'
import { log } from '../../src/lib/log'
import AsyncStorage from '@react-native-async-storage/async-storage'
import { StartDisclaimer } from '../../src/components/StartDisclaimer'
import { SyncNotice } from '../../src/components/SyncNotice'
import { isSyncOverdue } from '../../src/lib/sync-overdue'
import { ReminderAccessNotice } from '../../src/components/ReminderAccessNotice'
import { getPreferences } from '../../src/lib/notifications'
import { useProfile } from '../../src/lib/profile'
import { useSession } from '../../src/lib/session'
import { fonts, theme, themedStyles, tint } from '../../src/lib/theme'
import { todayLayout, useMetrics } from '../../src/lib/responsive'
import {
  hasBegunToday,
  heroPartOfDay,
  heroTextIsDark,
  markBegunToday,
  motivationFor,
  reminderArrived,
  streakState,
} from '../../src/lib/v3-logic'
import { useScheme } from '../../src/lib/theme-provider'
import { pushWidget, syncAlarm, syncAppIcon } from '../../src/lib/device-sync'
import { cachedGreetings, refreshGreetings } from '../../src/data/greetings'
import { resolveGreeting, type CustomGreeting } from '../../src/lib/greetings'

/**
 * Today: a sky, a character, and one thing to read.
 *
 * Everything here is absolutely positioned against the design's own frame rather than
 * stacked in a column, because that is how the design is built and because the three
 * anchors it uses — the top chrome, the mascot's zone, the card above the nav — each
 * belong to a different edge. A column would have to guess at the gaps between them.
 *
 * The screen is a `View` with a small scroll layer for the states that carry a message
 * (nothing synced, no content, round finished). Those are rare and none of them coexist
 * with the devotion card, so nothing overlaps.
 */
/** Set once someone ticks "don't remind me again" on the start sheet. */
const DISCLAIMER_OFF_KEY = 'abide.startDisclaimerOff'

export default function Today() {
  /* Re-render when the colour theme or scheme changes. */
  useScheme()
  const { session, loading: sessionLoading } = useSession()
  const {
    profile,
    streak,
    today,
    todayStale,
    loading: profileLoading,
    language,
    sync,
    unsyncedDays,
    contentVersion,
  } = useProfile()
  const router = useRouter()
  const insets = useSafeAreaInsets()
  const audit = useAudit()

  const [day, setDay] = useState<LocalDay | null>(null)
  const [cached, setCached] = useState<{ days: number; books: number; rounds: number } | null>(
    null,
  )
  const [complete, setComplete] = useState(false)
  const [begun, setBegun] = useState(false)
  const [disclaimerOpen, setDisclaimerOpen] = useState(false)
  const metrics = useMetrics()
  /* Measured, not assumed: how tall the greeting and the card stack really are decides how much room the mascot has. */
  const [greetingHeight, setGreetingHeight] = useState(84)
  const [cardStackHeight, setCardStackHeight] = useState(165)
  const [remindersOn, setRemindersOn] = useState(true)
  const [loading, setLoading] = useState(true)
  /** The local database could not be read: say so, rather than spinning for ever. */
  const [loadFailed, setLoadFailed] = useState(false)
  /* The greetings the ministry added: the cached ones at once, refreshed in the background. */
  const [customGreetings, setCustomGreetings] = useState<CustomGreeting[]>([])

  const load = useCallback(async () => {
    try {
      const counts = await contentCounts()
      setCached(counts)

      if (!today) {
        log.info('today', 'no ministry date cached yet; waiting for a sync', counts)
        return
      }

      // Local only. There is no spinner waiting on a network here, by design.
      const row = await getDayForDate(today)
      log.info('today', 'local lookup', { today, found: Boolean(row), ...counts })
      setDay(row)
      setComplete(row ? (await getCompletion(row.id)) !== null : false)
      setBegun(await hasBegunToday(today))
      setLoadFailed(false)
    } catch (error) {
      // A full or damaged local database: the screen says so and offers to try again.
      log.error('today', 'could not read the local database', error)
      setLoadFailed(true)
    } finally {
      setLoading(false)
    }
  }, [today])

  /* A streak on hold can be saved from here, without going to look for how. */
  const rescue = useRestoreFlow({ summary: streak, after: load })

  /*
   * Also when a sync has refreshed the local data. The date alone is not enough: a phone that
   * already knew today's date but had no content read nothing at first, and stayed on "nothing
   * downloaded" after the sync that fixed it until someone pulled to refresh.
   */
  useEffect(() => {
    void load()
  }, [load, contentVersion])

  useEffect(() => {
    let cancelled = false
    void cachedGreetings().then((rows) => {
      if (!cancelled) setCustomGreetings(rows)
    })
    if (today) {
      void refreshGreetings(today).then((rows) => {
        if (!cancelled) setCustomGreetings(rows)
      })
    }
    return () => {
      cancelled = true
    }
  }, [today])

  /* The phone beyond the app: the widget shows this, the alarm rings at the window's start, and the
     icon follows the holiday. Each is a no-op without the native side. */
  useEffect(() => {
    // A day still locked has no content to show; the widget then says to open the app.
    pushWidget({ language, streak, today, day: day?.locked ? null : day, done: complete })
  }, [language, streak, today, day, complete])

  useEffect(() => {
    if (!profile) return
    void syncAlarm({
      language,
      name: profile.display_name,
      startMinute: profile.reminder_at ? fromSqlTime(profile.reminder_at) : 6 * 60,
    })
  }, [language, profile])

  useEffect(() => {
    syncAppIcon(today)
  }, [today])

  // The arrival signal is only honest if reminders are actually on.
  useEffect(() => {
    void getPreferences().then((prefs) => {
      const values = Object.values(prefs)
      setRemindersOn(values.length === 0 || values.some(Boolean))
    })
  }, [])

  // Coming back from the reader must refresh the card, the flame and `begunToday`.
  useFocusEffect(
    useCallback(() => {
      void load()
    }, [load]),
  )

  /*
   * "Coming soon" ordinarily means the round really has ended — but it is exactly
   * the state a delta sync's cursor cannot tell apart from "something changed that
   * this device's cursor missed" (a book/round re-published after already being
   * live, for instance). A device already holding content only ever delta-syncs
   * from here on, so without this it can stay stuck on a stale "ended" reading
   * forever, no matter how many times someone pulls to refresh — indistinguishable,
   * from the outside, from the app being broken. One unconditional full pull, tried
   * once per app session, tells the two apart the same way a fresh install would.
   */
  const comingSoon = !loading && !day && (cached?.days ?? 0) > 0
  /*
   * The same staleness, one layer down: today's own row is present locally but
   * still carries the "scheduled after today" shape (empty purpose/prayer/passage)
   * from when it last synced, before its date arrived — a plain delta sync never
   * revisits a row whose `updated_at` has not changed, and nothing about crossing
   * into today touches that column. Same fix, same one-per-session full pull.
   */
  const staleLocked = !loading && day !== null && day.locked
  const needsHeal = comingSoon || staleLocked
  const healedOnce = useRef(false)
  useEffect(() => {
    if (!needsHeal || healedOnce.current) return
    healedOnce.current = true
    log.info('today', 'stuck on stale content; forcing one full resync', { comingSoon, staleLocked })
    void sync({ force: true, full: true }).then(load)
  }, [needsHeal, comingSoon, staleLocked, sync, load])

  if (sessionLoading || profileLoading) {
    return (
      <View style={styles.centered}>
        <ActivityIndicator />
      </View>
    )
  }
  if (!session) return <Redirect href="/welcome" />
  if (!profile) return <Redirect href="/onboarding" />

  const t = (key: Parameters<typeof translate>[0], vars?: Record<string, string | number>) =>
    translate(key, language, vars)
  const f = fonts(language)

  const part = audit.sky ?? heroPartOfDay()
  const dark = heroTextIsDark(part)
  const hero = dark ? '#f4f2e2' : '#3a230d'
  const state = streakState(streak)
  const name = profile.display_name.trim()
  /* Stable for the day: the greeting must not change while the screen is open. */
  const seed = today ?? 'no-date'

  const start = profile.reminder_at ? fromSqlTime(profile.reminder_at) : 6 * 60
  const duration = profile.reminder_duration_min || 30
  const arrived = reminderArrived({
    remindersOn,
    start,
    duration,
    begunToday: begun || complete,
    streak: state,
  })

  const title = language === 'am' ? day?.topic_am : day?.topic_en
  const bookTitle = language === 'am' ? day?.book_title_am : day?.book_title_en

  const go = () => {
    if (!day) return
    void markBegunToday(today)
    setBegun(true)
    router.push(`/day/${day.id}`)
  }

  /*
   * A devotion already read is just reopened. For one still to read, the first stop is
   * a reminder to set the time apart — unless the member has asked not to see it again.
   */
  const open = () => {
    if (!day) return
    if (complete) return go()
    void AsyncStorage.getItem(DISCLAIMER_OFF_KEY)
      .then((off) => (off === '1' ? go() : setDisclaimerOpen(true)))
      .catch(go)
  }

  /* The states that replace the devotion card, each a message rather than a study. */
  const notice =
    !loading && loadFailed
      ? { kicker: t('loadFailedTitle'), body: t('loadFailedBody'), retry: true }
      : /* Past the last date the server reported, with nothing readable for today: say so, and that reading still counts. */
    !loading && todayStale && (!day || day.locked)
      ? { kicker: t('todayNotArrived'), body: t('todayNotArrivedBody'), retry: true }
      : !loading && (!today || staleLocked)
      ? { kicker: t('notSyncedYet'), body: t('notSyncedYetBody'), retry: true }
      : !loading && !day && cached?.days === 0
        ? { kicker: t('noContentYet'), body: t('noContentYetBody'), retry: true }
        : comingSoon
          ? { kicker: t('comingSoon'), body: t('comingSoonBody'), retry: true }
          : null

  const layout = todayLayout({
    height: metrics.height,
    insetTop: insets.top,
    insetBottom: insets.bottom,
    greetingHeight,
    cardStackHeight,
    compact: metrics.compact,
  })

  return (
    <View style={styles.screen}>
      <DayScene part={part} />
      {/* The wash that keeps the chrome legible at the top and the card at the bottom. */}
      <LinearGradient
        colors={['rgba(0,0,0,.14)', 'transparent', 'transparent', tint('rgba(6,10,0,.5)')]}
        locations={[0, 0.26, 0.5, 1]}
        style={StyleSheet.absoluteFill}
        pointerEvents="none"
      />

      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`${t('streakLabel')}: ${streak?.current ?? 0}`}
        style={[styles.flame, { top: insets.top + 0 }]}
        onPress={() => router.push('/streak')}
      >
        <FlameButton state={state} />
      </Pressable>

      <Pressable
        accessibilityRole="button"
        accessibilityLabel={t('settings')}
        style={[styles.gear, { top: insets.top + 10 }]}
        onPress={() => router.push('/settings')}
      >
        <BlurView intensity={18} tint="dark" style={StyleSheet.absoluteFill} />
        <View style={styles.gearFill} />
        <Icon name="gear" size={17} colour={tint('#dfe9c4')} />
        {/* Changes have waited days for a connection: Settings has the button that sends them. */}
        {isSyncOverdue(unsyncedDays) && <View style={styles.gearBadge} />}
      </Pressable>

      <View
        style={[styles.greeting, { top: layout.greetingTop }]}
        pointerEvents="none"
        onLayout={(e) => setGreetingHeight(e.nativeEvent.layout.height)}
      >
        <Kicker
          language={language}
          size={13}
          tracking={theme.tracking.kickerWide}
          colour={hero}
          style={styles.greetingKicker}
        >
          {resolveGreeting({ part, language, today: seed, name, custom: customGreetings })}
        </Kicker>
        {today !== null && (
          /*
           * Weekday and month, as the design draws it — but on the Ethiopian calendar,
           * which is the one this app displays everywhere else. The design's own line
           * reads "FRIDAY · SEP 2026"; ours reads "FRIDAY · NEHASE 2018", which is the
           * same sentence in the calendar the member keeps.
           */
          <Text style={[styles.date, { fontFamily: f.uiMedium, color: hero }]}>
            {WEEKDAYS[language][new Date(`${today}T00:00:00`).getDay()]} ·{' '}
            {monthName(toEthiopic(today).month, language).toUpperCase()} {toEthiopic(today).day}{' '}
            {toEthiopic(today).year}
          </Text>
        )}
        {/* A short phone has no room for the second line of greeting; the card matters more. */}
        {!metrics.compact && (
          <Text
            style={[
              styles.motivation,
              { fontFamily: f.italic, color: hero, lineHeight: lineHeightFor(language, 14.5) },
            ]}
          >
            {motivationFor(language, seed)}
          </Text>
        )}
      </View>

      <View
        style={[styles.mascotZone, { top: layout.zoneTop, bottom: layout.zoneBottom }]}
        pointerEvents="box-none"
      >
        <Mascot
          size={layout.mascotSize}
          playful
          lantern={arrived}
          accessory={accessoryForPart(part)}
          mood={
            /* Never sad here: a lost streak is met with a patient Elfie, and the words say what to do. */
            state === 'out'
              ? 'waiting'
              : complete
                ? 'pleased'
                : state === 'low'
                  ? 'waiting'
                  : 'idle'
          }
        />
      </View>

      <View
        style={[styles.cardSlot, { bottom: layout.cardBottom }]}
        onLayout={(e) => setCardStackHeight(e.nativeEvent.layout.height)}
      >
        {streak?.held && (
          <RiseFade duration={500}>
            <InkCard style={styles.holdBanner}>
              <ShieldIcon size={26} />
              <Text style={[styles.holdBannerText, { fontFamily: f.uiMedium }]} numberOfLines={2}>
                {t('holdBanner', { number: streak.held.number })}
              </Text>
              <Pressable
                accessibilityRole="button"
                style={styles.holdBannerAction}
                disabled={rescue.busy}
                onPress={rescue.start}
              >
                <Text style={[styles.holdBannerActionText, { fontFamily: f.labelStrong }]}>
                  {t('holdBannerAction')}
                </Text>
              </Pressable>
            </InkCard>
          </RiseFade>
        )}

        {day && !notice && (
          <RiseFade duration={500}>
            <Pressable accessibilityRole="button" onPress={open}>
              <InkCard style={[styles.card, metrics.compact && styles.cardCompact]}>
                <View style={styles.cardHead}>
                  <View style={[styles.cardIcon, metrics.compact && styles.cardIconCompact]}>
                    <Icon name="devotionLeaf" size={metrics.compact ? 20 : 24} colour={theme.color.accentBright} />
                  </View>
                  <View style={styles.cardText}>
                    <Kicker language={language} size={9} colour={theme.color.onInkDim}>
                      {complete ? t('alreadyDone') : t('todaysDevotion')}
                    </Kicker>
                    <Subtitle
                      language={language}
                      size={metrics.compact ? 18 : 22}
                      colour={theme.color.onInkBright}
                      numberOfLines={2}
                      style={styles.cardTitle}
                    >
                      {title}
                    </Subtitle>
                    {/* The passage and how long it takes — what the design puts here. */}
                    <View style={styles.cardMeta}>
                      <UiText
                        language={language}
                        size={11.5}
                        colour={theme.color.onInkSecondary}
                        numberOfLines={1}
                        style={styles.cardRef}
                      >
                        {day.passage ? formatRef(day.passage, language) : bookTitle}
                      </UiText>
                      <View style={styles.dot} />
                      <UiText
                        language={language}
                        size={11.5}
                        colour={theme.color.onInkSecondary}
                      >
                        {t('minutesRead', {
                          n: Math.max(1, Math.round(day.expected_seconds / 60)),
                        })}
                      </UiText>
                    </View>
                  </View>
                </View>

                <View style={[styles.cardCta, metrics.compact && styles.cardCtaCompact]}>
                  <LinearGradient
                    colors={theme.gradient.cta as unknown as [string, string, string]}
                    locations={theme.gradient.ctaStops as unknown as [number, number, number]}
                    start={{ x: 0.5, y: 0 }}
                    end={{ x: 0.5, y: 1 }}
                    style={StyleSheet.absoluteFill}
                  />
                  <Text style={[styles.cardCtaText, { fontFamily: f.labelStrong }]}>
                    {complete ? t('completed') : t('beginStudy')}
                  </Text>
                  <Text style={[styles.cardCtaArrow, { fontFamily: f.labelStrong }]}>→</Text>
                </View>
              </InkCard>
            </Pressable>
          </RiseFade>
        )}

        {notice && (
          <RiseFade duration={500}>
            <InkCard style={styles.notice}>
              <Kicker language={language} size={9} colour={theme.color.onInkDim}>
                {notice.kicker}
              </Kicker>
              <Text
                style={[
                  styles.noticeBody,
                  { fontFamily: f.body, lineHeight: lineHeightFor(language, 15) },
                ]}
              >
                {notice.body}
              </Text>
              {notice.retry && (
                <Pressable
                  accessibilityRole="button"
                  style={styles.retry}
                  onPress={() => void sync({ force: true }).then(load)}
                >
                  <Text style={[styles.retryText, { fontFamily: f.label }]}>{t('retry')}</Text>
                </Pressable>
              )}
            </InkCard>
          </RiseFade>
        )}

        <SyncNotice tone="ink" />
        <ReminderAccessNotice enabled={remindersOn} variant="line" />
      </View>

      {/*
       * Pull-to-refresh, without a scrolling layout.
       *
       * Everything above is absolutely positioned, so there is nothing to scroll — but
       * the gesture is the one manual way to ask for a sync, and members use it. This
       * is an empty full-screen scroll view behind the content, which is why it does
       * not capture taps on anything above it.
       */}
      <ScrollView
        style={StyleSheet.absoluteFill}
        contentContainerStyle={styles.refreshLayer}
        pointerEvents="box-none"
        refreshControl={
          <RefreshControl
            refreshing={loading}
            tintColor={hero}
            onRefresh={async () => {
              await sync({ force: true })
              await load()
            }}
          />
        }
      />

      {rescue.ui}

      <StartDisclaimer
        visible={disclaimerOpen}
        language={language}
        onCancel={() => setDisclaimerOpen(false)}
        onContinue={(dontShowAgain) => {
          setDisclaimerOpen(false)
          if (dontShowAgain) void AsyncStorage.setItem(DISCLAIMER_OFF_KEY, '1').catch(() => {})
          go()
        }}
      />
    </View>
  )
}

const styles = themedStyles(() => StyleSheet.create({
  screen: { flex: 1, backgroundColor: theme.color.inkDeeper },
  centered: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  refreshLayer: { flex: 1 },

  flame: {
    position: 'absolute',
    left: 18,
    width: 56,
    height: 60,
    alignItems: 'center',
    justifyContent: 'flex-end',
    paddingBottom: 6,
    zIndex: 8,
  },
  gear: {
    position: 'absolute',
    right: 18,
    width: 36,
    height: 36,
    borderRadius: 18,
    overflow: 'hidden',
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,.18)',
    zIndex: 8,
  },
  gearBadge: {
    position: 'absolute',
    top: 6,
    right: 6,
    width: 9,
    height: 9,
    borderRadius: 5,
    backgroundColor: '#F0A04B',
    borderWidth: 1.5,
    borderColor: tint('rgba(12,16,5,.9)'),
  },
  gearFill: { ...StyleSheet.absoluteFillObject, backgroundColor: tint('rgba(12,16,5,.42)') },

  greeting: { position: 'absolute', left: 0, right: 0, alignItems: 'center', zIndex: 2 },
  greetingKicker: { textAlign: 'center', opacity: 0.9 },
  date: { marginTop: 3, fontSize: 12, letterSpacing: 2, opacity: 0.65 },
  motivation: {
    marginTop: 11,
    fontSize: 14.5,
    opacity: 0.82,
    textAlign: 'center',
    paddingHorizontal: 48,
  },

  mascotZone: {
    position: 'absolute',
    left: 0,
    right: 0,
    alignItems: 'center',
    justifyContent: 'center',
    zIndex: 3,
  },

  cardSlot: { position: 'absolute', left: 18, right: 18, gap: 9, zIndex: 4 },
  holdBanner: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 11, paddingHorizontal: 14 },
  holdBannerText: { flex: 1, fontSize: 13.5, color: theme.color.onInkBright },
  holdBannerAction: { backgroundColor: theme.color.flame, borderRadius: theme.radius.pill, paddingVertical: 8, paddingHorizontal: 14 },
  holdBannerActionText: { fontSize: 12.5, color: theme.color.inkDeep },
  card: { padding: 15, paddingLeft: 17, gap: 11 },
  cardCompact: { padding: 12, paddingLeft: 14, gap: 9 },
  cardHead: { flexDirection: 'row', alignItems: 'center', gap: 14 },
  cardIcon: {
    width: 46,
    height: 46,
    borderRadius: theme.radius.tile,
    backgroundColor: tint('rgba(169,200,106,.16)'),
    alignItems: 'center',
    justifyContent: 'center',
  },
  cardIconCompact: { width: 38, height: 38 },
  cardText: { flex: 1, minWidth: 0 },
  cardTitle: { marginTop: 3 },
  cardMeta: { flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 5 },
  cardRef: { flexShrink: 1 },
  dot: { width: 3, height: 3, borderRadius: 1.5, backgroundColor: theme.color.onInkDim },
  cardCta: {
    height: 46,
    borderRadius: 16,
    overflow: 'hidden',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 9,
  },
  cardCtaCompact: { height: 40 },
  cardCtaText: { fontSize: 14.5, letterSpacing: 0.4, color: theme.color.inkDeep },
  cardCtaArrow: { fontSize: 16, color: theme.color.inkDeep },

  notice: { padding: 17, gap: 8 },
  noticeBody: { fontSize: 15, color: theme.color.onInkSecondary },
  retry: {
    alignSelf: 'flex-start',
    marginTop: 4,
    paddingVertical: 9,
    paddingHorizontal: 18,
    borderRadius: theme.radius.pill,
    backgroundColor: tint('rgba(169,200,106,.16)'),
  },
  retryText: { fontSize: 13, color: theme.color.accentBright },

}))
