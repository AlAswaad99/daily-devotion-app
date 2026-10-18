import { Platform } from 'react-native'
import { requireOptionalNativeModule } from 'expo-modules-core'

/**
 * The phone beyond the app, on Android: the home screen widget, the ringing alarm, and the icon.
 *
 * `requireOptionalNativeModule` for the same reason as `temuagn-focus`: iOS and the web have no
 * equivalent, and a JavaScript bundle running before a native rebuild has no module either. Every
 * call here is a no-op in those cases and never throws, so the screens that call them need no
 * platform checks of their own.
 */

export interface WidgetData {
  streak: number
  /** The devotion's id, for the link that opens it; empty when there is none today. */
  dayId: string
  title: string
  passage: string
  /** The phone's own date this was written for, `YYYY-MM-DD`. */
  date: string
  done: boolean
  streakLabel: string
  todayLabel: string
  doneLabel: string
  readLabel: string
  staleLabel: string
}

export interface AlarmConfig {
  enabled: boolean
  hour: number
  minute: number
  snoozeMinutes: number
  title: string
  body: string
  openLabel: string
  snoozeLabel: string
  dismissLabel: string
}

export interface AlarmStatus {
  /** Exact alarms allowed (Android 12+ asks once, on a system screen). */
  exact: boolean
  /** May take over the lock screen (Android 14+ can revoke it). */
  fullScreen: boolean
  notifications: boolean
}

interface TemuagnDeviceNative {
  updateWidget(data: WidgetData): void
  configureAlarm(config: AlarmConfig): void
  markCompleted(date: string): void
  alarmStatus(): AlarmStatus
  openExactAlarmSettings(): void
  openFullScreenSettings(): void
  testAlarm(): void
  setAppIcon(name: string): boolean
  currentAppIcon(): string
  powerSaveMode(): boolean
}

const native = Platform.OS === 'android' ? requireOptionalNativeModule<TemuagnDeviceNative>('TemuagnDevice') : null

/** Whether this build has the native side at all. */
export const deviceFeatures = (): boolean => native !== null

const attempt = <T>(call: () => T, fallback: T): T => {
  try {
    return call()
  } catch {
    return fallback
  }
}

export const updateWidget = (data: WidgetData): void => attempt(() => native?.updateWidget(data), undefined)

export const configureAlarm = (config: AlarmConfig): void => attempt(() => native?.configureAlarm(config), undefined)

/** `date` is the phone's own date, `YYYY-MM-DD`. */
export const markDevotionCompleted = (date: string): void => attempt(() => native?.markCompleted(date), undefined)

export const alarmStatus = (): AlarmStatus | null => attempt(() => native?.alarmStatus() ?? null, null)

export const openExactAlarmSettings = (): void => attempt(() => native?.openExactAlarmSettings(), undefined)

export const openFullScreenSettings = (): void => attempt(() => native?.openFullScreenSettings(), undefined)

export const testAlarm = (): void => attempt(() => native?.testAlarm(), undefined)

/** Returns whether the icon is now the one asked for (false on a build without that icon). */
export const setAppIcon = (name: string): boolean => attempt(() => native?.setAppIcon(name) ?? false, false)

export const currentAppIcon = (): string => attempt(() => native?.currentAppIcon() ?? 'default', 'default')

/** Whether the phone is in battery saver, where looping animation is a cost worth not paying. */
export const isPowerSaveMode = (): boolean => attempt(() => native?.powerSaveMode() ?? false, false)
