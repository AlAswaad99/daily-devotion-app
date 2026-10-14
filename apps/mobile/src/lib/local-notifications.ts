import * as Notifications from 'expo-notifications'
import AsyncStorage from '@react-native-async-storage/async-storage'
import { Platform } from 'react-native'
import type { IsoDate } from '@abide/domain'
import { getAllCompletions, getLadderDays, serverStreak } from '../data/repository'
import type { ProfileRow } from './profile'
import { log } from './log'
import { DEFAULT_TEMPLATES, mergeTemplate } from './notification-copy'
import {
  LADDER_KINDS, minuteOf, planLadder,
  type LadderKind, type LadderTemplate,
} from './local-ladder'
import { supabase } from './supabase'
import { getPreferences } from './notification-prefs'
import { loadAlarmSettings } from './alarm-settings'
import { deviceFeatures } from '../../modules/temuagn-device'

/**
 * Schedules the ladder on the phone itself.
 *
 * `planLadder` decides *what* — this decides nothing, it only gathers what that needs,
 * hands the plan to the operating system, and removes whatever an earlier plan scheduled
 * that this one no longer contains. It is safe to call as often as anything changes, and it
 * does: it is serialised, so two calls never interleave their cancels and schedules.
 *
 * Everything it reads has an offline answer. The member's switches and the ministry's
 * wording come from the server when it can be reached and from the last copy otherwise,
 * and the wording falls back to the built-in defaults on a phone that has never been
 * online. A reminder must not depend on the thing it exists to survive losing.
 *
 * It never asks for permission — that is onboarding's job, with its own explanation. If
 * permission is not there, nothing is scheduled and anything left over is cleared.
 */

const CHANNEL = 'ladder'
const TEMPLATES_KEY = 'abide.ladder.templates'
/** Wording and switches are re-fetched at most this often; a plan does not need the network. */
const REFRESH_AFTER_MS = 60 * 60 * 1000

interface Cached<T> {
  at: number
  value: T
}

async function readCache<T>(key: string): Promise<Cached<T> | null> {
  try {
    const raw = await AsyncStorage.getItem(key)
    return raw ? (JSON.parse(raw) as Cached<T>) : null
  } catch {
    return null
  }
}

const writeCache = <T>(key: string, value: T) =>
  AsyncStorage.setItem(key, JSON.stringify({ at: Date.now(), value } satisfies Cached<T>)).catch(() => {})

/** The member's own switches, from the phone. Absent means on, as everywhere else. */
async function loadMemberSwitches(): Promise<Partial<Record<LadderKind, boolean>>> {
  const prefs = await getPreferences()
  const value: Partial<Record<LadderKind, boolean>> = {}
  for (const [kind, enabled] of Object.entries(prefs)) {
    if ((LADDER_KINDS as readonly string[]).includes(kind)) value[kind as LadderKind] = enabled
  }
  return value
}

/** The ministry's wording, over the defaults, so a rung with no edited row still speaks. */
async function loadTemplates(): Promise<Record<LadderKind, LadderTemplate>> {
  const cached = await readCache<Record<LadderKind, LadderTemplate>>(TEMPLATES_KEY)
  if (cached && Date.now() - cached.at < REFRESH_AFTER_MS) return cached.value

  const { data, error } = await supabase
    .from('notification_templates')
    .select('kind, enabled, title_en, title_am, body_en, body_am, variants')
  if (error || !data) return cached?.value ?? DEFAULT_TEMPLATES

  const value = { ...DEFAULT_TEMPLATES }
  for (const row of data as ({ kind: string } & Parameters<typeof mergeTemplate>[1])[]) {
    if ((LADDER_KINDS as readonly string[]).includes(row.kind)) {
      value[row.kind as LadderKind] = mergeTemplate(DEFAULT_TEMPLATES[row.kind as LadderKind], row)
    }
  }
  void writeCache(TEMPLATES_KEY, value)
  return value
}

/** Forget the cached switches and wording, so the next plan asks again. */
export async function invalidateLadderCache(): Promise<void> {
  await AsyncStorage.removeItem(TEMPLATES_KEY).catch(() => {})
}

let chain: Promise<void> = Promise.resolve()

