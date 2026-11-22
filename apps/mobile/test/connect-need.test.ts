import { describe, expect, it } from 'vitest'
import { connectNeed, SESSION_STALE_AFTER_DAYS, type ConnectInputs } from '../src/lib/connect-need'
import { daysPastExpiry, lapsedSession, parseLapsed } from '../src/lib/lapsed-session'
import { sendingBlocked, setSendingBlocked } from '../src/sync/send-gate'

const fine: ConnectInputs = { lapsed: false, unverified: false, daysPastExpiry: 0, unsyncedDays: 0, contentDays: 120 }

describe('when the phone asks to connect', () => {
  it('stays quiet when nothing needs the server', () => {
    expect(connectNeed(fine)).toBeNull()
  })

  it('stays quiet for a sign-in the phone has not been able to renew for less than four days', () => {
    expect(connectNeed({ ...fine, unverified: true, daysPastExpiry: SESSION_STALE_AFTER_DAYS - 1 })).toBeNull()
  })

  it('asks when the stored sign-in has gone unrenewed for four days', () => {
    expect(connectNeed({ ...fine, unverified: true, daysPastExpiry: SESSION_STALE_AFTER_DAYS })).toEqual({
      kind: 'connect',
      reasons: ['session'],
    })
  })

  it('does not ask about a sign-in the server has checked, however old its token', () => {
    expect(connectNeed({ ...fine, unverified: false, daysPastExpiry: 30 })).toBeNull()
  })

  it('asks when changes have waited four days, and not at three', () => {
    expect(connectNeed({ ...fine, unsyncedDays: 3 })).toBeNull()
    expect(connectNeed({ ...fine, unsyncedDays: 4 })).toEqual({ kind: 'connect', reasons: ['unsent'] })
  })

  it('asks when the study never downloaded, but not when it is simply not known', () => {
    expect(connectNeed({ ...fine, contentDays: 0 })).toEqual({ kind: 'connect', reasons: ['empty'] })
    expect(connectNeed({ ...fine, contentDays: null })).toBeNull()
  })

  it('lists every reason that applies, in a steady order', () => {
    expect(
      connectNeed({ lapsed: false, unverified: true, daysPastExpiry: 5, unsyncedDays: 9, contentDays: 0 }),
    ).toEqual({ kind: 'connect', reasons: ['session', 'unsent', 'empty'] })
  })

  it('asks to sign in again when the server ended the sign-in, whatever else is true', () => {
    expect(connectNeed({ ...fine, lapsed: true, unsyncedDays: 9, contentDays: 0 })).toEqual({ kind: 'signin' })
  })
})

describe('a sign-in the server has ended', () => {
  it('is kept as who the member was, with no tokens to reach the server with', () => {
    const lapsed = parseLapsed(JSON.stringify({ id: 'user-1', email: 'a@b.c', since: '2026-10-30T00:00:00Z' }))!
    const session = lapsedSession(lapsed)
    expect(session.user.id).toBe('user-1')
    expect(session.user.email).toBe('a@b.c')
    expect(session.access_token).toBe('')
    expect(session.refresh_token).toBe('')
  })

  it('is read back only from a real marker', () => {
    expect(parseLapsed(null)).toBeNull()
    expect(parseLapsed('nonsense')).toBeNull()
    expect(parseLapsed(JSON.stringify({ email: 'a@b.c' }))).toBeNull()
    expect(parseLapsed(JSON.stringify({ id: 'u' }))).toEqual({ id: 'u', email: null, since: '' })
  })

  it('holds back everything that would be sent', () => {
    expect(sendingBlocked()).toBe(false)
    setSendingBlocked(true)
    expect(sendingBlocked()).toBe(true)
    setSendingBlocked(false)
  })
})

describe('how long a sign-in has gone unrenewed', () => {
  const now = Date.UTC(2026, 9, 30) // 30 October 2026
  const at = (daysAgo: number) => ({ expires_at: now / 1000 - daysAgo * 86_400 })

  it('counts whole days past the end of the token', () => {
    expect(daysPastExpiry(at(0), now)).toBe(0)
    expect(daysPastExpiry(at(1.5), now)).toBe(1)
    expect(daysPastExpiry(at(2), now)).toBe(2)
  })

  it('is zero while the token is good, or when there is nothing to go on', () => {
    expect(daysPastExpiry(at(-3), now)).toBe(0)
    expect(daysPastExpiry(null, now)).toBe(0)
    expect(daysPastExpiry({ expires_at: undefined }, now)).toBe(0)
  })
})
