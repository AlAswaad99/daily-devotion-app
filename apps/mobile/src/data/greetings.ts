import { getMeta, setMeta } from '../db/database'
import { log } from '../lib/log'
import { REQUEST_TIMEOUT_MS, timeoutSignal } from '../lib/offline'
import { supabase } from '../lib/supabase'
import type { CustomGreeting } from '../lib/greetings'

/**
 * The greetings a ministry has added, kept on the phone.
 *
 * The cache is what Today reads, so the greeting appears at once and offline; the network only
 * ever refreshes it in the background, and a failed refresh leaves what was there. Only what can
 * still matter is fetched: pool greetings, and seasons that have not ended. The same two functions
 * serve the phone and the web build, which both keep `meta` somewhere (SQLite, localStorage).
 */
export const GREETINGS_META = 'greetings.cache'

const isGreeting = (row: unknown): row is CustomGreeting => {
  const r = row as Partial<CustomGreeting> | null
  return (
    r !== null && typeof r === 'object' &&
    typeof r.id === 'string' && typeof r.body === 'string' &&
    (r.language === 'en' || r.language === 'am')
  )
}

export async function cachedGreetings(): Promise<CustomGreeting[]> {
  try {
    const raw = await getMeta(GREETINGS_META)
    const parsed: unknown = raw ? JSON.parse(raw) : []
    return Array.isArray(parsed) ? parsed.filter(isGreeting) : []
  } catch {
    return []
  }
}

/** Fetches the church's current greetings and keeps them; resolves to what is now cached. */
export async function refreshGreetings(today: string): Promise<CustomGreeting[]> {
  const timer = timeoutSignal(REQUEST_TIMEOUT_MS)
  try {
    const { data, error } = await supabase
      .from('greeting_messages')
      .select('id, language, part, body, starts_on, ends_on')
      .eq('enabled', true)
      // A season that ended before today can never be shown again.
      .or(`ends_on.is.null,ends_on.gte.${today}`)
      .abortSignal(timer.signal)
    if (error) throw error
    const rows = ((data ?? []) as unknown[]).filter(isGreeting)
    await setMeta(GREETINGS_META, JSON.stringify(rows))
    return rows
  } catch (error) {
    // Offline, or a server without the table yet: keep showing what the phone already has.
    log.info('greetings', 'could not refresh', {
      message: error instanceof Error ? error.message : String(error),
    })
    return cachedGreetings()
  } finally {
    timer.clear()
  }
}
