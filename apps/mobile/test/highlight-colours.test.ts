import { describe, expect, it } from 'vitest'
import {
  HIGHLIGHT_COLOURS, HIGHLIGHT_DOT, HIGHLIGHT_WASH, asHighlightColour, sharedColour,
  type HighlightColour,
} from '../src/lib/highlight-colours'

describe('highlight colours', () => {
  it('are five, yellow first', () => {
    expect(HIGHLIGHT_COLOURS).toHaveLength(5)
    expect(HIGHLIGHT_COLOURS[0]).toBe('yellow')
  })

  it('each have a wash and a dot', () => {
    for (const c of HIGHLIGHT_COLOURS) {
      expect(HIGHLIGHT_WASH[c]).toMatch(/^rgba\(/)
      expect(HIGHLIGHT_DOT[c]).toMatch(/^#[0-9A-F]{6}$/)
    }
  })

  it('turn anything unknown into yellow, so no mark is lost to it', () => {
    expect(asHighlightColour('blue')).toBe('blue')
    expect(asHighlightColour('chartreuse')).toBe('yellow')
    expect(asHighlightColour(null)).toBe('yellow')
    expect(asHighlightColour(undefined)).toBe('yellow')
    expect(asHighlightColour(3)).toBe('yellow')
  })
})

describe('the colour a selection shares', () => {
  const colours = new Map<number, HighlightColour>([[1, 'pink'], [2, 'pink'], [3, 'blue']])

  it('is the colour when every verse has it', () => {
    expect(sharedColour([1, 2], colours)).toBe('pink')
  })

  it('is nothing when they differ, when one is plain, or when none is chosen', () => {
    expect(sharedColour([1, 3], colours)).toBeNull()
    expect(sharedColour([2, 4], colours)).toBeNull()
    expect(sharedColour([], colours)).toBeNull()
  })
})
