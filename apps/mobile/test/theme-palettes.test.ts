import { afterEach, describe, expect, it } from 'vitest'
import {
  DEFAULT_PALETTE, PALETTES, contrast, isPaletteId, luminance, paletteSpec, recolor,
} from '../src/lib/theme-palettes'
import { setActivePalette, setActiveScheme, theme, tint, type ColorScheme } from '../src/lib/theme'

const OLIVE = paletteSpec('olive')

/** Every token of a palette and scheme, by name. */
function colours(palette: (typeof PALETTES)[number]['id'], scheme: ColorScheme): Record<string, string> {
  setActivePalette(palette)
  setActiveScheme(scheme)
  return Object.fromEntries(
    TOKEN_NAMES.map((name) => [name, (theme.color as unknown as Record<string, string>)[name]!]),
  )
}

const TOKEN_NAMES = [
  'bg', 'bgDeep', 'surface', 'field', 'panel', 'line', 'ink', 'inkDeep', 'inkDeeper', 'inkDarkest',
  'inkBody', 'inkBodySoft', 'inkSecondary', 'inkMuted', 'inkFaint', 'kicker',
  'onInk', 'onInkBright', 'onInkSecondary', 'onInkMuted', 'onInkDim',
  'accent', 'accentDeep', 'accentBright', 'accentMid', 'accentPale', 'accentSoft', 'accentOnInk',
  'chipIdle', 'navIdle', 'track', 'calRead', 'calDim', 'footnote', 'inkBar', 'ctaOff', 'stepOff',
  'flame', 'flameMid', 'flameDeep', 'flamePale', 'tagBg', 'tagInk', 'danger', 'missed', 'missedSoft',
  'neutral', 'prayer', 'success', 'inputText', 'verseText', 'trackOff', 'knob', 'selected',
]

afterEach(() => {
  setActivePalette(DEFAULT_PALETTE)
  setActiveScheme('light')
})

describe('the palette list', () => {
  it('starts from olive, which is the design as drawn', () => {
    expect(DEFAULT_PALETTE).toBe('olive')
    expect(PALETTES[0].id).toBe('olive')
    expect(isPaletteId('ocean')).toBe(true)
    expect(isPaletteId('chartreuse')).toBe(false)
  })
})

describe('recolouring', () => {
  const ocean = paletteSpec('ocean')

  it('leaves the olive palette exactly as drawn', () => {
    for (const value of ['#5E7E33', '#F2F3E2', 'rgba(94,126,51,.13)', '#ffffff']) {
      expect(recolor(value, OLIVE)).toBe(value)
    }
  })

  it('moves the lime and the paper to the palette hue', () => {
    expect(recolor('#5E7E33', ocean)).not.toBe('#5E7E33')
    expect(recolor('#F2F3E2', ocean)).not.toBe('#F2F3E2')
  })

  it('does not touch the amber, the red, the skies, white or black', () => {
    for (const value of [
      '#F6BC45', '#E8843C', '#C05A16', '#FBE8B8', // the flame
      '#B4432B', '#E0764A', // danger, missed
      '#DC2B2E', '#D42327', '#C61F26', // the mascot
      '#CFE6F5', '#3A3E86', '#FFE9B0', // skies
      '#ffffff', '#000000',
    ]) {
      expect(recolor(value, ocean)).toBe(value)
    }
  })

  it('keeps the alpha of a tint and writes it back the way it was written', () => {
    expect(recolor('rgba(94,126,51,.13)', ocean)).toMatch(/^rgba\(\d+,\d+,\d+,0\.13\)$/)
    expect(recolor('#5E7E33', ocean)).toMatch(/^#[0-9a-f]{6}$/)
  })

  it('passes through anything that is not a colour it can read', () => {
    expect(recolor('transparent', ocean)).toBe('transparent')
  })
})

describe('every palette keeps the contrast the design was checked against', () => {
  /** Pairs the design leans on: [foreground, background, minimum ratio it is held to]. */
  const PAIRS: Array<[string, string]> = [
    ['ink', 'bg'], ['inkBody', 'bg'], ['inkSecondary', 'bg'], ['accent', 'bg'], ['accentDeep', 'surface'],
    ['ink', 'surface'], ['kicker', 'bg'], ['tagInk', 'bg'],
    ['onInk', 'inkDeep'], ['onInkSecondary', 'inkDeep'], ['accentBright', 'inkDeep'],
    ['accentPale', 'inkDeeper'], ['onInk', 'inkDarkest'],
  ]

  for (const scheme of ['light', 'dark'] as const) {
    const baseline = colours('olive', scheme)
    for (const spec of PALETTES) {
      it(`${spec.id}, ${scheme}`, () => {
        const mine = colours(spec.id, scheme)
        for (const [fg, bg] of PAIRS) {
          const want = contrast(baseline[fg]!, baseline[bg]!)
          const got = contrast(mine[fg]!, mine[bg]!)
          // Held constant by construction; the slack is for 8-bit rounding.
          expect(Math.abs(got - want) / want, `${fg} on ${bg}`).toBeLessThan(0.05)
        }
      })
    }
  }

  it('keeps every olive-family token at the luminance it has in olive', () => {
    for (const scheme of ['light', 'dark'] as const) {
      const baseline = colours('olive', scheme)
      for (const spec of PALETTES) {
        const mine = colours(spec.id, scheme)
        for (const name of TOKEN_NAMES) {
          if (baseline[name]!.startsWith('rgba')) continue
          const a = hex(baseline[name]!)
          const b = hex(mine[name]!)
          const ya = luminance(...a)
          const yb = luminance(...b)
          expect(Math.abs(ya - yb), `${spec.id}/${scheme}/${name}`).toBeLessThan(0.02)
        }
      }
    }
  })
})

describe('the theme', () => {
  it('follows the palette and the scheme together', () => {
    const olive = theme.color.accent
    setActivePalette('rose')
    expect(theme.color.accent).not.toBe(olive)
    const light = theme.color.bg
    setActiveScheme('dark')
    expect(theme.color.bg).not.toBe(light)
    setActivePalette('olive')
    expect(theme.color.accent).toBe('#a9c86a')
  })

  it('tints loose colours and gradients to the palette showing', () => {
    expect(tint('#A9C86A')).toBe('#A9C86A')
    setActivePalette('ocean')
    expect(tint('#A9C86A')).not.toBe('#A9C86A')
    expect(theme.gradient.cta[0]).toBe(tint('#D9E8A8'))
    // The streak's amber is the flame's, whatever the palette.
    expect(theme.color.flame).toBe('#F6BC45')
  })
})

function hex(value: string): [number, number, number] {
  return [
    parseInt(value.slice(1, 3), 16),
    parseInt(value.slice(3, 5), 16),
    parseInt(value.slice(5, 7), 16),
  ]
}
