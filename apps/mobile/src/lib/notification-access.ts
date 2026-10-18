import * as Notifications from 'expo-notifications'
import { useCallback, useEffect, useRef, useState } from 'react'
import { AppState, Linking, Platform } from 'react-native'
import { log } from './log'
import { registerForPushNotifications } from './notifications'
import { requestLadderRefresh } from './local-notifications'

/**
 * Whether the phone will actually deliver this app's notifications.
 *
 * The reminders switch in Settings is the member's *wish*; this is the phone's *answer*. The two
 * disagree when permission was declined at onboarding or switched off in system settings later,
 * and then the switch reads "on" while nothing ever arrives. Reading the answer fresh whenever the
 * app comes to the front lets the screens say so — and notice it the moment it is fixed.
 *
 * - `unknown`      not read yet, or this platform cannot say (the web)
 * - `granted`      notifications will arrive
 * - `undetermined` never asked, or the system will still show its prompt
 * - `denied`       refused, and only the phone's own settings can change that
 */
export type NotificationAccess = 'unknown' | 'granted' | 'undetermined' | 'denied'

export function useNotificationAccess(): {
  access: NotificationAccess
  /** Asks (when the system still will) or opens the phone's settings (when only they can help). */
  fix: () => Promise<void>
} {
  const [access, setAccess] = useState<NotificationAccess>('unknown')
  const previous = useRef<NotificationAccess>('unknown')

  const check = useCallback(async () => {
    if (Platform.OS === 'web') return
    try {
      const permission = await Notifications.getPermissionsAsync()
      const next: NotificationAccess =
        permission.status === 'granted'
          ? 'granted'
          : permission.status === 'undetermined'
            ? 'undetermined'
            : 'denied'
      // Switched on from the phone's settings while the app was away: plan the reminders now.
      if (next === 'granted' && (previous.current === 'denied' || previous.current === 'undetermined')) {
        void requestLadderRefresh()
      }
      previous.current = next
      setAccess(next)
    } catch (error) {
      log.info('notifications', 'could not read the notification permission', {
        message: error instanceof Error ? error.message : String(error),
      })
    }
  }, [])

  useEffect(() => {
    void check()
    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'active') void check()
    })
    return () => sub.remove()
  }, [check])

  const fix = useCallback(async () => {
    if (access === 'undetermined') {
      await registerForPushNotifications()
      await check()
    } else {
      await Linking.openSettings()
    }
  }, [access, check])

  return { access, fix }
}
