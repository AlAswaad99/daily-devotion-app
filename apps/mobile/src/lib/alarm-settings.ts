import AsyncStorage from '@react-native-async-storage/async-storage'

/**
 * Whether the daily reminder is a plain notification or an alarm that rings until it is dismissed,
 * and how long a snooze lasts. Kept on the phone: it is about this phone's loudness, not about the
 * member, and it has to be readable without the network.
 *
 * The alarm rings at the start of the devotion window the member chose, so there is no second
 * time to set. Off by default — a phone that suddenly rings is a worse surprise than one that
 * buzzes — and switched on from Settings, where the permissions it needs are explained.
 */
export interface AlarmSettings {
  enabled: boolean
  snoozeMinutes: number
}

export const SNOOZE_CHOICES = [5, 10, 15] as const

export const DEFAULT_ALARM: AlarmSettings = { enabled: false, snoozeMinutes: 10 }

const KEY = 'abide.alarm'

export const asSnooze = (value: unknown): number =>
  typeof value === 'number' && (SNOOZE_CHOICES as readonly number[]).includes(value) ? value : 10

export async function loadAlarmSettings(): Promise<AlarmSettings> {
  try {
    const raw = await AsyncStorage.getItem(KEY)
    if (!raw) return DEFAULT_ALARM
    const parsed = JSON.parse(raw) as Partial<AlarmSettings>
    return { enabled: parsed.enabled === true, snoozeMinutes: asSnooze(parsed.snoozeMinutes) }
  } catch {
    return DEFAULT_ALARM
  }
}

export async function saveAlarmSettings(settings: AlarmSettings): Promise<void> {
  try {
    await AsyncStorage.setItem(KEY, JSON.stringify(settings))
  } catch {
    // A setting that could not be written is the setting it was before; nothing to recover.
  }
}
