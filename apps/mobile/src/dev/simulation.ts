import { useSyncExternalStore } from 'react'
import { log } from '../lib/log'

/**
 * Situations that are slow or awkward to produce for real, switched on from the developer tools.
 *
 * Nothing here changes what the app does; it changes what the app is *told*. The network modes act on
 * the one `fetch` every Supabase call goes through, so a screen meets a missing connection, a server
 * that never answers or a server that says no exactly as it would for real. The sign-in states are
 * laid over what the session provider reports, and the "waiting" ones over what the profile reports,
 * so the Connect screen, the banners and the sign-in screen read them the way they read the real thing.
 *
 * Kept in memory only: closing the app puts everything back. A simulated airplane mode that survived
 * a restart would be a reason to doubt every bug report.
 *
 * Only reached through `src/lib/simulated.ts`, which is the one place that decides whether this file is
 * in the bundle (see `src/dev/flag.ts`).
 */

/** How requests to the server behave. */
export type NetworkMode =
  | 'online' //  as it really is
  | 'offline' //  airplane mode: the phone knows it has no connection
  | 'dead' //     wifi with no internet: it looks connected, and nothing ever answers
  | 'slow' //     the server answers, after a long wait
  | 'failing' //  the server answers with an error

/** What the server says to a join code. */
export type JoinMode = 'normal' | 'unknown' | 'expired' | 'exhausted' | 'account-gone'

/** What the server says during phone sign-in. */
export type SignInMode = 'normal' | 'not-linked' | 'otp-expired'

/** The state of the stored sign-in. */
export type SessionMode =
  | 'normal'
  | 'unrenewed' // the phone could not renew it for `unrenewedDays` days
  | 'lapsed' //    the server ended it

export interface Simulation {
  network: NetworkMode
  session: SessionMode
  /** Days the sign-in is shown as unrenewed, when `session` is `unrenewed`. */
  unrenewedDays: number
  /** Days the oldest unsent change is shown as having waited; null for the truth. */
  unsentDays: number | null
  /** The study shown as never downloaded. */
  emptyStudy: boolean
  join: JoinMode
  signIn: SignInMode
  /** Counts up each time the startup Connect screen is asked for again. */
  showConnect: number
}

export const QUIET: Readonly<Simulation> = Object.freeze({
  network: 'online',
  session: 'normal',
  unrenewedDays: 5,
  unsentDays: null,
  emptyStudy: false,
  join: 'normal',
  signIn: 'normal',
  showConnect: 0,
})

/** Waits this long before a slow or dead connection does anything. */
export const SLOW_MS = 9_000
/** Waits this long before a failing server says so. */
export const FAILING_MS = 1_500

let state: Simulation = QUIET
const listeners = new Set<() => void>()

export const getSimulation = (): Simulation => state

export function simulate(change: Partial<Simulation>): void {
  state = { ...state, ...change }
  log.info('simulation', 'changed', change)
  listeners.forEach((l) => l())
}

/** Everything back to the truth. The Connect screen's counter is left alone: it only ever counts up. */
export function resetSimulation(): void {
  simulate({ ...QUIET, showConnect: state.showConnect })
}

/** Which settings differ from the truth, in words, for the badge and the diagnostics. */
export function activeSimulations(s: Simulation = state): string[] {
  const out: string[] = []
  if (s.network !== 'online') out.push(`network ${s.network}`)
  if (s.session === 'unrenewed') out.push(`sign-in unrenewed ${s.unrenewedDays}d`)
  if (s.session === 'lapsed') out.push('sign-in ended')
  if (s.unsentDays !== null) out.push(`unsent ${s.unsentDays}d`)
  if (s.emptyStudy) out.push('no study')
  if (s.join !== 'normal') out.push(`join code ${s.join}`)
  if (s.signIn !== 'normal') out.push(`sign-in ${s.signIn}`)
  return out
}

export function useSimulation(): Simulation {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l)
      return () => listeners.delete(l)
    },
    getSimulation,
    getSimulation,
  )
}

