import {
  createContext, useCallback, useContext, useEffect, useMemo, useRef, useState,
} from 'react'
import { AppState } from 'react-native'
import * as Network from 'expo-network'
import { fromSqlTime, partOfDayForMinute, type Language, type PartOfDay, type StreakSummary } from '@abide/domain'
import { supabase } from './supabase'
import { useSession } from './session'
import { translate, type StringKey } from './i18n'
import { log } from './log'
import { clearLocalData, getMeta, setMeta, META_TODAY } from '../db/database'
import { contentCounts, localStreak, ministryToday, todayIsStale, unlockDueDays } from '../data/repository'
import { oldestPendingAt, pendingCount, retryStuck, stuckCount } from '../sync/outbox'
import { unsyncedDays as daysWaiting } from './sync-overdue'
import { flushSoon, isOnline, syncNow, type SyncResult } from '../sync/sync'
import { sendingBlocked } from '../sync/send-gate'
import { isServerRefusal, REQUEST_TIMEOUT_MS, serial, settle, timeoutSignal, withPending } from './offline'
import { flushPreferences } from './notification-prefs'
import { queueExistingMarks } from '../data/reader'
import { registerForPushNotifications } from './notifications'
import { clearLocalLadder, onLadderRefreshRequested, rescheduleLocalLadder } from './local-notifications'
import { clearDeviceState } from './device-sync'
import { useAudit } from './audit'
import { useSimulated } from './simulated'

export interface ProfileRow {
  id: string
  display_name: string
  ui_language: Language
  reader_language: Language
  /** Start of the devotion window, as a SQL time on the 24-hour clock. */
  reminder_at: string
  reminder_duration_min: number
  part_of_day: PartOfDay
  joined_on: string
  role: 'user' | 'admin'
}

/** The fields a member edits. `part_of_day` is derived from the reminder time, here and on the server. */
export type ProfileEdit = Partial<
  Pick<ProfileRow, 'display_name' | 'ui_language' | 'reader_language' | 'reminder_at' | 'reminder_duration_min'>
>

interface ProfileValue {
  profile: ProfileRow | null
  /**
   * Changes a setting. It is applied to the screen and to the phone's copy at once and sent to the
   * server afterwards — offline, it waits and goes when there is a connection. Nothing here awaits
   * the network.
   */
  updateProfile: (values: ProfileEdit) => void
  /** Computed locally so it is correct with no network; the server's value wins on sync. */
  streak: StreakSummary | null
  loading: boolean
  /**
   * Today in ministry time: the date the server last reported, moved forward by the phone's clock
   * (in Addis Ababa time) once it has passed that date, so a night spent offline rolls over.
   */
  today: string | null
  /** The phone has passed the last date the server reported: today's devotion has not synced yet. */
  todayStale: boolean
  /** Queued writes not yet acknowledged, so the UI can say so honestly. */
  queued: number
  /** Queued writes that have used up their attempts: kept on the phone, no longer being sent. */
  stuck: number
  /** Whole days the oldest unsent change has been waiting; 0 when nothing is. */
  unsyncedDays: number
  /**
   * Goes up whenever the local data has been refreshed (a sync finished, a profile loaded). A screen
   * that read content earlier reads it again when this changes: the date alone does not say that a
   * sync has just filled an empty phone.
   */
  contentVersion: number
  /**
   * The first sync of this run of the app has finished, whether or not it got anywhere. What is
   * still wrong after it is what a connection has to fix, so it is the moment to look.
   */
  startupSynced: boolean
  /** Devotion days on the phone; null until it has been counted. Zero means nothing has downloaded yet. */
  contentDays: number | null
  /** Gives the stuck writes another go and syncs at once. */
  retryStuck: () => Promise<void>
  refresh: () => Promise<void>
  sync: (options?: { force?: boolean; full?: boolean }) => Promise<SyncResult>
  t: (key: StringKey, vars?: Record<string, string | number>) => string
  language: Language
}

