import { log } from '../lib/log'
import { refreshStore } from '../db/webStore'
import { sendingBlocked } from './send-gate'
import { simulatedOffline } from '../lib/simulated'

/**
 * Web's "sync" is just a refetch — there is no outbox to flush, since every write
 * already went straight to `sync_outbox` when it happened (see `data/repository.web`).
 * Kept as `syncNow` with the same shape as the native version so `profile.tsx` and
 * `app/streak.tsx` need no platform-specific code.
 */

export interface SyncResult {
  ok: boolean
  flushed: number
  pulled: number
  today: string | null
  reason?: string
}

let inFlight: Promise<SyncResult> | null = null
let lastCompleted = 0

export const MIN_AUTO_SYNC_MS = 30_000

export async function isOnline(): Promise<boolean> {
  if (simulatedOffline()) return false
  return typeof navigator === 'undefined' ? true : navigator.onLine
}

// `full` is accepted only so callers shared with native (profile.tsx, index.tsx's
// self-healing resync) don't need platform-specific code — web's store is always a
// full re-fetch (see webStore.ts), so there is no cursor here to force past.
export function syncNow(options: { force?: boolean; full?: boolean } = {}): Promise<SyncResult> {
  if (inFlight) return inFlight

  const since = Date.now() - lastCompleted
  if (!options.force && since < MIN_AUTO_SYNC_MS) {
    return Promise.resolve({ ok: true, flushed: 0, pulled: 0, today: null, reason: 'debounced' })
  }

  inFlight = run().finally(() => {
    inFlight = null
    lastCompleted = Date.now()
  })
  return inFlight
}

/** Nothing is ever queued on web, so there is nothing to flush; `profile.tsx` calls it on reconnect. */
export function flushSoon(_delayMs?: number): void {}

async function run(): Promise<SyncResult> {
  // Same rule as the phone's: no one to ask as while the sign-in has ended.
  if (sendingBlocked()) return { ok: false, flushed: 0, pulled: 0, today: null, reason: 'signed-out' }
  try {
    const s = await refreshStore()
    return { ok: true, flushed: 0, pulled: s.days.length, today: s.today }
  } catch (error) {
    log.error('sync', 'refresh failed', error)
    return { ok: false, flushed: 0, pulled: 0, today: null, reason: 'pull' }
  }
}
