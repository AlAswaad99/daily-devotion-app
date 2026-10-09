/**
 * Colour themes.
 *
 * The app is drawn in one family — olive — and a theme is that family turned to another hue, not
 * a second design. Every colour in the olive band (the paper, the ink, the lime accent, their
 * tints) is rotated to the palette's hue, and **brightness is held constant**: each colour keeps
 * the WCAG relative luminance it has in olive. That is the point of doing it this way — every
 * contrast the design was checked against, text on paper, accent on ink, a chip on a card, comes
 * out the same in every palette, so a theme cannot make something unreadable.
 *
 * Colours outside the band do not move: the amber of the streak and the reminder, the red of the
 * mascot, the warning and missed-day oranges, the four skies, and white and black.
 */

/** The hue the whole design is drawn in. */
const BASE_HUE = 80
/** Which hues count as "olive": yellow-green to green. */
const BAND = { from: 55, to: 125 } as const
/** Below this saturation a colour is a neutral that happens to have a cast, and is left alone. */
const MIN_SATURATION = 0.08

export interface PaletteSpec {
  id: string
  /** Where the family is turned to. */
  hue: number
  /** Scales saturation; below 1 is a quieter theme. */
  saturation: number
}

export const PALETTES = [
  { id: 'olive', hue: BASE_HUE, saturation: 1 },
  { id: 'ocean', hue: 205, saturation: 1 },
  { id: 'teal', hue: 168, saturation: 1 },
  { id: 'plum', hue: 285, saturation: 0.95 },
  { id: 'rose', hue: 340, saturation: 1 },
  { id: 'clay', hue: 24, saturation: 1 },
  { id: 'graphite', hue: 215, saturation: 0.2 },
] as const satisfies readonly PaletteSpec[]

export type PaletteId = (typeof PALETTES)[number]['id']
export const DEFAULT_PALETTE: PaletteId = 'olive'

export const isPaletteId = (value: unknown): value is PaletteId =>
  PALETTES.some((p) => p.id === value)

export const paletteSpec = (id: PaletteId): PaletteSpec =>
  PALETTES.find((p) => p.id === id) ?? PALETTES[0]

/* ----------------------------------------------------------------- colour maths ---- */

interface Rgba {
  r: number
  g: number
  b: number
  a: number
  /** How it was written, so it is written back the same way. */
  form: 'hex' | 'rgba'
}

function parse(value: string): Rgba | null {
  const hex = /^#([0-9a-f]{6})$/i.exec(value.trim())
  if (hex) {
    const n = hex[1]!
    return {
      r: parseInt(n.slice(0, 2), 16),
      g: parseInt(n.slice(2, 4), 16),
      b: parseInt(n.slice(4, 6), 16),
      a: 1,
      form: 'hex',
    }
  }
  const rgba = /^rgba?\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)\s*(?:,\s*([\d.]+)\s*)?\)$/i.exec(value.trim())
  if (rgba) {
    return {
      r: Number(rgba[1]),
      g: Number(rgba[2]),
      b: Number(rgba[3]),
      a: rgba[4] === undefined ? 1 : Number(rgba[4]),
      form: 'rgba',
    }
  }
  return null
}

function format({ r, g, b, a, form }: Rgba): string {
  const c = (n: number) => Math.max(0, Math.min(255, Math.round(n)))
  if (form === 'hex') {
    return '#' + [r, g, b].map((n) => c(n).toString(16).padStart(2, '0')).join('')
  }
  return `rgba(${c(r)},${c(g)},${c(b)},${a})`
}

/** WCAG relative luminance, 0–1. */
export function luminance(r: number, g: number, b: number): number {
  const lin = (v: number) => {
    const s = v / 255
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4
  }
  return 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b)
}

/** WCAG contrast ratio between two colours (hex or rgba; alpha is ignored). */
export function contrast(a: string, b: string): number {
  const pa = parse(a)
  const pb = parse(b)
  if (!pa || !pb) throw new Error(`not a colour: ${a} / ${b}`)
  const la = luminance(pa.r, pa.g, pa.b)
  const lb = luminance(pb.r, pb.g, pb.b)
  return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05)
}

function rgbToHsl(r: number, g: number, b: number): [number, number, number] {
  const rn = r / 255
  const gn = g / 255
  const bn = b / 255
  const max = Math.max(rn, gn, bn)
  const min = Math.min(rn, gn, bn)
  const l = (max + min) / 2
  if (max === min) return [0, 0, l]
  const d = max - min
  const s = l > 0.5 ? d / (2 - max - min) : d / (max + min)
  let h: number
  if (max === rn) h = (gn - bn) / d + (gn < bn ? 6 : 0)
  else if (max === gn) h = (bn - rn) / d + 2
  else h = (rn - gn) / d + 4
  return [h * 60, s, l]
}

function hslToRgb(h: number, s: number, l: number): [number, number, number] {
  const hn = (((h % 360) + 360) % 360) / 360
  if (s === 0) return [l * 255, l * 255, l * 255]
  const q = l < 0.5 ? l * (1 + s) : l + s - l * s
  const p = 2 * l - q
  const channel = (t: number) => {
    let x = t
    if (x < 0) x += 1
    if (x > 1) x -= 1
    if (x < 1 / 6) return p + (q - p) * 6 * x
    if (x < 1 / 2) return q
    if (x < 2 / 3) return p + (q - p) * (2 / 3 - x) * 6
    return p
  }
  return [channel(hn + 1 / 3) * 255, channel(hn) * 255, channel(hn - 1 / 3) * 255]
}

/**
 * The colour at hue `h` and saturation `s` whose luminance is as near `target` as it can be.
 * Luminance rises with HSL lightness at a fixed hue and saturation, so a bisection finds it.
 */
function atLuminance(h: number, s: number, target: number): [number, number, number] {
  let lo = 0
  let hi = 1
  let best = hslToRgb(h, s, 0.5)
  for (let i = 0; i < 24; i++) {
    const mid = (lo + hi) / 2
    best = hslToRgb(h, s, mid)
    if (luminance(...best) < target) lo = mid
    else hi = mid
  }
  return best
}

/**
 * Turns one colour to a palette. Colours that are not in the olive band are returned as written,
 * and so is anything for the olive palette itself.
 */
export function recolor(value: string, palette: PaletteSpec): string {
  if (palette.hue === BASE_HUE && palette.saturation === 1) return value
  const parsed = parse(value)
  if (!parsed) return value
  const [h, s] = rgbToHsl(parsed.r, parsed.g, parsed.b)
  if (h < BAND.from || h > BAND.to || s < MIN_SATURATION) return value

  const target = luminance(parsed.r, parsed.g, parsed.b)
  const hue = h + (palette.hue - BASE_HUE)
  const sat = Math.min(1, s * palette.saturation)
  const [r, g, b] = atLuminance(hue, sat, target)
  return format({ ...parsed, r, g, b })
}

/** A whole colour map, turned. */
export function recolorMap<T extends Record<string, string>>(map: T, palette: PaletteSpec): T {
  const out: Record<string, string> = {}
  for (const [key, value] of Object.entries(map)) out[key] = recolor(value, palette)
  return out as T
}
