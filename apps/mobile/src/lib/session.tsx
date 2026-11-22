import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react'
import AsyncStorage from '@react-native-async-storage/async-storage'
import * as Network from 'expo-network'
import { AuthApiError, type Session } from '@supabase/supabase-js'
import { LAPSED_KEY, lapsedSession, parseLapsed, type Lapsed } from './lapsed-session'
import { restoreSession, storageKeyFor, RESTORE_TIMEOUT_MS } from './restore-session'
import { useSimulated } from './simulated'
import { supabase, supabaseUrl } from './supabase'
import { setSendingBlocked } from '../sync/send-gate'
import { log } from './log'

interface SessionValue {
  session: Session | null
  loading: boolean
  /**
   * The session is the one stored on the phone, taken on trust because the server could not be
   * reached to check or renew it. It stops being so the moment the server has renewed it.
   */
  unverified: boolean
  /**
   * The server ended this sign-in (account removed, access revoked). `session` is then only a
   * stand-in for who the member was, with no tokens: the app stays usable on what the phone holds,
   * nothing is sent, and the member is asked to sign in again. See `lapsed-session.ts`.
   */
  lapsed: boolean
  signOut: () => Promise<void>
}

const SessionContext = createContext<SessionValue>({
  session: null,
  loading: true,
  unverified: false,
  lapsed: false,
  signOut: async () => {},
})

/**
 * A stored session is not proof the account still exists. If it was deleted on the
 * server — by an admin, or through the account-deletion path the stores require —
 * the token stays cryptographically valid until it expires, and every write then
 * fails a foreign key against a user row that is gone.
 *
 * `getUser()` asks the server. A definitive rejection means the session is dead; a network
 * failure means nothing at all and must be ignored, because this app is meant to work for a week
 * in airplane mode.
 */
async function sessionIsStillValid(): Promise<boolean> {
  let timer: ReturnType<typeof setTimeout> | undefined
  const answer = await Promise.race([
    supabase.auth.getUser(),
    // A phone on wifi with no internet does not fail, it waits: the server not answering is "could not ask".
    new Promise<null>((resolve) => {
      timer = setTimeout(() => resolve(null), RESTORE_TIMEOUT_MS)
    }),
  ]).finally(() => clearTimeout(timer))
  if (answer === null) {
    log.info('session', 'auth did not answer in time; keeping the stored session')
    return true
  }
  const { error } = answer
  if (!error) return true

  // The server saying no is a 4xx answer. A 5xx, a failed fetch and the rest of AuthRetryableFetchError
  // are the server or the network having a bad moment, and a bad moment is not a logout.
  if (error instanceof AuthApiError && error.status >= 400 && error.status < 500) {
    log.info('session', 'server rejected the stored session', {
      status: error.status,
      message: error.message,
    })
    return false
  }

  log.info('session', 'could not reach auth; keeping the stored session', {
    message: error.message,
  })
  return true
}

/** How long to wait for the server when the phone already says it has no connection: hardly at all. */
const OFFLINE_WAIT_MS = 800

async function restoreTimeout(): Promise<number> {
  try {
    const state = await Network.getNetworkStateAsync()
    return state.isConnected === false || state.isInternetReachable === false ? OFFLINE_WAIT_MS : RESTORE_TIMEOUT_MS
  } catch {
    return RESTORE_TIMEOUT_MS
  }
}

const readLapsed = async (): Promise<Lapsed | null> => parseLapsed(await AsyncStorage.getItem(LAPSED_KEY))

