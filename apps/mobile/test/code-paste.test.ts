import { describe, expect, it } from 'vitest'
import { extractCode, extractJoinCode, extractNumericCode } from '../src/lib/code-paste'

describe('a numeric sign-in code on the clipboard', () => {
  it('is found alone, in a sentence, or split by a space or hyphen', () => {
    expect(extractNumericCode('482913')).toBe('482913')
    expect(extractNumericCode('🔐 Your Temuagn sign-in code\n\n482913')).toBe('482913')
    expect(extractNumericCode('482 913')).toBe('482913')
    expect(extractNumericCode('482-913')).toBe('482913')
  })

  it('is not found in a phone number, a long number, or nothing', () => {
    expect(extractNumericCode('+251911234567')).toBeNull()
    expect(extractNumericCode('call 0911234567 now')).toBeNull()
    expect(extractNumericCode('12345')).toBeNull()
    expect(extractNumericCode('1234567')).toBeNull()
    expect(extractNumericCode('')).toBeNull()
    expect(extractNumericCode(null)).toBeNull()
  })
})

describe('a join code on the clipboard', () => {
  it('is found alone in any case, and upper-cased', () => {
    expect(extractJoinCode('km7q2x')).toBe('KM7Q2X')
    expect(extractJoinCode('  KM7Q2X \n')).toBe('KM7Q2X')
  })

  it('is found inside a sentence when it is upper-case or has a digit', () => {
    expect(extractJoinCode('Your join code is KM7Q2X, welcome!')).toBe('KM7Q2X')
    expect(extractJoinCode('code: ab3def')).toBe('AB3DEF')
  })

  it('is not an ordinary word', () => {
    expect(extractJoinCode('please come along')).toBeNull()
    expect(extractJoinCode('Temuagn')).toBeNull()
    expect(extractJoinCode('')).toBeNull()
  })
})

describe('choosing by kind', () => {
  it('uses the numeric rule for a sign-in code and the other for a join code', () => {
    expect(extractCode('482913', true)).toBe('482913')
    expect(extractCode('KM7Q2X', false)).toBe('KM7Q2X')
    expect(extractCode('KM7Q2X', true)).toBeNull()
  })
})
