import { Platform } from 'react-native'
import { requireOptionalNativeModule } from 'expo-modules-core'

/**
 * Do Not Disturb and screen pinning, on Android.
 *
 * `requireOptionalNativeModule` rather than the throwing form: iOS has no equivalent
 * and never will without Apple's Screen Time entitlement, and a JS bundle running
 * before a native rebuild has no module either. Both cases must degrade to a plain
 * timer rather than crash the Focus tab.
 */
interface TemuagnFocusNative {
  canSilence(): boolean
  openSettings(): void
  isSilencing(): boolean
  begin(durationMs: number, title: string, silenced: string, plain: string): void
  end(): void
  /** True when it found the phone still silenced and put it back. */
  repair(): boolean
  couldNotRestore(): boolean
  activeDeadline(): number
  pin(): boolean
  unpin(): boolean
}

const native = requireOptionalNativeModule<TemuagnFocusNative>('TemuagnFocus')

/** Whether this build can silence notifications at all. */
export const canBlock = (): boolean => Platform.OS === 'android' && native !== null

export const canSilence = (): boolean => native?.canSilence() ?? false

export const openSettings = (): void => native?.openSettings()

export const isSilencing = (): boolean => native?.isSilencing() ?? false

/** The words for the ongoing notification, in the member's language. */
export interface SessionWords {
  title: string
  /** Shown when this session is silencing notifications. */
  silenced: string
  /** Shown when it is only a timer. */
  plain: string
}

export const beginSession = (durationMs: number, words: SessionWords): void =>
  native?.begin(durationMs, words.title, words.silenced, words.plain)

export const endSession = (): void => native?.end()

/**
 * Called whenever the app comes to the front, and when the Focus tab opens.
 *
 * Safe at any time: the native side leaves a session that is genuinely running alone.
 *
 * The one thing this whole module exists to prevent is a member's phone staying
 * silent after a session they walked away from. Everything else is convenience.
 */
export const repair = (): boolean => native?.repair() ?? false

export const pin = (): boolean => native?.pin() ?? false

export const unpin = (): boolean => native?.unpin() ?? false

/**
 * True once, if a session ended while the app could no longer change Do Not Disturb (the member
 * took the permission away mid-session) and the phone is still silenced. The member has to turn it
 * off themselves, and the app owes them the sentence that says so.
 */
export const couldNotRestore = (): boolean => native?.couldNotRestore() ?? false

/** The moment the running session ends, in epoch milliseconds, or 0 when none is running here. */
export const activeDeadline = (): number => native?.activeDeadline() ?? 0
