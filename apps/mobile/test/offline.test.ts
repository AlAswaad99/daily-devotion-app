import { describe, expect, it } from 'vitest'
import { countsAgainstItem, isNetworkFailure, isServerRefusal, serial, settle, timeoutSignal, withPending } from '../src/lib/offline'

describe('a pending patch', () => {
  it('is laid over the server row, so a stale answer cannot undo an edit', () => {
    const server = { ui_language: 'en', reader_language: 'en', display_name: 'Danny' }
    expect(withPending(server, { ui_language: 'am' })).toEqual({
      ui_language: 'am',
      reader_language: 'en',
      display_name: 'Danny',
    })
    expect(withPending(server, null)).toBe(server)
  })

  it('is cleared only by what was actually delivered', () => {
    expect(settle({ a: 1, b: 2 }, { a: 1, b: 2 })).toBeNull()
    expect(settle({ a: 1, b: 2 }, { a: 1 })).toEqual({ b: 2 })
  })

  it('keeps a field that was changed again while the request was in flight', () => {
    // Sent "am", then the member picked "en" before the answer came back.
    expect(settle({ reader_language: 'en' }, { reader_language: 'am' })).toEqual({
      reader_language: 'en',
    })
  })

  it('compares values, not references', () => {
    expect(settle({ window: { at: '08:00', min: 30 } }, { window: { at: '08:00', min: 30 } })).toBeNull()
  })
})

describe('what counts as the server saying no', () => {
  it('is a constraint, a bad value or a refused statement', () => {
    expect(isServerRefusal({ code: '23514', message: 'check violation' })).toBe(true)
    expect(isServerRefusal({ code: '22P02', message: 'invalid input' })).toBe(true)
    expect(isServerRefusal({ code: '42501', message: 'permission denied' })).toBe(true)
  })

  it('is not a dead connection, a timeout or an expired session — those are retried', () => {
    expect(isServerRefusal({ message: 'TypeError: Network request failed' })).toBe(false)
    expect(isServerRefusal({ code: '', message: 'AbortError' })).toBe(false)
    expect(isServerRefusal({ code: 'PGRST301', message: 'JWT expired' })).toBe(false)
    expect(isServerRefusal({ code: '57014', message: 'statement timeout' })).toBe(false)
    expect(isServerRefusal(null)).toBe(false)
  })
})

describe('the request timeout', () => {
  it('aborts after the time given, and not after it is cleared', async () => {
    const fired = timeoutSignal(10)
    await new Promise((resolve) => setTimeout(resolve, 30))
    expect(fired.signal.aborted).toBe(true)

    const cleared = timeoutSignal(10)
    cleared.clear()
    await new Promise((resolve) => setTimeout(resolve, 30))
    expect(cleared.signal.aborted).toBe(false)
  })
})

describe('serial', () => {
  it('runs tasks in the order they were queued, one at a time', async () => {
    const run = serial()
    const order: string[] = []
    const a = run(async () => {
      await new Promise((resolve) => setTimeout(resolve, 20))
      order.push('a')
    })
    const b = run(async () => {
      order.push('b')
    })
    await Promise.all([a, b])
    expect(order).toEqual(['a', 'b'])
  })

  it('keeps going after a task fails', async () => {
    const run = serial()
    await expect(run(async () => Promise.reject(new Error('no')))).rejects.toThrow('no')
    await expect(run(async () => 'still works')).resolves.toBe('still works')
  })
})

describe('telling the connection failing from the server answering', () => {
  it('knows a request that never arrived', () => {
    expect(isNetworkFailure({ message: 'Network request failed' })).toBe(true)
    expect(isNetworkFailure({ message: 'Failed to fetch' })).toBe(true)
    expect(isNetworkFailure({ name: 'AuthRetryableFetchError', message: 'x', status: 0 })).toBe(true)
    expect(isNetworkFailure({ name: 'AbortError', message: 'Aborted' })).toBe(true)
  })

  it('does not mistake an answer for a missing connection', () => {
    expect(isNetworkFailure({ code: '22023', message: 'join code expired' })).toBe(false)
    expect(isNetworkFailure({ name: 'AuthApiError', status: 403, message: 'Token has expired or is invalid' })).toBe(false)
    expect(isNetworkFailure(null)).toBe(false)
  })
})

describe('which failures count against queued items', () => {
  it('ignores a request that never arrived', () => {
    expect(countsAgainstItem({ message: 'Network request failed' })).toBe(false)
    expect(countsAgainstItem({ message: 'timeout', code: '' })).toBe(false)
    expect(countsAgainstItem(null)).toBe(false)
  })

  it('ignores an expired session and a server that has not had the migration', () => {
    expect(countsAgainstItem({ code: 'PGRST301', message: 'JWT expired' })).toBe(false)
    expect(countsAgainstItem({ code: 'PGRST202', message: 'could not find the function' })).toBe(false)
  })

  it('counts the server answering with an error', () => {
    expect(countsAgainstItem({ code: '23514', message: 'check violation' })).toBe(true)
    expect(countsAgainstItem({ code: 'P0001', message: 'raised' })).toBe(true)
    expect(countsAgainstItem({ code: 'XX000', message: 'internal error' })).toBe(true)
  })
})
