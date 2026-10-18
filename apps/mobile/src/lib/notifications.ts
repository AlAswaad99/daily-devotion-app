import * as Device from 'expo-device'
import * as Notifications from 'expo-notifications'
import { Platform } from 'react-native'
import { supabase } from './supabase'
import { log } from './log'
import { requestLadderRefresh } from './local-notifications'
import { getPreferences, setPreferences } from './notification-prefs'

/**
 * Device registration and per-member preferences.
 *
 * The ladder is scheduled on the phone — see `local-ladder.ts` and
 * `local-notifications.ts` — and the server sends only broadcasts and the start of a
 * round. This file is what is left of the old arrangement: ask permission once, hand the
 * server a token (and say that this phone plans its own ladder), and let someone turn
 * individual kinds off. A switch change asks for a fresh plan, since the plan is what it
 * changes.
 */

/**
 * How a notification behaves while the app is open.
 *
 * Without this, a push that arrives in the foreground is delivered silently to the
 * JS listener and never shown — which reads as "notifications are broken" when
 * testing with the app on screen, because that is exactly when you are looking.
 */
// expo-notifications has no push implementation on web; every export below is a
// deliberate no-op there rather than a broken import.
if (Platform.OS !== 'web') {
  Notifications.setNotificationHandler({
    handleNotification: async () => ({
      shouldShowBanner: true,
      shouldShowList: true,
      shouldPlaySound: false,
      shouldSetBadge: false,
    }),
  })
}

export const NOTIFICATION_KINDS = [
  'daily_reminder',
  'streak_at_risk',
  'streak_lost',
  'repair_available',
  'comeback_d3',
  'comeback_d7',
  'comeback_d14',
  'milestone',
  'book_complete',
  'round_start',
  'broadcast',
] as const

export type NotificationKind = (typeof NOTIFICATION_KINDS)[number]

/** Kinds a member is realistically going to want to manage themselves. */
export const MEMBER_FACING_KINDS: NotificationKind[] = [
  'daily_reminder',
  'streak_at_risk',
  'streak_lost',
  'repair_available',
  'comeback_d3',
  'comeback_d7',
  'milestone',
  'book_complete',
  'round_start',
  'broadcast',
]

export async function registerForPushNotifications(
  options: { ask?: boolean } = {},
): Promise<string | null> {
  if (Platform.OS === 'web') return null
  /*
   * `ask: false` registers this phone only if permission is already there. The profile does this
   * on every launch to keep the token fresh, and the system prompt must not appear out of the
   * blue then: onboarding and the reminders card in Settings are where it is asked for, with
   * the reason beside it.
   */
  const ask = options.ask ?? true

  /*
   * An iOS *simulator* genuinely cannot produce a push token — APNs has nothing to
   * register — and asking throws rather than failing softly.
   *
   * An Android emulator is a different case entirely: given a Google Play system
   * image it has Play Services and returns a real FCM token that real pushes
   * arrive on. Skipping it because `Device.isDevice` is false made the emulator
   * untestable for no reason.
   */
  if (!Device.isDevice && Platform.OS === 'ios') {
    log.info('notifications', 'iOS simulator has no push token; skipping registration')
    return null
  }

  const existing = await Notifications.getPermissionsAsync()
  let status = existing.status

  if (status !== 'granted' && ask) {
    const requested = await Notifications.requestPermissionsAsync()
    status = requested.status
  }

  if (status !== 'granted') {
    log.info('notifications', 'permission not granted')
    return null
  }

  try {
    const token = await Notifications.getDevicePushTokenAsync()
    const value = String(token.data)

    // `devices` is own-row-only, so the row has to name its owner: without
    // user_id the WITH CHECK has nothing to match auth.uid() against and the
    // insert is refused.
    const { data: session } = await supabase.auth.getSession()
    const userId = session.session?.user.id
    if (!userId) {
      log.info('notifications', 'no session yet; not registering the device')
      return null
    }

    const row = {
      user_id: userId,
      fcm_token: value,
      platform: Platform.OS === 'ios' ? 'ios' : 'android',
      last_seen: new Date().toISOString(),
    }

    /*
     * `local_ladder` tells the server this phone schedules its own reminders, so it stops
     * planning those for it. A database that has not had the migration yet has no such
     * column and refuses the row — which would lose the token and, with it, broadcasts. So
     * the flag is tried first and dropped on refusal; registering the device matters more.
     */
    let { error } = await supabase
      .from('devices')
      .upsert({ ...row, local_ladder: true }, { onConflict: 'fcm_token' })
    if (error) {
      ;({ error } = await supabase.from('devices').upsert(row, { onConflict: 'fcm_token' }))
    }

    log.result('notifications', 'register device', {
      error,
      data: { platform: Platform.OS, token: `${value.slice(0, 12)}…` },
    })
    return value
  } catch (error) {
    // No FCM credential in the build yet — expected until the Firebase project
    // exists. The rest of the app must not care.
    log.info('notifications', 'could not obtain a push token', {
      message: error instanceof Error ? error.message : String(error),
    })
    return null
  }
}

export interface KindPreference {
  kind: NotificationKind
  enabled: boolean
}

/** Absent means on: a member has to opt out, not in. Read from the phone — see `notification-prefs`. */
export { getPreferences }

export async function setPreference(kind: NotificationKind, enabled: boolean): Promise<void> {
  await setPreferences({ [kind]: enabled })
  log.info('notifications', `preference ${kind} -> ${enabled ? 'on' : 'off'}`)
  await requestLadderRefresh()
}

/**
 * The one switch a member actually gets.
 *
 * Onboarding and Settings both offer a single "reminders on or off" rather than the
 * eleven kinds the planner distinguishes — that was the decision, and this is what
 * makes it honest: the master control writes every member-facing kind, so "off" means
 * off rather than "off except the six you were never shown". Internal kinds are left
 * alone; a member cannot see them, so they should not be able to silence them by
 * accident either.
 *
 * It is stored on the phone and the plan is redone at once; the server hears about it
 * afterwards (`notification-prefs`), so flipping it offline is not a lost tap.
 */
export async function setAllPreferences(enabled: boolean): Promise<void> {
  await setPreferences(Object.fromEntries(MEMBER_FACING_KINDS.map((kind) => [kind, enabled])))
  log.info('notifications', `all member-facing preferences -> ${enabled ? 'on' : 'off'}`)
  await requestLadderRefresh()
}
