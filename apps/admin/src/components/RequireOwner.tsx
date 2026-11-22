'use client'

import Link from 'next/link'
import { RequireAdmin } from './RequireAdmin'
import { useSession } from '../lib/session'

/**
 * For the pages only an owner should open: Insights and Settings. As with `RequireAdmin` this is a
 * kindness, not the boundary — a leader who reaches one by typing the address sees an explanation
 * instead of a page of controls that would be refused anyway.
 */
export function RequireOwner({ children }: { children: React.ReactNode }) {
  const { profile, isOwnerView } = useSession()

  return (
    <RequireAdmin>
      {profile && !isOwnerView ? (
        <div className="card">
          <h2>Owners only</h2>
          <p className="sub">
            This page is for the ministry’s owners. Ask an owner if you need something changed here.{' '}
            <Link href="/">Back to Home</Link>
          </p>
        </div>
      ) : (
        children
      )}
    </RequireAdmin>
  )
}
