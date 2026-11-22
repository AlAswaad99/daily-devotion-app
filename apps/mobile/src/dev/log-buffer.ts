import { useSyncExternalStore } from 'react'
import { AppState, Platform } from 'react-native'
import Constants from 'expo-constants'
import * as Device from 'expo-device'
import { Directory, File, Paths } from 'expo-file-system'
import * as Network from 'expo-network'
import { bootedAt, setLogSink, type LogEntry } from '../lib/log'

/**
 * Everything the app does, kept so it can be read and sent.
 *
 * Two copies of each entry. The last few thousand sit in memory for the log screen. All of them go to a
 * file on the phone, from the first line of the run to the last, so a run can be shared whole however
 * long it was; the file of the run before is kept beside it, so the run that went wrong can still be
 * sent after the app was closed and opened again. Only this run and the one before are kept.
 *
 * Installed once at start-up by builds that carry the developer tools. Anything a member wrote and
 * anything secret is already scrubbed before it gets here (see `lib/log.ts`).
 */
const LIMIT = 6000
/** A run's file stops growing here, with a line saying so. About two hundred thousand lines. */
const FILE_LIMIT = 4_000_000
const FLUSH_MS = 1500

let entries: readonly LogEntry[] = []
const listeners = new Set<() => void>()

/* ----------------------------------------------------------------------- the file */

const files: { dir: Directory | null; current: File | null; previous: File | null } = {
  dir: null,
  current: null,
  previous: null,
}
let queue: string[] = []
let written = 0
let timer: ReturnType<typeof setTimeout> | null = null

const utf8 = (text: string): Uint8Array => {
  if (typeof TextEncoder !== 'undefined') return new TextEncoder().encode(text)
  const binary = unescape(encodeURIComponent(text))
  const out = new Uint8Array(binary.length)
  for (let i = 0; i < binary.length; i += 1) out[i] = binary.charCodeAt(i)
  return out
}

/** Writes what is waiting to the run's file. Cheap when there is nothing, and never throws. */
export function flushLog(): void {
  if (timer) {
    clearTimeout(timer)
    timer = null
  }
  const file = files.current
  if (!file || queue.length === 0) return
  let text = queue.join('')
  queue = []
  try {
    if (written >= FILE_LIMIT) return
    if (written + text.length >= FILE_LIMIT) text += '\n--- this run\'s log file is full; later lines are only in the log screen ---\n'
    const handle = file.open()
    handle.offset = handle.size ?? 0
    handle.writeBytes(utf8(text))
    handle.close()
    written += text.length
  } catch {
    // Disk full or the file gone: the log screen still has the entries.
    files.current = null
  }
}

function scheduleFlush(level: LogEntry['level']): void {
  // An error may be the last thing this run says.
  if (level === 'error') return flushLog()
  if (!timer) timer = setTimeout(flushLog, FLUSH_MS)
}

/** Sets up the run's file, moving the last run's aside. Nothing on the web, which has no files to keep. */
function openFiles(): void {
  if (Platform.OS === 'web') return
  try {
    const dir = new Directory(Paths.document, 'dev-logs')
    if (!dir.exists) dir.create({ intermediates: true })
    const current = new File(dir, 'current.log')
    const previous = new File(dir, 'previous.log')
    if (current.exists) {
      if (previous.exists) previous.delete()
      current.move(previous)
    }
    const fresh = new File(dir, 'current.log')
    fresh.create()
    files.dir = dir
    files.current = fresh
    files.previous = previous
  } catch {
    files.current = null
  }
}

/* --------------------------------------------------------------------- formatting */

const pad = (n: number, width = 2): string => String(n).padStart(width, '0')

/** The moment, in UTC to the millisecond: the same clock the server's logs use. */
export const clock = (at: number): string => `${new Date(at).toISOString().replace('T', ' ').slice(0, 23)}Z`

/** How long into the run, as +mm:ss.mmm. */
export function sinceStart(at: number): string {
  const ms = Math.max(0, at - bootedAt)
  return `+${pad(Math.floor(ms / 60_000))}:${pad(Math.floor((ms % 60_000) / 1000))}.${pad(ms % 1000, 3)}`
}

/** One entry as text: when, how far into the run, how serious, where from, what, and any detail under it. */
export function formatEntry(e: LogEntry): string {
  const detail = e.detail ? `\n${e.detail.split('\n').map((line) => `    ${line}`).join('\n')}` : ''
  return `${clock(e.at)} ${sinceStart(e.at)} ${e.level.toUpperCase().padEnd(5)} [${e.scope}] ${e.message}${detail}`
}

/** The entries as plain text, oldest first. */
export function entriesAsText(list: readonly LogEntry[] = entries): string {
  return list.map(formatEntry).join('\n')
}

