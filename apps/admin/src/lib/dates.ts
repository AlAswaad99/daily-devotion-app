import { formatEthiopic } from '@abide/domain'

/**
 * One way to show a date everywhere: the Ethiopian date, then the Gregorian one a person
 * would say aloud — "Hidar 13, 2019 · Nov 22". Never the raw `2026-11-22`.
 */
export function prettyDate(iso: string): string {
  const greg = new Date(`${iso}T00:00:00Z`).toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    timeZone: 'UTC',
  })
  return `${formatEthiopic(iso, 'en')} · ${greg}`
}

/** Whole days from `from` to `to`, both ISO dates. */
export function daysBetween(from: string, to: string): number {
  return Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86_400_000)
}

/** "today", "tomorrow", "in 12 days", "3 days ago". */
export function relativeDay(iso: string, today: string): string {
  const n = daysBetween(today, iso)
  if (n === 0) return 'today'
  if (n === 1) return 'tomorrow'
  if (n === -1) return 'yesterday'
  return n > 0 ? `in ${n} days` : `${-n} days ago`
}
