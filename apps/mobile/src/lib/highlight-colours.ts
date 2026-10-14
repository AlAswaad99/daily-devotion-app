/**
 * The five colours a verse can be highlighted in.
 *
 * Yellow is the first and the default: every highlight made before there were colours is yellow,
 * and so is one whose colour is missing or unknown, which keeps a mark from being lost to a value
 * a newer phone invented. The washes are drawn translucent so the verse stays legible on any
 * theme, light or dark.
 */
export const HIGHLIGHT_COLOURS = ['yellow', 'green', 'blue', 'pink', 'purple'] as const

export type HighlightColour = (typeof HIGHLIGHT_COLOURS)[number]

export const DEFAULT_HIGHLIGHT: HighlightColour = 'yellow'

export const isHighlightColour = (value: unknown): value is HighlightColour =>
  typeof value === 'string' && (HIGHLIGHT_COLOURS as readonly string[]).includes(value)

/** What is stored or received, as a colour: anything not one of the five is yellow. */
export const asHighlightColour = (value: unknown): HighlightColour =>
  isHighlightColour(value) ? value : DEFAULT_HIGHLIGHT

/** The wash over a highlighted verse. */
export const HIGHLIGHT_WASH: Record<HighlightColour, string> = {
  yellow: 'rgba(246,188,69,.30)',
  green: 'rgba(110,178,92,.28)',
  blue: 'rgba(96,150,222,.28)',
  pink: 'rgba(232,116,160,.28)',
  purple: 'rgba(158,120,214,.28)',
}

/** The solid dot in the picker. */
export const HIGHLIGHT_DOT: Record<HighlightColour, string> = {
  yellow: '#F6BC45',
  green: '#6EB25C',
  blue: '#6096DE',
  pink: '#E874A0',
  purple: '#9E78D6',
}

/**
 * The colour a set of verses is highlighted in, if they all share one — what the picker marks as
 * chosen. `null` when they differ or none is highlighted.
 */
export function sharedColour(
  verses: readonly number[],
  colours: ReadonlyMap<number, HighlightColour>,
): HighlightColour | null {
  if (verses.length === 0) return null
  const first = colours.get(verses[0]!)
  if (first === undefined) return null
  return verses.every((v) => colours.get(v) === first) ? first : null
}
