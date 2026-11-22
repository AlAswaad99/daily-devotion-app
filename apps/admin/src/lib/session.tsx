'use client'

import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react'
import type { Session } from '@supabase/supabase-js'
import { createClient } from './supabase-browser'
import { log } from './log'

export interface AdminProfile {
  id: string
  display_name: string
  role: 'user' | 'admin' | 'owner'
  church_id: string
  ministry_id: string
}

interface SessionValue {
  session: Session | null
  profile: AdminProfile | null
  /**
   * Whether to show the owner's pages (Insights, Settings). An owner always does. Until a ministry has
   * an owner at all, a leader does too — the same rule the database uses for appointing the first one,
   * so nobody is locked out before that has happened.
   */
  isOwnerView: boolean
  loading: boolean
  signOut: () => Promise<void>
}

const SessionContext = createContext<SessionValue>({
  session: null,
  profile: null,
  isOwnerView: false,
  loading: true,
  signOut: async () => {},
})

/**
 * The dashboard runs entirely as the signed-in admin, with the anon key.
 *
 * There is no service-role client anywhere in this app, and that is the whole
 * design: RLS is what keeps reflections unreadable, and a service-role key would
 * quietly step over it. A non-admin who signs in here simply sees nothing, because
 * every policy checks the role — the UI does not need to be the gatekeeper.
 */
export function SessionProvider({ children }: { children: React.ReactNode }) {
  const supabase = useMemo(() => createClient(), [])
  const [session, setSession] = useState<Session | null>(null)
  const [profile, setProfile] = useState<AdminProfile | null>(null)
  const [ownerExists, setOwnerExists] = useState(true)
  const [loading, setLoading] = useState(true)

  const loadProfile = useCallback(
    async (current: Session | null) => {
      if (!current) {
        setProfile(null)
        return
      }
      const { data } = await supabase
        .from('profiles')
        .select('id, display_name, role, church_id, ministry_id')
        .eq('id', current.user.id)
        .maybeSingle()

      const loaded = (data as AdminProfile | null) ?? null
      log.info('session', 'profile loaded', {
        user: current.user.email,
        role: loaded?.role ?? '(no profile)',
      })
      setProfile(loaded)

      // Is there an owner at all? Decides whether a leader gets the owner's pages for now.
      if (loaded) {
        const { data: owners } = await supabase.from('profiles').select('id').eq('role', 'owner').limit(1)
        setOwnerExists(((owners as unknown[] | null) ?? []).length > 0)
      }
    },
    [supabase],
  )

  useEffect(() => {
    void (async () => {
      const { data } = await supabase.auth.getSession()
      setSession(data.session)
      await loadProfile(data.session)
      setLoading(false)
    })()

    const { data: sub } = supabase.auth.onAuthStateChange((event, next) => {
      log.info('session', `auth event: ${event}`, { user: next?.user.email ?? null })
      setSession(next)

      // INITIAL_SESSION reports the session `getSession()` above has already
      // loaded a profile for, so acting on it fetches the same row a second time.
      if (event === 'INITIAL_SESSION') return
      void loadProfile(next)
    })
    return () => sub.subscription.unsubscribe()
  }, [supabase, loadProfile])

  const signOut = useCallback(async () => {
    await supabase.auth.signOut()
    setSession(null)
    setProfile(null)
  }, [supabase])

  const isOwnerView = profile?.role === 'owner' || (profile?.role === 'admin' && !ownerExists)
  const value = useMemo(
    () => ({ session, profile, isOwnerView, loading, signOut }),
    [session, profile, isOwnerView, loading, signOut],
  )

  return <SessionContext.Provider value={value}>{children}</SessionContext.Provider>
}

export const useSession = () => useContext(SessionContext)
