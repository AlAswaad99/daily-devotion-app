import type { Language, PartOfDay } from '@abide/domain'
import { GREETINGS } from './i18n'
import { seededIndex } from './seeded'

/**
 * The greeting above the date on Today: the built-in phrases, and the ones a ministry has added.
 *
 * Two kinds of added greeting. A *pool* greeting has no dates and joins the built-in phrases for
 * its part of the day and language. A *seasonal* greeting has a run of dates; while any is in
 * effect for the member's language (and part of the day, when it names one) the pick is drawn from
 * the seasonal ones alone, so that a season is actually seen rather than lost among eight others.
 * The pick is seeded on the date, so it stays the same all day.
 *
 * `{name}` is where the member's name goes. A phrase without it is shown as it is and the name
 * follows, as it always has for the built-in ones; a member with no name loses the placeholder
 * and the punctuation around it.
 */
export interface CustomGreeting {
  id: string
  language: Language
  /** `null` is any part of the day. */
  part: PartOfDay | null
  body: string
  /** Both set for a seasonal greeting, both `null` for a pool one. Inclusive, `YYYY-MM-DD`. */
  starts_on: string | null
  ends_on: string | null
}

export const isSeasonal = (g: CustomGreeting): boolean => g.starts_on !== null && g.ends_on !== null

/** Whether a seasonal greeting is in effect on a ministry date. Both ends are inclusive. */
export const inSeason = (g: CustomGreeting, today: string): boolean =>
  g.starts_on !== null && g.ends_on !== null && g.starts_on <= today && today <= g.ends_on

const hasName = (text: string): boolean => /\{name\}/i.test(text)

/** A greeting with the member's name in it, or the placeholder tidied away when there is none. */
export function applyName(text: string, name: string, language: Language): string {
  const separator = language === 'am' ? '፣ ' : ', '
  const trimmed = name.trim()

  if (!hasName(text)) return trimmed === '' ? text : `${text}${separator}${trimmed}`
  if (trimmed !== '') return text.replace(/\{name\}/gi, trimmed)

  return text
    .replace(/^\s*\{name\}\s*[,፣]?\s*/i, '')
    .replace(/\s*[,፣]?\s*\{name\}/gi, '')
    .replace(/\s+([!?.።፡])/g, '$1')
    .replace(/\s{2,}/g, ' ')
    .trim()
}

/** Every phrase the day's pick may come from, built-in ones first. */
function poolFor(
  part: PartOfDay,
  language: Language,
  custom: readonly CustomGreeting[],
  today: string,
): string[] {
  const fits = (g: CustomGreeting) =>
    g.language === language && (g.part === null || g.part === part)

  const seasonal = custom.filter((g) => fits(g) && inSeason(g, today))
  if (seasonal.length > 0) return seasonal.map((g) => g.body)

  const pool = custom.filter((g) => fits(g) && !isSeasonal(g)).map((g) => g.body)
  return [...GREETINGS[language][part], ...pool]
}

export function resolveGreeting(input: {
  part: PartOfDay
  language: Language
  /** The ministry date, `YYYY-MM-DD`: both what decides the season and what seeds the pick. */
  today: string
  name: string
  custom?: readonly CustomGreeting[]
}): string {
  const { part, language, today, name, custom = [] } = input
  const texts = poolFor(part, language, custom, today)
  const picked = texts[seededIndex(`g:${today}`, texts.length)] ?? GREETINGS[language][part][0]!
  // The built-in English phrases are set in capitals, as the kicker is; added ones match.
  const text = language === 'en' ? picked.toLocaleUpperCase() : picked
  return applyName(text, name, language)
}
