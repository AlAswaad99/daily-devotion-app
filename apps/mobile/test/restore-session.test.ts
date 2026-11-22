import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createClient } from '@supabase/supabase-js'
import { parseStoredSession, restoreSession, storageKeyFor } from '../src/lib/restore-session'

const URL_ = 'https://abcdefgh.supabase.co'
const KEY = storageKeyFor(URL_)

const hoursAgo = (h: number) => Math.floor(Date.now() / 1000) - h * 3600

/** A session as supabase-js stores it, whose access token ran out `expiredHoursAgo` hours back. */
const stored = (expiredHoursAgo: number) => ({
  access_token: 'old.access.token',
  refresh_token: 'refresh-1',
  token_type: 'bearer',
  expires_in: 3600,
  expires_at: hoursAgo(expiredHoursAgo),
  user: { id: 'user-1', aud: 'authenticated', email: 'member@example.com' },
})

function memoryStorage(initial: Record<string, string>) {
  const data = new Map(Object.entries(initial))
  return {
    data,
    getItem: async (k: string) => data.get(k) ?? null,
    setItem: async (k: string, v: string) => void data.set(k, v),
    removeItem: async (k: string) => void data.delete(k),
  }
}

/** A client whose phone is in whatever state `fetch` says. */
function clientWith(storage: ReturnType<typeof memoryStorage>, fetch: typeof globalThis.fetch) {
  return createClient(URL_, 'anon', {
    auth: { storage, persistSession: true, autoRefreshToken: false, detectSessionInUrl: false },
    global: { fetch },
  })
}

const offline: typeof globalThis.fetch = async () => {
  throw new TypeError('Network request failed')
}
const hangs: typeof globalThis.fetch = () => new Promise(() => {})
const serverSaysNo: typeof globalThis.fetch = async () =>
  new Response(JSON.stringify({ error: 'invalid_grant', error_description: 'Invalid Refresh Token' }), {
    status: 400,
    headers: { 'Content-Type': 'application/json' },
  })
const renews: typeof globalThis.fetch = async () =>
  new Response(
    JSON.stringify({
      access_token: 'new.access.token',
      refresh_token: 'refresh-2',
      token_type: 'bearer',
      expires_in: 3600,
      expires_at: Math.floor(Date.now() / 1000) + 3600,
      user: { id: 'user-1', aud: 'authenticated', email: 'member@example.com' },
    }),
    { status: 200, headers: { 'Content-Type': 'application/json' } },
  )

/*
 * supabase-js retries a renewal that cannot reach the server, with growing pauses, for about half a
 * minute before it gives up — which is why the app sat on its loading state before the sign-in screen
 * appeared. The clock is faked so the test need not wait that long.
 */
beforeEach(() => vi.useFakeTimers())
afterEach(() => vi.useRealTimers())

/** Lets `ms` of (fake) time pass while `promise` is pending, and returns what it settled to. */
async function after<T>(promise: Promise<T>, ms: number): Promise<T> {
  await vi.advanceTimersByTimeAsync(ms)
  return promise
}

describe('the cause: supabase-js answers "no session" for an expired one it cannot renew', () => {
  it('returns no session offline, though the session is still stored', async () => {
    const storage = memoryStorage({ [KEY]: JSON.stringify(stored(20)) })
    const client = clientWith(storage, offline)

    const { data, error } = await after(client.auth.getSession(), 40_000)

    expect(data.session).toBeNull()
    expect(error).not.toBeNull()
    // Untouched: it would renew with a signal. Only the answer was wrong.
    expect(storage.data.has(KEY)).toBe(true)
  })

  it('still has the session while the access token is valid', async () => {
    const storage = memoryStorage({ [KEY]: JSON.stringify({ ...stored(0), expires_at: hoursAgo(-1) }) })
    const client = clientWith(storage, offline)
    expect((await client.auth.getSession()).data.session?.user.id).toBe('user-1')
  })
})

describe('restoring the session', () => {
  const read = (storage: ReturnType<typeof memoryStorage>) => () => storage.getItem(KEY)

  it('keeps the member signed in when the phone is offline the next morning', async () => {
    const storage = memoryStorage({ [KEY]: JSON.stringify(stored(20)) })
    const client = clientWith(storage, offline)

    // Six seconds of waiting for the server, not half a minute.
    const restored = await after(restoreSession(client.auth, read(storage)), 7000)

    expect(restored.session?.user.id).toBe('user-1')
    expect(restored.unverified).toBe(true)
  })

  it('keeps them signed in when the connection hangs instead of failing', async () => {
    const storage = memoryStorage({ [KEY]: JSON.stringify(stored(20)) })
    const client = clientWith(storage, hangs)

    const restored = await after(restoreSession(client.auth, read(storage), 50), 100)

    expect(restored.session?.user.id).toBe('user-1')
    expect(restored.unverified).toBe(true)
  })

  it('signs them out when the server refuses the session, and the library has cleared it', async () => {
    const storage = memoryStorage({ [KEY]: JSON.stringify(stored(20)) })
    const client = clientWith(storage, serverSaysNo)

    const restored = await after(restoreSession(client.auth, read(storage)), 100)

    expect(restored).toEqual({ session: null, unverified: false })
    expect(storage.data.has(KEY)).toBe(false)
  })

  it('uses the renewed session when there is a connection', async () => {
    const storage = memoryStorage({ [KEY]: JSON.stringify(stored(20)) })
    const client = clientWith(storage, renews)

    const restored = await after(restoreSession(client.auth, read(storage)), 100)

    expect(restored.session?.access_token).toBe('new.access.token')
    expect(restored.unverified).toBe(false)
  })

  it('renews itself once there is a connection again', async () => {
    const storage = memoryStorage({ [KEY]: JSON.stringify(stored(20)) })
    let connected = false
    const client = clientWith(storage, (...args) => (connected ? renews(...args) : offline(...args)))

    const restored = await after(restoreSession(client.auth, read(storage)), 7000)
    expect(restored.unverified).toBe(true)

    // Data is switched on. The library pauses briefly after a failed renewal; once the pause is
    // over the session renews by itself, and nothing the phone held was lost meanwhile.
    connected = true
    await vi.advanceTimersByTimeAsync(120_000)
    expect((await client.auth.getSession()).data.session?.access_token).toBe('new.access.token')
  })

  it('is signed out with nothing stored', async () => {
    const storage = memoryStorage({})
    const client = clientWith(storage, offline)
    expect(await after(restoreSession(client.auth, read(storage)), 100)).toEqual({ session: null, unverified: false })
  })
})

describe('reading what is stored', () => {
  it('finds supabase-js\'s own key', () => {
    const client = clientWith(memoryStorage({}), offline)
    expect((client.auth as unknown as { storageKey: string }).storageKey).toBe(KEY)
  })

  it('takes only a real session', () => {
    expect(parseStoredSession(JSON.stringify(stored(1)))?.user.id).toBe('user-1')
    expect(parseStoredSession(null)).toBeNull()
    expect(parseStoredSession('not json')).toBeNull()
    expect(parseStoredSession(JSON.stringify({ access_token: 'x' }))).toBeNull()
  })
})
