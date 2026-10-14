import { describe, expect, it } from 'vitest'
import {
  isBlank, isRichText, plainToHtml, snippet, toEditorHtml, toPlain,
} from '../src/lib/rich-text'

describe('telling stored rich text from an old plain reflection', () => {
  it('recognises what the editor writes', () => {
    expect(isRichText('<p>Hello</p>')).toBe(true)
    expect(isRichText('<ul><li>One</li></ul>')).toBe(true)
    expect(isRichText('  <h2>Title</h2>')).toBe(true)
  })

  it('leaves plain text alone, even when it mentions a tag', () => {
    expect(isRichText('Hello there')).toBe(false)
    expect(isRichText('I wrote <b> by mistake')).toBe(false)
    expect(isRichText('')).toBe(false)
  })
})

describe('plain text from a body', () => {
  it('returns an old reflection unchanged', () => {
    expect(toPlain('Lord, teach me\nto wait.')).toBe('Lord, teach me\nto wait.')
  })

  it('flattens paragraphs and styling', () => {
    expect(toPlain('<p>Grace <b>and</b> <i>peace</i></p><p>Amen</p>')).toBe('Grace and peace\nAmen')
  })

  it('keeps list markers, numbering each ordered list from one', () => {
    expect(toPlain('<ul><li>Faith</li><li>Hope</li></ul>')).toBe('• Faith\n• Hope')
    expect(toPlain('<ol><li>Read</li><li>Pray</li></ol><ol><li>Again</li></ol>')).toBe(
      '1. Read\n2. Pray\n\n1. Again',
    )
  })

  it('decodes entities', () => {
    expect(toPlain('<p>Tom &amp; Jerry &lt;3</p>')).toBe('Tom & Jerry <3')
  })

  it('reads nothing from nothing', () => {
    expect(toPlain(null)).toBe('')
    expect(toPlain(undefined)).toBe('')
    expect(toPlain('')).toBe('')
  })
})

describe('a body with nothing in it', () => {
  it('is blank however much markup is left behind', () => {
    expect(isBlank('')).toBe(true)
    expect(isBlank('   \n ')).toBe(true)
    expect(isBlank('<p><br></p>')).toBe(true)
    expect(isBlank('<ul><li><br></li></ul>')).toBe(true)
  })

  it('is not blank with a single word', () => {
    expect(isBlank('<p>Amen</p>')).toBe(false)
    expect(isBlank('Amen')).toBe(false)
  })
})

describe('opening a stored body in the editor', () => {
  it('makes a paragraph of each line of plain text, escaped', () => {
    expect(plainToHtml('One\n\nTwo & <three>')).toBe(
      '<p>One</p><p><br></p><p>Two &amp; &lt;three&gt;</p>',
    )
  })

  it('passes rich text through and converts plain text', () => {
    expect(toEditorHtml('<p>Hi</p>')).toBe('<p>Hi</p>')
    expect(toEditorHtml('Hi')).toBe('<p>Hi</p>')
    expect(toEditorHtml('')).toBe('')
    expect(toEditorHtml(null)).toBe('')
  })
})

describe('a one-line preview', () => {
  it('joins lines and cuts a long body', () => {
    expect(snippet('<p>First</p><p>Second</p>')).toBe('First · Second')
    expect(snippet('x'.repeat(200), 20)).toBe(`${'x'.repeat(19)}…`)
  })
})
