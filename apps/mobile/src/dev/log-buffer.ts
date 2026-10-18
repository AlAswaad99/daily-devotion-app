import { useSyncExternalStore } from 'react'
import { setLogSink, type LogEntry } from '../lib/log'

/**
 * The last few hundred log entries, kept in memory so they can be read on the phone.
 *
 * Installed once at start-up by builds that carry the developer tools. A ring, not a file: it never
 * grows, nothing is written to disk, and it is gone when the app is closed — which is what you want
 * from something that may have seen sync traffic.
 */
const LIMIT = 400

let entries: readonly LogEntry[] = []
const listeners = new Set<() => void>()

const push = (entry: LogEntry) => {
  entries = entries.length >= LIMIT ? [...entries.slice(1), entry] : [...entries, entry]
  listeners.forEach((l) => l())
}

let installed = false

/** Start recording `log.*` calls and the errors nothing else caught. */
export function installLogCapture(): void {
  if (installed) return
  installed = true
  setLogSink(push)
  push({ at: Date.now(), level: 'info', scope: 'dev', message: 'developer tools recording' })

  // Errors that escape every screen: they end up on the red screen in development and nowhere
  // at all in a release build, which is exactly when they are wanted.
  const utils = (globalThis as { ErrorUtils?: {
    getGlobalHandler(): (error: unknown, fatal?: boolean) => void
    setGlobalHandler(handler: (error: unknown, fatal?: boolean) => void): void
  } }).ErrorUtils
  if (utils) {
    const previous = utils.getGlobalHandler()
    utils.setGlobalHandler((error, fatal) => {
      push({
        at: Date.now(),
        level: 'error',
        scope: 'crash',
        message: `${fatal ? 'fatal: ' : ''}${error instanceof Error ? error.message : String(error)}`,
        ...(error instanceof Error && error.stack ? { detail: error.stack.slice(0, 2000) } : {}),
      })
      previous(error, fatal)
    })
  }
}

export const getEntries = (): readonly LogEntry[] => entries

export function clearEntries(): void {
  entries = []
  listeners.forEach((l) => l())
}

export function useLogEntries(): readonly LogEntry[] {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l)
      return () => listeners.delete(l)
    },
    getEntries,
    getEntries,
  )
}

/** The entries as plain text, oldest first, for the clipboard. */
export function entriesAsText(list: readonly LogEntry[] = entries): string {
  return list
    .map((e) => {
      const time = new Date(e.at).toISOString().slice(11, 23)
      return `${time} ${e.level.toUpperCase().padEnd(5)} [${e.scope}] ${e.message}${e.detail ? `\n${e.detail}` : ''}`
    })
    .join('\n')
}
