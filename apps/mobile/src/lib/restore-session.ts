import { isAuthRetryableFetchError, type Session, type SupabaseClient } from '@supabase/supabase-js'

/**
 * Getting the signed-in member back when the app opens, with or without a connection.
 *
 * Supabase keeps the session on the phone, but its access token lives for an hour. Asked for the
 * session after that hour, `getSession()` first tries to renew the token — and with no connection
 * the renewal fails and it answers *no session*, though the member's session is sitting in storage,
 * untouched, and will renew the moment there is a signal. Taken at its word, that signed everyone
 * out whose phone was offline the next morning: the app showed its loading state, then the sign-in
 * screen, and nothing the phone knew about the member could be reached.
 *
 * So "no session, because the renewal could not reach the server" is told apart from "no session":
 * for the first the stored session is used as it is, and the library renews it later by itself. Only
 * a server that actually says no (a revoked or unknown session, which the library clears from
 * storage) or an empty storage means signed out.
 */

/** How long to wait for the server before going with what is stored: a phone on wifi with no internet hangs, it does not fail. */
export const RESTORE_TIMEOUT_MS = 6000

const TIMED_OUT = Symbol('timed out')

/** Where supabase-js keeps the session: the same formula it uses itself, from the project's URL. */
export function storageKeyFor(supabaseUrl: string): string {
  return `sb-${new URL(supabaseUrl).hostname.split('.')[0]}-auth-token`
}

/** A stored session, or null if what is there is missing or not a session. */
export function parseStoredSession(raw: string | null): Session | null {
  if (!raw) return null
  try {
    const value = JSON.parse(raw) as Partial<Session> | null
    if (
      value &&
      typeof value.access_token === 'string' &&
      typeof value.refresh_token === 'string' &&
      typeof value.user?.id === 'string'
    ) {
      return value as Session
    }
  } catch {
    /* A corrupted value is no session. */
  }
  return null
}

export interface Restored {
  session: Session | null
  /** The session is the stored one, taken without the server's say-so because it could not be asked. */
  unverified: boolean
}

export async function restoreSession(
  auth: Pick<SupabaseClient['auth'], 'getSession'>,
  readStored: () => Promise<string | null>,
  timeoutMs: number = RESTORE_TIMEOUT_MS,
): Promise<Restored> {
  let timer: ReturnType<typeof setTimeout> | undefined
  const outcome = await Promise.race([
    auth.getSession(),
    new Promise<typeof TIMED_OUT>((resolve) => {
      timer = setTimeout(() => resolve(TIMED_OUT), timeoutMs)
    }),
  ]).finally(() => clearTimeout(timer))

  if (outcome !== TIMED_OUT && outcome.data.session) {
    return { session: outcome.data.session, unverified: false }
  }

  const couldNotAsk =
    outcome === TIMED_OUT || (outcome.error !== null && isAuthRetryableFetchError(outcome.error))
  if (!couldNotAsk) return { session: null, unverified: false }

  // Read only now: if the server did say no, the library has already cleared it.
  const stored = parseStoredSession(await readStored())
  return { session: stored, unverified: stored !== null }
}
