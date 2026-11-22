import { isSyncOverdue, OVERDUE_AFTER_DAYS } from './sync-overdue'

/**
 * Whether the phone needs the server's attention enough to ask the member to connect for a moment.
 *
 * The app is offline-first, so this is rare and asked once, when the app opens, after it has already
 * tried to sort things out by itself (renew the sign-in, send what was waiting, download the study):
 * what is left is a problem a connection has to fix. It is never asked mid-way through anything, and
 * never stops anyone reading.
 *
 * - `signin`   the server ended the sign-in; a connection and a sign-in are needed.
 * - `connect`  something is waiting on the server, for one or more of `reasons`.
 */

/** Days the sign-in has been past renewal before it is worth mentioning: the same four as unsent changes, and as the Settings banner. */
export const SESSION_STALE_AFTER_DAYS = OVERDUE_AFTER_DAYS

export type ConnectReason = 'session' | 'unsent' | 'empty'

export type ConnectNeed =
  | { kind: 'signin' }
  | { kind: 'connect'; reasons: ConnectReason[] }

export interface ConnectInputs {
  /** The server ended the sign-in. */
  lapsed: boolean
  /** The sign-in on the phone is the stored one, which could not be checked or renewed. */
  unverified: boolean
  /** Whole days its access token has been past its end. */
  daysPastExpiry: number
  /** Whole days the oldest unsent change has waited. */
  unsyncedDays: number
  /** Devotion days on the phone; `null` when not known. */
  contentDays: number | null
}

export function connectNeed(input: ConnectInputs): ConnectNeed | null {
  if (input.lapsed) return { kind: 'signin' }

  const reasons: ConnectReason[] = []
  if (input.unverified && input.daysPastExpiry >= SESSION_STALE_AFTER_DAYS) reasons.push('session')
  if (isSyncOverdue(input.unsyncedDays)) reasons.push('unsent')
  if (input.contentDays === 0) reasons.push('empty')

  return reasons.length > 0 ? { kind: 'connect', reasons } : null
}