/* ------------------------------------------------------------------------ fetch */

const json = (status: number, body: unknown): Response =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })

/** What PostgREST sends for an exception raised in a function. */
const postgrest = (code: string, message: string): Response =>
  json(code === '28000' ? 401 : 400, { code, message, details: null, hint: null })

/** A wait that a request's own abort signal can end, as it would end a real one. */
const wait = (ms: number, signal: AbortSignal | null | undefined): Promise<void> =>
  new Promise((resolve, reject) => {
    const fail = () => reject(Object.assign(new Error('Aborted'), { name: 'AbortError' }))
    if (signal?.aborted) return fail()
    const timer = setTimeout(() => {
      signal?.removeEventListener('abort', onAbort)
      resolve()
    }, ms)
    const onAbort = () => {
      clearTimeout(timer)
      fail()
    }
    signal?.addEventListener('abort', onAbort, { once: true })
  })

/** The same error a phone's `fetch` throws when there is no connection. */
const noConnection = () => new TypeError('Network request failed')

/** The path of a request, without its query: it is logged, and a query can carry an id or a number. */
function describe(input: RequestInfo | URL): { method: string; path: string } {
  const raw = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url
  const method = typeof input === 'object' && 'method' in input ? input.method : 'GET'
  try {
    return { method, path: new URL(raw).pathname }
  } catch {
    return { method, path: raw.split('?')[0] ?? raw }
  }
}

/**
 * The `fetch` handed to the Supabase client in a build with the developer tools. It logs every
 * request (method, path, status, how long; never a query, a header or a body), and applies whatever
 * is being simulated. Without a simulation it is the real `fetch` plus the log line.
 */
export async function simulatedFetch(input: RequestInfo | URL, init?: RequestInit): Promise<Response> {
  const { method: fallback, path } = describe(input)
  const method = (init?.method ?? fallback).toUpperCase()
  const started = Date.now()
  const note = (outcome: string, extra?: Record<string, unknown>) =>
    log.info('net', `${method} ${path} ${outcome} · ${Date.now() - started}ms`, extra)
  const sim = state

  try {
    // The connection itself.
    if (sim.network === 'offline') {
      note('no connection (simulated)')
      throw noConnection()
    }
    if (sim.network === 'dead') {
      await wait(SLOW_MS, init?.signal)
      note('no answer (simulated)')
      throw noConnection()
    }
    if (sim.network === 'failing') {
      await wait(FAILING_MS, init?.signal)
      note('503 (simulated)')
      return json(503, { message: 'Simulated server error' })
    }
    if (sim.network === 'slow') await wait(SLOW_MS, init?.signal)

    // What the server says to the join code.
    if (path.endsWith('/rpc/redeem_join_code') && sim.join !== 'normal') {
      note(`join code ${sim.join} (simulated)`)
      if (sim.join === 'unknown') return postgrest('22023', 'unknown join code')
      if (sim.join === 'expired') return postgrest('22023', 'join code expired')
      if (sim.join === 'exhausted') return postgrest('22023', 'join code exhausted')
      return postgrest('23503', 'insert or update on table "profiles" violates foreign key constraint "profiles_id_fkey"')
    }

    // What the server says during phone sign-in.
    if (path.endsWith('/rpc/is_telegram_linked') && sim.signIn === 'not-linked') {
      note('not linked to Telegram (simulated)')
      return json(200, false)
    }
    if (path.endsWith('/auth/v1/verify') && sim.signIn === 'otp-expired') {
      note('code expired (simulated)')
      return json(403, { code: 403, error_code: 'otp_expired', msg: 'Token has expired or is invalid' })
    }

    const response = await fetch(input, init)
    note(String(response.status))
    return response
  } catch (error) {
    if (!(error instanceof TypeError && error.message === 'Network request failed' && sim.network !== 'online')) {
      note('failed', { message: error instanceof Error ? error.message : String(error) })
    }
    throw error
  }
}