/** Everything this module has scheduled, found by what it put in `data`. */
async function scheduledByLadder() {
  const all = await Notifications.getAllScheduledNotificationsAsync()
  return all.filter((n) => (n.content.data as { local?: boolean } | null)?.local === true)
}

async function run(profile: ProfileRow): Promise<void> {
  const permission = await Notifications.getPermissionsAsync()
  if (permission.status !== 'granted') {
    // No permission means no plan; clear anything an earlier granted session left behind.
    await Promise.all((await scheduledByLadder()).map((n) => Notifications.cancelScheduledNotificationAsync(n.identifier)))
    return
  }

  if (Platform.OS === 'android') {
    await Notifications.setNotificationChannelAsync(CHANNEL, {
      name: 'Reminders',
      importance: Notifications.AndroidImportance.DEFAULT,
    })
  }

  const [days, completions, streak, memberEnabled, templates] = await Promise.all([
    getLadderDays(),
    getAllCompletions(),
    serverStreak(),
    loadMemberSwitches(),
    loadTemplates(),
  ])

  // With the alarm on, the alarm *is* the daily reminder: a notification at the same minute would be a
  // second, quieter ring for the same thing. Everything else on the ladder goes on as before.
  if (deviceFeatures() && (await loadAlarmSettings()).enabled) memberEnabled.daily_reminder = false

  const planned = planLadder({
    userId: profile.id,
    language: profile.ui_language,
    joinedOn: profile.joined_on as IsoDate,
    reminderMinute: minuteOf(profile.reminder_at || '06:00'),
    now: new Date(),
    days,
    completions: completions.map((c) => ({ devotionDayId: c.devotion_day_id, method: c.method })),
    repairCredits: streak?.repair_credits ?? 0,
    memberEnabled,
    templates,
  })

  // Remove what an earlier plan scheduled and this one dropped — that is how reading today
  // cancels tonight's nudge — then (re)schedule everything in the new plan. Scheduling an
  // identifier that already exists replaces it, so wording edits and a moved reminder time
  // land too.
  const keep = new Set(planned.map((p) => p.identifier))
  const stale = (await scheduledByLadder()).filter((n) => !keep.has(n.identifier))
  await Promise.all(stale.map((n) => Notifications.cancelScheduledNotificationAsync(n.identifier)))

  for (const p of planned) {
    await Notifications.scheduleNotificationAsync({
      identifier: p.identifier,
      content: {
        title: p.title,
        body: p.body,
        // `kind` routes the tap, as a pushed one does; `local` is how this module finds its own.
        data: { kind: p.kind, local: true, date: p.date },
      },
      trigger: {
        type: Notifications.SchedulableTriggerInputTypes.DATE,
        date: p.fireAt,
        channelId: CHANNEL,
      },
    })
  }

  log.info('notifications', 'local ladder scheduled', {
    planned: planned.length,
    cancelled: stale.length,
    next: planned[0] ? `${planned[0].kind} ${planned[0].fireAt.toISOString()}` : null,
  })
}

/** Plan and schedule the ladder for this member. Serialised; failures are logged, never thrown. */
export function rescheduleLocalLadder(profile: ProfileRow): Promise<void> {
  chain = chain.then(() =>
    run(profile).catch((error: unknown) => {
      log.error('notifications', 'could not schedule the local ladder', error)
    }),
  )
  return chain
}

/** Remove every scheduled ladder notification: signing out must not leave one person's nudges for the next. */
export function clearLocalLadder(): Promise<void> {
  chain = chain.then(async () => {
    try {
      await Promise.all(
        (await scheduledByLadder()).map((n) => Notifications.cancelScheduledNotificationAsync(n.identifier)),
      )
      await invalidateLadderCache()
    } catch (error) {
      log.error('notifications', 'could not clear the local ladder', error)
    }
  })
  return chain
}

/* --------------------------------------------------- asking for a fresh plan ---- */

const listeners = new Set<() => void>()

/** The profile provider subscribes: anything that changes a switch or the wording asks for a re-plan. */
export function onLadderRefreshRequested(listener: () => void): () => void {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

export async function requestLadderRefresh(): Promise<void> {
  await invalidateLadderCache()
  listeners.forEach((l) => l())
}
