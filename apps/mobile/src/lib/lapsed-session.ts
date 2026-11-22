import type { Session } from '@supabase/supabase-js'

/**
 * A sign-in the server has ended — the account was removed, or its access revoked — told apart from
 * one that merely could not be renewed for want of a connection.
 *
 * Signing the member out the instant that happens would leave a phone full of their notes, reading
 * and streak behind a welcome screen, and nothing on it usable until they had signed in again, which
 * needs a connection too. So the phone keeps who they were: the app stays open on what is stored
 * (everything it shows is on the phone), nothing is sent to the server — it would be refused — and
 * the member is asked, once at startup, to sign in again. Signing in as the same person carries on
 * where they were; as someone else, the first person's data is cleared as it always was.
 */

export const LAPSED_KEY = 'abide.session.lapsed'

export interface Lapsed {
  id: string
  email: string | null
  /** When the server ended it, for the log. */
  since: string
}

export function parseLapsed(raw: string | null): Lapsed | null {
  if (!raw) return null
  try {
    const value = JSON.parse(raw) as Partial<Lapsed> | null
    if (value && typeof value.id === 'string' && value.id !== '') {
      return {
        id: value.id,
        email: typeof value.email === 'string' ? value.email : null,
        since: typeof value.since === 'string' ? value.since : '',
      }
    }
  } catch {
    /* A corrupted marker is no marker. */
  }
  return null
}

/**
 * What stands in for the session while it is lapsed: enough of one for the screens that only ask who
 * the member is. It carries no tokens, so nothing can use it to reach the server.
 */
export function lapsedSession(lapsed: Lapsed): Session {
  return {
    access_token: '',
    refresh_token: '',
    token_type: 'bearer',
    expires_in: 0,
    expires_at: 0,
    user: {
      id: lapsed.id,
      email: lapsed.email ?? undefined,
      aud: 'authenticated',
      app_metadata: {},
      user_metadata: {},
      created_at: lapsed.since,
    },
  } as Session
}

const DAY_S = 86_400

/**
 * Whole days the access token has been past its end: how long the phone has gone without being able
 * to renew its sign-in. Zero while the token is still good, or when the session has no expiry.
 */
export function daysPastExpiry(session: Pick<Session, 'expires_at'> | null, nowMs: number = Date.now()): number {
  if (!session?.expires_at) return 0
  const past = nowMs / 1000 - session.expires_at
  return past > 0 ? Math.floor(past / DAY_S) : 0
}