const ProfileContext = createContext<ProfileValue | null>(null)

const PROFILE_CACHE = 'profile'
/** Edits made here that the server has not acknowledged yet, laid over whatever it says. */
const PROFILE_PENDING = 'profile.pending'

const PROFILE_COLUMNS =
  'id, display_name, ui_language, reader_language, part_of_day, reminder_at, reminder_duration_min, joined_on, role'

/** The part of the day a reminder time falls in, for the derived `part_of_day`. */
const partFor = (sqlTime: string): PartOfDay => partOfDayForMinute(fromSqlTime(sqlTime))

export function ProfileProvider({ children }: { children: React.ReactNode }) {
  const { session, loading: sessionLoading } = useSession()
  const [profile, setProfile] = useState<ProfileRow | null>(null)
  const [streak, setStreak] = useState<StreakSummary | null>(null)
  const [today, setToday] = useState<string | null>(null)
  const [todayStale, setTodayStale] = useState(false)
  const [queued, setQueued] = useState(0)
  const [stuck, setStuck] = useState(0)
  const [waitingDays, setWaitingDays] = useState(0)
  const [loading, setLoading] = useState(true)
  /** Whose profile has been looked for on the phone: until it is the signed-in member's, "no profile" is not yet an answer. */
  const [loadedFor, setLoadedFor] = useState<string | null>(null)
  const [startupSynced, setStartupSynced] = useState(false)
  const [contentDays, setContentDays] = useState<number | null>(null)
  /** Bumped whenever the ladder should be re-planned: after every refresh, and when a switch changes. */
  const [planVersion, setPlanVersion] = useState(0)
  const audit = useAudit()
  /** The developer tools can pretend changes have waited for days, or that the study never downloaded. */
  const simulated = useSimulated()
  const shownWaitingDays = simulated?.unsentDays ?? waitingDays
  const shownContentDays = simulated?.emptyStudy ? 0 : contentDays

  const profileRef = useRef<ProfileRow | null>(null)
  const applyProfile = useCallback((next: ProfileRow | null) => {
    profileRef.current = next
    setProfile(next)
  }, [])

  /* Storage of the cached profile and its pending patch, one write at a time and in order. */
  const storage = useRef<ReturnType<typeof serial> | null>(null)
  if (storage.current === null) storage.current = serial()
  const stored = storage.current

  const readPending = useCallback(async (): Promise<Record<string, unknown> | null> => {
    const raw = await getMeta(PROFILE_PENDING)
    return raw ? (JSON.parse(raw) as Record<string, unknown>) : null
  }, [])
  const writePending = useCallback(
    (patch: Record<string, unknown> | null) =>
      setMeta(PROFILE_PENDING, patch ? JSON.stringify(patch) : ''),
    [],
  )

  /**
   * Sends the pending edits, if any and if there is a connection. A refusal from the server drops
   * them (they would be refused again); anything else — no network, a timeout, a bad moment — keeps
   * them for the next try. The network call is outside the storage queue, so an edit made while it
   * is in flight is stored at once rather than waiting for the answer.
   */
  const pushing = useRef(false)
  const pushPending = useCallback(async (): Promise<void> => {
    if (pushing.current) return
    pushing.current = true
    try {
      for (;;) {
        const id = profileRef.current?.id
        const sent = await stored(readPending)
        if (!id || !sent) return
        if (sendingBlocked() || !(await isOnline())) return

        const timer = timeoutSignal(REQUEST_TIMEOUT_MS)
        let failure: { message?: string; code?: string } | null = null
        try {
          const { error } = await supabase.from('profiles').update(sent).eq('id', id).abortSignal(timer.signal)
          failure = error
        } catch (cause) {
          failure = { message: cause instanceof Error ? cause.message : String(cause) }
        } finally {
          timer.clear()
        }

        if (failure && !isServerRefusal(failure)) {
          log.info('profile', 'edit kept for later', { message: failure.message })
          return
        }
        if (failure) log.info('profile', 'server refused an edit; dropping it', { message: failure.message })

        // Trim what was delivered (or refused); anything edited meanwhile stays, and goes next.
        const left = await stored(async () => {
          const now = await readPending()
          const remaining = now ? settle(now, sent) : null
          await writePending(remaining)
          return remaining
        })
        if (!left) return
      }
    } finally {
      pushing.current = false
    }
  }, [readPending, stored, writePending])

  const updateProfile = useCallback(
    (values: ProfileEdit) => {
      const current = profileRef.current
      if (!current) return
      const next: ProfileRow = {
        ...current,
        ...values,
        ...(values.reminder_at ? { part_of_day: partFor(values.reminder_at) } : {}),
      }
      // The screen and the phone's copy first; the server hears about it afterwards.
      applyProfile(next)
      void stored(async () => {
        await setMeta(PROFILE_CACHE, JSON.stringify(next))
        await writePending({ ...((await readPending()) ?? {}), ...values })
      }).then(() => pushPending())
      setPlanVersion((v) => v + 1)
    },
    [applyProfile, pushPending, readPending, stored, writePending],
  )

  /**
   * The server's version of the profile, merged under this phone's pending edits. It runs in the
   * background and at most every 20 seconds: the screen never waits for it, and a stale or slow
   * answer can neither delay a change nor undo one.
   */
  const lastReconcile = useRef(0)
  const reconciling = useRef(false)
  const reconcile = useCallback(
    async (userId: string, force = false) => {
      if (reconciling.current) return
      if (!force && Date.now() - lastReconcile.current < 20_000) return
      reconciling.current = true
      try {
        await pushPending()
        // Edits still owed *before* the read: if one is delivered while the read is in flight, the
        // answer may predate it, and it has to be laid over the answer all the same.
        const owedBefore = await stored(readPending)
        const timer = timeoutSignal(REQUEST_TIMEOUT_MS)
        let data: ProfileRow | null = null
        try {
          const result = await supabase
            .from('profiles')
            .select(PROFILE_COLUMNS)
            .eq('id', userId)
            .abortSignal(timer.signal)
            .maybeSingle()
          if (result.error) {
            log.info('profile', 'could not refresh profile; using cache', { message: result.error.message })
          } else {
            data = result.data as ProfileRow | null
          }
        } catch (cause) {
          log.info('profile', 'could not refresh profile; using cache', {
            message: cause instanceof Error ? cause.message : String(cause),
          })
        } finally {
          timer.clear()
        }
        if (!data) return
        lastReconcile.current = Date.now()
        const merged = await stored(async () => {
          const result = withPending(withPending(data as ProfileRow, owedBefore), await readPending())
          await setMeta(PROFILE_CACHE, JSON.stringify(result))
          return result
        })
        applyProfile(merged)
      } finally {
        reconciling.current = false
      }
    },
    [applyProfile, pushPending, readPending, stored],
  )

  /**
   * Recompute everything the UI shows from local rows only.
   *
   * It never waits for the network: the cached profile is on screen at once and the server's copy
   * is fetched afterwards (`reconcile`). The one exception is a fresh install with nothing cached,
   * which has nothing to show until the server answers, and so retries a few times first.
   */
  /*
   * Works out what today is, opens any day that has arrived by the calendar (the next three days' devotions
   * are on the phone early, locked), and only then publishes the date, so the screens that load
   * on a new date find the day already open.
   */
  const settleToday = useCallback(async () => {
    const date = await ministryToday()
    if (date) await unlockDueDays(date).catch(() => {})
    setToday(date)
    setTodayStale(await todayIsStale())
  }, [])

  const refreshNow = useCallback(async () => {
    if (!session) {
      applyProfile(null)
      setStreak(null)
      setLoading(false)
      return
    }

    const [cached, pending] = await Promise.all([getMeta(PROFILE_CACHE), stored(readPending)])
    let current: ProfileRow | null = cached
      ? withPending(JSON.parse(cached) as ProfileRow, pending)
      : null
    if (current) applyProfile(current)

    if (!current) {
      // A fresh install has no cache to fall back on, so a transient failure right here — a network
      // blip, or the auth context not being fully warm the instant after verifyOtp resolves — must
      // not be read as "this member has no profile" and sent to onboarding, which would try to
      // create a second one on top of the real one. An existing profile is never actually absent,
      // only temporarily unreachable, so this is retried a few times before giving up.
      for (const delayMs of [0, 400, 900, 1500]) {
        if (delayMs) await new Promise((resolve) => setTimeout(resolve, delayMs))
        const timer = timeoutSignal(REQUEST_TIMEOUT_MS)
        try {
          const { data, error } = await supabase
            .from('profiles')
            .select(PROFILE_COLUMNS)
            .eq('id', session.user.id)
            .abortSignal(timer.signal)
            .maybeSingle()
          if (!error) {
            if (data) {
              current = data as ProfileRow
              applyProfile(current)
              await setMeta(PROFILE_CACHE, JSON.stringify(current))
              lastReconcile.current = Date.now()
            }
            break
          }
          log.info('profile', 'profile fetch failed with nothing cached; retrying', {
            message: error.message,
          })
        } catch (cause) {
          log.info('profile', 'profile fetch threw with nothing cached; retrying', {
            message: cause instanceof Error ? cause.message : String(cause),
          })
        } finally {
          timer.clear()
        }
      }
    }

    await settleToday()

    if (current) setStreak(await localStreak(current.joined_on))
    const [owed, retired] = await Promise.all([pendingCount(), stuckCount()])
    setQueued(owed - retired)
    setStuck(retired)
    setWaitingDays(daysWaiting(await oldestPendingAt()))
    setContentDays((await contentCounts().catch(() => null))?.days ?? null)
    setLoading(false)
    setPlanVersion((v) => v + 1)

    if (current) void reconcile(session.user.id)
  }, [session, applyProfile, reconcile, readPending, stored, settleToday])

  /*
   * The same, and then says whose profile was looked for — even when it failed, so a screen waiting on
   * it is never left waiting for good.
   */
  const refresh = useCallback(async () => {
    try {
      await refreshNow()
    } finally {
      if (session) setLoadedFor(session.user.id)
    }
  }, [refreshNow, session])

  const sync = useCallback(async (options: { force?: boolean; full?: boolean } = {}) => {
    // What this phone owes the server goes first, so a pull cannot hand back an older answer.
    await Promise.all([pushPending(), flushPreferences()])
    const result = await syncNow(options)
    log.info('profile', 'sync finished', result)
    if (result.today) {
      await setMeta(META_TODAY, result.today)
      await settleToday()
    }
    await refresh()
    return result
  }, [refresh, pushPending])

  useEffect(() => {
    void (async () => {
      await refresh()
      if (session) {
        // Highlights and bookmarks made before they synced go up once, with the first sync.
        await queueExistingMarks().catch(() => {})
        await sync({ force: true })
        setStartupSynced(true)
      }
    })()
    // `sync` depends on `refresh`, which depends on the session; running on session
    // change is the intent.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [session])

  // Register for push once there is a profile to attach the device to. Failure is
  // not fatal: the app works perfectly well with notifications unavailable.
  useEffect(() => {
    if (!profile?.id) return
    void registerForPushNotifications({ ask: false })
    // Keyed on the id: `profile` is a fresh object on every sync, which had this
    // re-registering several times a minute.
  }, [profile?.id])

  /*
   * The notification ladder lives on the phone, and it is re-planned from scratch whenever
   * what it reads may have changed: after every refresh (opening the app, a sync, finishing
   * a devotion), when the reminder time or the language is edited, and when a switch is
   * flipped. That re-plan is what cancels tonight's nudge once today has been read — the
   * new plan simply no longer contains it. Debounced, because a refresh often arrives in a
   * burst, and serialised inside the scheduler.
   */
  useEffect(() => {
    if (!profile?.id || !today) return
    const timer = setTimeout(() => void rescheduleLocalLadder(profile), 700)
    return () => clearTimeout(timer)
    // `profile` is a fresh object on every sync; the fields that change the plan are listed.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [profile?.id, profile?.reminder_at, profile?.ui_language, profile?.joined_on, today, planVersion])

  useEffect(() => onLadderRefreshRequested(() => setPlanVersion((v) => v + 1)), [])

  // Content refreshes on foreground, which is also when a phone that has been in a
  // pocket all day rediscovers the network.
  useEffect(() => {
    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'active' && session) void sync()
    })
    return () => sub.remove()
  }, [session, sync])

  // When the connection comes back, whatever was made offline is sent without waiting for the
  // next foreground: pending settings, notification switches, and the queued reader marks.
  useEffect(() => {
    if (!session) return
    let subscription: { remove: () => void } | null = null
    try {
      subscription = Network.addNetworkStateListener((state) => {
        if (state.isConnected && state.isInternetReachable !== false) {
          void pushPending()
          void flushPreferences()
          flushSoon(1500)
        }
      })
    } catch {
      // No listener on this platform: the foreground sync still delivers.
    }
    return () => subscription?.remove()
  }, [session, pushPending])

  // Signing out must not leave one person's reading history for the next. This
  // watches for an actual *change* of user: on a cold start the session is null
  // until it has been restored, and clearing then would wipe the offline cache
  // on every launch — visible only when there is no network to refill it.
  const previousUser = useRef<string | null>(null)
  useEffect(() => {
    if (sessionLoading) return
    const current = session?.user.id ?? null
    if (previousUser.current !== null && previousUser.current !== current) {
      log.info('profile', 'user changed; clearing local data')
      void clearLocalData()
      void clearLocalLadder()
      clearDeviceState()
    }
    previousUser.current = current
  }, [session, sessionLoading])

  const language: Language = profile?.ui_language ?? 'am'

  /* Audit mode (dev only): a forced count, so the design's streak states can be captured. */
  const shownStreak =
    streak && audit.streak !== undefined
      ? { ...streak, current: audit.streak, best: Math.max(streak.best, audit.streak) }
      : streak

  const value = useMemo<ProfileValue>(
    () => ({
      profile,
      updateProfile,
      streak: shownStreak,
      /*
       * Not "loaded" while the session is still being restored, or while the signed-in member's profile
       * has not yet been read from the phone. Reporting it earlier let a screen see a signed-in member
       * with no profile for a few milliseconds and send them to onboarding, which asks Telegram to send
       * a join code the moment it opens.
       */
      loading: loading || sessionLoading || (session !== null && loadedFor !== session.user.id),
      today,
      todayStale,
      queued,
      stuck,
      unsyncedDays: shownWaitingDays,
      startupSynced,
      contentDays: shownContentDays,
      contentVersion: planVersion,
      retryStuck: async () => {
        await retryStuck()
        await sync({ force: true })
      },
      refresh,
      sync,
      language,
      t: (key, vars) => translate(key, language, vars),
    }),
    [profile, updateProfile, shownStreak, loading, sessionLoading, session, loadedFor, today, todayStale, queued, stuck, shownWaitingDays, startupSynced, shownContentDays, planVersion, refresh, sync, language],
  )

  return <ProfileContext.Provider value={value}>{children}</ProfileContext.Provider>
}

export function useProfile(): ProfileValue {
  const value = useContext(ProfileContext)
  if (!value) throw new Error('useProfile must be used inside ProfileProvider')
  return value
}
