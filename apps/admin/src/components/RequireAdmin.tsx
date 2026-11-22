'use client'

import { useRouter } from 'next/navigation'
import { useEffect } from 'react'
import { isLeaderRole } from '../lib/people'
import { useSession } from '../lib/session'

/**
 * A convenience, not a security boundary. Every table this dashboard touches is
 * governed by RLS policies that check the admin role, so a non-admin who got past
 * this component would still see and change nothing. This exists so they get an
 * explanation instead of a page of empty tables.
 */
export function RequireAdmin({ children }: { children: React.ReactNode }) {
  const { session, profile, loading } = useSession()
  const router = useRouter()

  useEffect(() => {
    if (!loading && !session) router.replace('/sign-in')
  }, [loading, session, router])

  if (loading) return <p className="muted">Loading…</p>
  if (!session) return null

  if (profile && !isLeaderRole(profile.role)) {
    return (
      <div className="card">
        <h2>This account isn’t a leader</h2>
        <p className="sub">
          You can sign in, but only leaders can use this dashboard. Ask an owner to
          make you a leader.
        </p>
      </div>
    )
  }

  return <>{children}</>
}
