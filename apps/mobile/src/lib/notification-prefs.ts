import { supabase } from './supabase'
import { log } from './log'
import { isServerRefusal, REQUEST_TIMEOUT_MS, settle, timeoutSignal } from './offline'
import { getMeta, setMeta } from '../db/database'
import { isOnline } from '../sync/sync'
import { sendingBlocked } from '../sync/send-gate'

/**
 * The member's notification switches, local first.
 *
 * A switch is written to the phone and takes effect at once — the reminders are scheduled on the
 * phone, so the plan only needs the phone's answer. The server's copy (which the server-sent
 * kinds, broadcasts and round starts, consult) is updated afterwards, and an offline flip waits
 * for a connection instead of being lost. Reads come from the phone too; the server is asked in
 * the background, never waited for, so Settings opens at once with no network.
 *
 * Absent means on, as everywhere else: a member opts out, never in.
 */

type Prefs = Record<string, boolean>

const VALUES = 'notif.prefs'
const PENDING = 'notif.prefs.pending'

async function read(key: string): Promise<Prefs | null> {
  const raw = await getMeta(key)
  return raw ? (JSON.parse(raw) as Prefs) : null
}

const write = (key: string, value: Prefs | null) => setMeta(key, value ? JSON.stringify(value) : '')

interface Row {
  kind: string
  enabled: boolean
}

/** The server's switches, or null when they could not be had in time. */
async function fetchServer(): Promise<Prefs | null> {
  const timer = timeoutSignal(REQUEST_TIMEOUT_MS)
  try {
    const { data, error } = await supabase
      .from('notification_prefs')
      .select('kind, enabled')
      .abortSignal(timer.signal)
    if (error || !data) return null
    return Object.fromEntries((data as Row[]).map((r) => [r.kind, r.enabled]))
  } catch {
    return null
  } finally {
    timer.clear()
  }
}

/** Sends what changed here and has not been acknowledged; a refusal drops it, a dead network keeps it. */
let flushing = false
export async function flushPreferences(): Promise<void> {
  if (flushing) return
  flushing = true
  try {
    for (;;) {
      const sent = await read(PENDING)
      if (!sent || sendingBlocked() || !(await isOnline())) return

      const { data: session } = await supabase.auth.getSession()
      const userId = session.session?.user.id
      if (!userId) return

      const timer = timeoutSignal(REQUEST_TIMEOUT_MS)
      let failure: { message?: string; code?: string } | null = null
      try {
        const { error } = await supabase
          .from('notification_prefs')
          .upsert(
            Object.entries(sent).map(([kind, enabled]) => ({ user_id: userId, kind, enabled })),
            { onConflict: 'user_id,kind' },
          )
          .abortSignal(timer.signal)
        failure = error
      } catch (cause) {
        failure = { message: cause instanceof Error ? cause.message : String(cause) }
      } finally {
        timer.clear()
      }

      if (failure && !isServerRefusal(failure)) {
        log.info('notifications', 'switch change kept for later', { message: failure.message })
        return
      }
      if (failure) log.info('notifications', 'server refused a switch; dropping it', { message: failure.message })

      const now = await read(PENDING)
      const left = now ? settle(now, sent) : null
      await write(PENDING, left as Prefs | null)
      if (!left) return
    }
  } finally {
    flushing = false
  }
}

/** Brings the phone's copy up to date from the server, under any switch not yet delivered. */
async function refreshFromServer(): Promise<void> {
  await flushPreferences()
  const server = await fetchServer()
  if (server) await write(VALUES, server)
}

/**
 * The switches, from the phone: the last copy with any undelivered change laid over it. Only a
 * phone that has never had a copy waits for the server (briefly), and an unreachable server then
 * means "no switches set", which reads as all on.
 */
export async function getPreferences(): Promise<Prefs> {
  const [values, pending] = await Promise.all([read(VALUES), read(PENDING)])
  if (values) {
    void refreshFromServer()
    return { ...values, ...pending }
  }
  const server = await fetchServer()
  if (server) await write(VALUES, server)
  return { ...server, ...pending }
}

/** Records a change on the phone and sends it when it can. Resolves as soon as it is stored. */
export async function setPreferences(patch: Prefs): Promise<void> {
  const [values, pending] = await Promise.all([read(VALUES), read(PENDING)])
  await write(VALUES, { ...values, ...patch })
  await write(PENDING, { ...pending, ...patch })
  void flushPreferences()
}
