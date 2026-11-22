/**
 * The rules the app's local-first writes share.
 *
 * A setting the member changes is applied on the phone first — to the screen and to the local
 * copy — and the server hears about it afterwards. Between the two it sits in a *pending patch*:
 * the fields that have changed here and not yet been acknowledged there. Everything below is
 * about keeping that patch honest: it is laid over whatever the server says so a stale answer
 * cannot undo an edit, it is trimmed only by what was actually delivered, and it is dropped only
 * when the server has said no — never because the network was down.
 */

type Patch = Record<string, unknown>

/** The server's row with this phone's undelivered edits laid over it. */
export function withPending<T extends object>(base: T, pending: Patch | null | undefined): T {
  return pending ? ({ ...base, ...pending } as T) : base
}

/**
 * What is still owed after `sent` was delivered.
 *
 * A field is cleared only if it still holds the value that was sent: if the member changed it
 * again while the request was in flight, the newer value is still pending and goes next. Returns
 * `null` when nothing is left.
 */
export function settle(pendingNow: Patch, sent: Patch): Patch | null {
  const left: Patch = {}
  for (const [key, value] of Object.entries(pendingNow)) {
    if (!(key in sent) || JSON.stringify(sent[key]) !== JSON.stringify(value)) left[key] = value
  }
  return Object.keys(left).length > 0 ? left : null
}

/** The shape of a Supabase client error: PostgREST's, or the one a failed `fetch` becomes. */
export interface ClientError {
  message?: string
  code?: string
}

/**
 * Whether an error is the server refusing the write, as opposed to the write not getting there.
 *
 * A refusal — a constraint, a bad value, a missing permission — will refuse again, so retrying it
 * forever helps nobody and the edit is dropped. Anything else (no connection, a timeout, an
 * expired session, a server having a bad moment) is kept and retried. The cut is the SQLSTATE
 * class PostgREST reports: data exceptions (22), integrity violations (23) and syntax or access
 * errors (42). A failed `fetch` has no code at all.
 */
export function isServerRefusal(error: ClientError | null | undefined): boolean {
  const code = error?.code
  return typeof code === 'string' && /^(22|23|42)/.test(code)
}

/** The shape of an error from the auth client, which adds a name and a status to the message. */
export interface NetworkError {
  message?: string | undefined
  name?: string | undefined
  status?: number | undefined
}

/**
 * Whether an error is the connection failing — no network, a dropped or timed-out request — as opposed
 * to the server answering. A screen that needs the server says "turn on your data" for this, and does
 * not blame whatever the member typed.
 */
export function isNetworkFailure(error: NetworkError | null | undefined): boolean {
  if (!error) return false
  if (error.name === 'AuthRetryableFetchError' || error.name === 'AbortError' || error.status === 0) return true
  return /network request failed|failed to fetch|fetch failed|network error|load failed|timed out|aborted/i.test(
    error.message ?? '',
  )
}

/**
 * Whether a failed send should count as an attempt against the queued items.
 *
 * Only an answer from the server can be the items' fault. A request that never arrived — no
 * connection, a timeout, a gateway error with no PostgREST body — says nothing about the rows, and
 * counting it would retire a queued completion after eight bad minutes on a weak signal. An
 * expired session (PGRST3xx) and a server that has not had a migration yet (PGRST202) are not the
 * rows' fault either.
 */
export function countsAgainstItem(error: ClientError | null | undefined): boolean {
  const code = error?.code
  return typeof code === 'string' && code !== '' && !/^PGRST(3|202)/.test(code)
}

/**
 * An abort signal that fires after `ms`, for a request that must not hang a screen on a bad
 * connection. Call `clear` when the request settles.
 */
export function timeoutSignal(ms: number): { signal: AbortSignal; clear: () => void } {
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), ms)
  return { signal: controller.signal, clear: () => clearTimeout(timer) }
}

/** How long a background request to the server may take before it is given up on. */
export const REQUEST_TIMEOUT_MS = 10_000

/** Runs `task`s one after another, so two edits made in quick succession are stored in order. */
export function serial(): <T>(task: () => Promise<T>) => Promise<T> {
  let tail: Promise<unknown> = Promise.resolve()
  return <T>(task: () => Promise<T>) => {
    const run = tail.then(task, task)
    tail = run.catch(() => {})
    return run
  }
}
