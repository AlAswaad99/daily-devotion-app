import * as Notifications from 'expo-notifications'
import { Platform } from 'react-native'
import { log } from './log'

/**
 * The quiet word at the end of a prayer session.
 *
 * Someone praying with their eyes closed, the phone face-down, has no other way to know the
 * time is up — or that their notifications have come back. It is scheduled with the system when
 * the session starts, so it arrives whether or not the app is still alive, and on iPhone as well
 * as Android. It lands a few seconds after the deadline: the service restores Do Not Disturb at
 * the deadline itself, and a notification posted a moment earlier would be swallowed by the very
 * silence it is announcing the end of.
 *
 * It does not use `data.local`, which marks the reminder ladder's own notifications: the ladder
 * clears anything marked that way which its plan no longer contains.
 */
const ID = 'focus:done'
const CHANNEL = 'focus'
const AFTER_DEADLINE_MS = 3000

export async function scheduleFocusDone(input: { endsAt: number; title: string; body: string }): Promise<void> {
  if (Platform.OS === 'web') return
  try {
    const permission = await Notifications.getPermissionsAsync()
    if (permission.status !== 'granted') return

    if (Platform.OS === 'android') {
      await Notifications.setNotificationChannelAsync(CHANNEL, {
        name: 'Prayer',
        importance: Notifications.AndroidImportance.DEFAULT,
      })
    }
    await Notifications.scheduleNotificationAsync({
      identifier: ID,
      content: { title: input.title, body: input.body, data: { kind: 'focus_done' } },
      trigger: {
        type: Notifications.SchedulableTriggerInputTypes.DATE,
        date: new Date(input.endsAt + AFTER_DEADLINE_MS),
        channelId: CHANNEL,
      },
    })
  } catch (error) {
    log.info('focus', 'could not schedule the end-of-session notification', {
      message: error instanceof Error ? error.message : String(error),
    })
  }
}

/** The session ended some other way (or already announced itself in the app): drop the notice. */
export async function cancelFocusDone(): Promise<void> {
  if (Platform.OS === 'web') return
  try {
    await Notifications.cancelScheduledNotificationAsync(ID)
  } catch {
    // Nothing scheduled.
  }
}