export function SessionProvider({ children }: { children: React.ReactNode }) {
  const [session, setSession] = useState<Session | null>(null)
  const [loading, setLoading] = useState(true)
  const [unverified, setUnverified] = useState(false)
  const [lapsed, setLapsed] = useState(false)
  /** The developer tools can pretend the stored sign-in is unrenewed, or that the server ended it. */
  const simulated = useSimulated()
  const shownLapsed = simulated?.session === 'lapsed' ? true : lapsed
  const shownUnverified = simulated?.session === 'unrenewed' ? true : unverified

  /** Who is signed in, for the moment the server ends it and there has to be a record of who it was. */
  const lastUser = useRef<{ id: string; email: string | null } | null>(null)
  /** Set while this app is itself ending the session, so the library's SIGNED_OUT is not read as the server's. */
  const ending = useRef(false)

  const adopt = useCallback((next: Session | null, options: { unverified?: boolean } = {}) => {
    lastUser.current = next ? { id: next.user.id, email: next.user.email ?? null } : null
    setSession(next)
    setUnverified(options.unverified === true)
    setLapsed(false)
  }, [])

  /** The server has ended the sign-in: keep who the member was, and stop sending as them. */
  const lapse = useCallback(async (who: { id: string; email: string | null }) => {
    const record: Lapsed = { id: who.id, email: who.email, since: new Date().toISOString() }
    await AsyncStorage.setItem(LAPSED_KEY, JSON.stringify(record))
    log.info('session', 'sign-in ended by the server; keeping local data and asking to sign in again')
    setSession(lapsedSession(record))
    setUnverified(false)
    setLapsed(true)
  }, [])

  const signOut = useCallback(async () => {
    log.info('session', 'signing out')
    ending.current = true
    try {
      await supabase.auth.signOut()
    } finally {
      ending.current = false
    }
    await AsyncStorage.removeItem(LAPSED_KEY)
    lastUser.current = null
    setSession(null)
    setUnverified(false)
    setLapsed(false)
  }, [])

  // Nothing is sent as a member whose sign-in the server has ended.
  useEffect(() => {
    setSendingBlocked(shownLapsed)
  }, [shownLapsed])

  useEffect(() => {
    let cancelled = false

    void (async () => {
      /*
       * Not a bare `getSession()`: asked for an expired session with no connection, that says "no
       * session", and the member whose phone was offline the next morning was sent to sign in. See
       * `restoreSession`.
       */
      const { session: restored, unverified: stored } = await restoreSession(
        supabase.auth,
        () => AsyncStorage.getItem(storageKeyFor(supabaseUrl)),
        await restoreTimeout(),
      )
      log.info('session', 'restored from storage', {
        user: restored?.user.email ?? null,
        unverified: stored,
      })
      if (cancelled) return

      if (restored) {
        // An unverified session is the stored one taken on trust because the server could not be
        // asked; asking it now would only fail the same way.
        if (!stored && !(await sessionIsStillValid())) {
          const who = { id: restored.user.id, email: restored.user.email ?? null }
          ending.current = true
          try {
            await supabase.auth.signOut({ scope: 'local' })
          } finally {
            ending.current = false
          }
          if (!cancelled) {
            await lapse(who)
            setLoading(false)
          }
          return
        }
        await AsyncStorage.removeItem(LAPSED_KEY)
        adopt(restored, { unverified: stored })
        setLoading(false)
        return
      }

      // No session: either never signed in, or the server ended it on an earlier run.
      const before = await readLapsed()
      if (before) {
        log.info('session', 'still waiting for the member to sign in again', { since: before.since })
        setSession(lapsedSession(before))
        setLapsed(true)
      } else {
        adopt(null)
      }
      setLoading(false)
    })()

    const { data: sub } = supabase.auth.onAuthStateChange((event, next) => {
      log.info('session', `auth event: ${event}`, { user: next?.user.email ?? null })
      /*
       * The first answer is the restore above. The library's own INITIAL_SESSION can arrive after
       * it, saying "none" for an expired session it could not renew, and would undo it; everything
       * after (signing in, a renewed token, a refusal, signing out) is applied as it comes.
       */
      if (event === 'INITIAL_SESSION') return

      if (event === 'SIGNED_OUT') {
        // This app ending the session sets the state itself, once it has finished.
        if (ending.current) return
        if (lastUser.current) {
          // Not this app's doing: the library dropped the session because the server refused it.
          void lapse(lastUser.current)
          return
        }
      }
      if (next) void AsyncStorage.removeItem(LAPSED_KEY)
      adopt(next)
    })

    return () => {
      cancelled = true
      sub.subscription.unsubscribe()
    }
  }, [adopt, lapse])

  const value = useMemo(
    () => ({ session, loading, unverified: shownUnverified, lapsed: shownLapsed, signOut }),
    [session, loading, shownUnverified, shownLapsed, signOut],
  )
  return <SessionContext.Provider value={value}>{children}</SessionContext.Provider>
}

export const useSession = () => useContext(SessionContext)