/** What a reader of the logs needs to know about the app and the phone. */
export function deviceLines(): string[] {
  const manifest = Constants.expoConfig
  return [
    `app: ${manifest?.name ?? 'Elfegn'} ${manifest?.version ?? ''}`,
    `build: ${Constants.executionEnvironment ?? 'unknown'}${__DEV__ ? ' (development)' : ' (release)'}`,
    `platform: ${Platform.OS} ${String(Platform.Version)}`,
    `device: ${[Device.brand, Device.modelName].filter(Boolean).join(' ') || 'unknown'}${Device.osVersion ? `, OS ${Device.osVersion}` : ''}`,
    `memory: ${Device.totalMemory ? `${Math.round(Device.totalMemory / 1_048_576)} MB` : 'unknown'}`,
    `run started: ${clock(bootedAt)}`,
    `time zone: UTC${(() => {
      const offset = -new Date().getTimezoneOffset()
      return `${offset < 0 ? '-' : '+'}${pad(Math.floor(Math.abs(offset) / 60))}:${pad(Math.abs(offset) % 60)}`
    })()}`,
    'times in the log are UTC; +mm:ss.mmm is time since the run started',
  ]
}

/* -------------------------------------------------------------------- the recorder */

const push = (entry: LogEntry) => {
  entries = entries.length >= LIMIT ? [...entries.slice(1), entry] : [...entries, entry]
  queue.push(`${formatEntry(entry)}\n`)
  scheduleFlush(entry.level)
  listeners.forEach((l) => l())
}

const note = (level: LogEntry['level'], scope: string, message: string, detail?: string) =>
  push({ at: Date.now(), level, scope, message, ...(detail ? { detail } : {}) })

let installed = false

/** Start recording `log.*` calls, the phone's own events, and the errors nothing else caught. */
export function installLogCapture(): void {
  if (installed) return
  installed = true
  openFiles()
  setLogSink(push)

  note('info', 'dev', 'developer tools recording', deviceLines().join('\n'))
  note('info', 'dev', files.current ? 'log file open' : 'no log file (this run is in memory only)')

  // The app going to the background and coming back: what a connection or a timer did meanwhile
  // follows from it.
  let appState = AppState.currentState
  AppState.addEventListener('change', (next) => {
    note('info', 'app', `app ${appState} → ${next}`)
    appState = next
    if (next !== 'active') flushLog()
  })

  // The connection, as the phone reports it.
  const report = (state: Network.NetworkState, why: string) =>
    note('info', 'network', `${why}: ${state.isConnected ? 'connected' : 'not connected'}`, JSON.stringify({
      type: state.type ?? null,
      isConnected: state.isConnected ?? null,
      isInternetReachable: state.isInternetReachable ?? null,
    }))
  void Network.getNetworkStateAsync().then((state) => report(state, 'at start'), () => {})
  try {
    Network.addNetworkStateListener((state) => report(state, 'changed'))
  } catch {
    // Not every platform can listen.
  }

  // Errors that escape every screen: they end up on the red screen in development and nowhere
  // at all in a release build, which is exactly when they are wanted.
  const utils = (globalThis as { ErrorUtils?: {
    getGlobalHandler(): (error: unknown, fatal?: boolean) => void
    setGlobalHandler(handler: (error: unknown, fatal?: boolean) => void): void
  } }).ErrorUtils
  if (utils) {
    const previous = utils.getGlobalHandler()
    utils.setGlobalHandler((error, fatal) => {
      note(
        'error',
        'crash',
        `${fatal ? 'fatal: ' : ''}${error instanceof Error ? error.message : String(error)}`,
        error instanceof Error && error.stack ? error.stack.slice(0, 4000) : undefined,
      )
      previous(error, fatal)
    })
  }

  /*
   * What libraries say on the console. In a release build these only reach the system log, which a
   * member cannot read. (In development `log.*` also prints to the console, and would be recorded
   * twice, so development leaves the console alone.)
   */
  if (!__DEV__) {
    for (const level of ['warn', 'error'] as const) {
      const original = console[level].bind(console)
      console[level] = (...args: unknown[]) => {
        original(...args)
        note(level, 'console', args.map((a) => (typeof a === 'string' ? a : a instanceof Error ? a.message : safe(a))).join(' ').slice(0, 1500))
      }
    }
  }

  // A promise that failed and that nothing was waiting on. Hermes can say so; elsewhere it is silent.
  try {
    const hermes = (globalThis as { HermesInternal?: { enablePromiseRejectionTracker?: (options: object) => void } }).HermesInternal
    if (!__DEV__ && hermes?.enablePromiseRejectionTracker) {
      hermes.enablePromiseRejectionTracker({
        allRejections: true,
        onUnhandled: (_id: number, error: unknown) =>
          note('warn', 'promise', `unhandled rejection: ${error instanceof Error ? error.message : safe(error)}`,
            error instanceof Error && error.stack ? error.stack.slice(0, 3000) : undefined),
      })
    }
  } catch {
    // Nothing to track with.
  }
}

const safe = (value: unknown): string => {
  try {
    return typeof value === 'string' ? value : JSON.stringify(value)
  } catch {
    return String(value)
  }
}

/* ----------------------------------------------------------------------- reading */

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

/** Whether a file of the run before this one exists to be shared. */
export const hasPreviousRun = (): boolean => files.previous?.exists === true

/**
 * A run's whole log as text: the file when there is one, so it starts at the first line and has the lines
 * the log screen has long since dropped; the entries in memory when there is not.
 */
export async function readRun(which: 'current' | 'previous'): Promise<string> {
  if (which === 'current') flushLog()
  const file = which === 'current' ? files.current : files.previous
  try {
    if (file?.exists) return await file.text()
  } catch {
    // Fall through to what is in memory.
  }
  return which === 'current' ? `${entriesAsText()}\n` : ''
}
