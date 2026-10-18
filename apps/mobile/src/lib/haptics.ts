import { Platform } from 'react-native'
import * as Haptics from 'expo-haptics'

/**
 * The phone's small physical reactions. Every call is safe on a device with no vibration motor and
 * on the web, where there is nothing to do: they simply do nothing. No sound anywhere — the app is
 * used in rooms where a sound would be an intrusion.
 */

const safe = (run: () => Promise<void>): void => {
  if (Platform.OS === 'web') return
  try {
    void run().catch(() => {})
  } catch {
    /* A phone with no haptics engine. */
  }
}

export const haptics = {
  /** A selection ticking over. */
  tap: () => safe(() => Haptics.selectionAsync()),
  light: () => safe(() => Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light)),
  heavy: () => safe(() => Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Heavy)),
  success: () => safe(() => Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success)),
}

/**
 * The felt side of a streak moment: a thud as the flame lights, then a run of lighter ticks that
 * follow the confetti down. Bigger celebrations last longer. Returns a function that stops it, for
 * a screen closed mid-way.
 */
export function celebrate(scale: 0 | 1 | 2 | 3): () => void {
  const timers: ReturnType<typeof setTimeout>[] = []
  const at = (ms: number, run: () => void) => timers.push(setTimeout(run, ms))

  if (scale === 0) {
    haptics.light()
  } else {
    haptics.heavy()
    at(140, haptics.success)
    // One light tick per confetti wave: 3 for a plain day, up to 9 for a milestone.
    for (let i = 0; i < scale * 3; i++) at(420 + i * 110, haptics.light)
  }
  return () => timers.forEach(clearTimeout)
}
