import { daysBetween } from './dates'

/** `admin` is what the database stores for a Leader; the dashboard only ever says Leader. */
export type Role = 'user' | 'admin' | 'owner'

export const isLeaderRole = (role: Role | undefined): boolean => role === 'admin' || role === 'owner'

export function roleLabel(role: Role | undefined): string {
  if (role === 'owner') return 'Owner'
  if (role === 'admin') return 'Leader'
  return 'Member'
}

/**
 * How a member is reading, in the words a leader would use. Judged from the last day they finished,
 * not from streaks: a streak is the app's game, this is a pastoral question — "who should I check on?"
 */
export type ReadingStatus = 'regular' | 'slipping' | 'stopped' | 'new'

export const STATUS_LABEL: Record<ReadingStatus, string> = {
  regular: 'Reading regularly',
  slipping: 'Slipping',
  stopped: 'Stopped',
  new: 'New',
}

/** CSS pill classes already in the dashboard: green, amber, red-ish, neutral. */
export const STATUS_PILL: Record<ReadingStatus, string> = {
  regular: 'published',
  slipping: 'in_review',
  stopped: 'crit',
  new: 'draft',
}

const REGULAR_WITHIN_DAYS = 2
const SLIPPING_WITHIN_DAYS = 9
const NEW_WITHIN_DAYS = 7

export function readingStatus(
  lastRead: string | null,
  joinedOn: string,
  today: string,
): ReadingStatus {
  if (!lastRead) return daysBetween(joinedOn, today) <= NEW_WITHIN_DAYS ? 'new' : 'stopped'
  const ago = daysBetween(lastRead, today)
  if (ago <= REGULAR_WITHIN_DAYS) return 'regular'
  if (ago <= SLIPPING_WITHIN_DAYS) return 'slipping'
  return 'stopped'
}

/** "today", "yesterday", "3 days ago", "2 weeks ago", or "never". */
export function agoLabel(lastRead: string | null, today: string): string {
  if (!lastRead) return 'never'
  const ago = daysBetween(lastRead, today)
  if (ago <= 0) return 'today'
  if (ago === 1) return 'yesterday'
  if (ago < 14) return `${ago} days ago`
  if (ago < 60) return `${Math.round(ago / 7)} weeks ago`
  return `${Math.round(ago / 30)} months ago`
}

/** A moment as a ministry-time calendar day, for comparing against `ministry_today()`. */
export function ministryDay(iso: string): string {
  return new Date(iso).toLocaleDateString('en-CA', { timeZone: 'Africa/Addis_Ababa' })
}

/** `6 AM`, `12 PM`: the hour as a person says it. */
export function hourLabel(hour: number): string {
  const h = hour % 12 === 0 ? 12 : hour % 12
  return `${h} ${hour < 12 ? 'AM' : 'PM'}`
}

/** 95 -> `1m 35s`; under a minute is just seconds; nothing recorded is a dash. */
export function minutes(seconds: number | null): string {
  if (seconds === null || Number(seconds) <= 0) return '—'
  const total = Math.round(Number(seconds))
  if (total < 60) return `${total}s`
  return `${Math.floor(total / 60)}m ${String(total % 60).padStart(2, '0')}s`
}

export const initials = (name: string): string =>
  name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() ?? '')
    .join('')
