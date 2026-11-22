/**
 * Logging.
 *
 * Everything here is compiled out of a production build's *console* by the `__DEV__` guard, so it
 * is safe to be noisy. It exists because the last bug — sign-in appearing to do nothing — was
 * invisible from the outside: the request succeeded, the screen just did not move. Logging the
 * boundary between the app and Supabase makes that class of problem obvious.
 *
 * A build that carries the developer tools (see `src/dev/flag.ts`) also *records* every entry, in
 * release as well, so it can be read on the phone. That is the only thing the sink below is for;
 * without the tools nothing sets it and nothing is recorded.
 *
 * Never log a password, a token, or anything a user has written.
 */
const REDACTED = '••••'

/** Keys whose values must never reach the console. */
const SECRET = /pass|token|secret|key|body|reflection/i

const scrub = (value: unknown): unknown => {
  if (value === null || typeof value !== 'object') return value
  if (Array.isArray(value)) return value.map(scrub)
  return Object.fromEntries(
    Object.entries(value as Record<string, unknown>).map(([k, v]) => [
      k,
      SECRET.test(k) ? REDACTED : scrub(v),
    ]),
  )
}

const stamp = () => new Date().toISOString().slice(11, 23)

export type LogLevel = 'info' | 'warn' | 'error'

export interface LogEntry {
  at: number
  level: LogLevel
  scope: string
  message: string
  /** The scrubbed detail, as text. */
  detail?: string
}

type Sink = (entry: LogEntry) => void
let sink: Sink | null = null

/** When this module was first loaded, which is as near as the app gets to "when it started". */
export const bootedAt = Date.now()

/**
 * What was logged before the developer tools' recorder was installed: the first modules to load log
 * before the first screen exists, and those lines are the start of the story. Held only in a build
 * with the tools (the test is written out so Metro drops it elsewhere), and handed over, then
 * forgotten, when the recorder arrives.
 */
const EARLY_LIMIT = 300
const early: LogEntry[] | null = process.env.EXPO_PUBLIC_DEV_TOOLS === '1' ? [] : null

/** Where the developer tools record entries. Null (the default) records nothing. */
export const setLogSink = (next: Sink | null): void => {
  sink = next
  if (next && early && early.length > 0) early.splice(0).forEach(next)
}

const text = (value: unknown): string => {
  try {
    const out = typeof value === 'string' ? value : JSON.stringify(value, null, 1)
    return out && out.length > 2000 ? `${out.slice(0, 2000)}…` : (out ?? '')
  } catch {
    return String(value)
  }
}

const record = (level: LogLevel, scope: string, message: string, detail: unknown): void => {
  if (!sink && !early) return
  const entry: LogEntry = { at: Date.now(), level, scope, message }
  if (detail !== undefined) entry.detail = text(scrub(detail))
  if (sink) sink(entry)
  else if (early && early.length < EARLY_LIMIT) early.push(entry)
}

export const log = {
  info(scope: string, message: string, detail?: unknown) {
    record('info', scope, message, detail)
    if (!__DEV__) return
    if (detail === undefined) console.log(`${stamp()} [${scope}] ${message}`)
    else console.log(`${stamp()} [${scope}] ${message}`, scrub(detail))
  },

  /**
   * Supabase returns errors in the result rather than throwing, which is easy to
   * drop on the floor. Passing every result through here means a failure is always
   * visible, even where the screen chooses not to surface it.
   */
  result(scope: string, operation: string, result: { error?: unknown; data?: unknown }) {
    if (result.error) record('warn', scope, `${operation} FAILED`, result.error)
    else record('info', scope, `${operation} ok`, result.data)
    if (!__DEV__) return
    if (result.error) {
      console.warn(`${stamp()} [${scope}] ${operation} FAILED`, scrub(result.error))
    } else {
      console.log(`${stamp()} [${scope}] ${operation} ok`, scrub(result.data))
    }
  },

  /** Something that went wrong without stopping anything. */
  warn(scope: string, message: string, detail?: unknown) {
    record('warn', scope, message, detail)
    if (!__DEV__) return
    console.warn(`${stamp()} [${scope}] ${message}`, scrub(detail))
  },

  error(scope: string, message: string, detail?: unknown) {
    record('error', scope, message, detail)
    if (!__DEV__) return
    console.error(`${stamp()} [${scope}] ${message}`, scrub(detail))
  },
}
