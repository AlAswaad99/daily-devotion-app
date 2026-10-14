/**
 * Finding a six-character code in whatever is on the clipboard.
 *
 * The code arrives in another app — a Telegram message for the sign-in code, a message from the
 * ministry for the join code — so what gets copied is usually the whole line, or just the code.
 * Either should work, and nothing that is not a code should be offered: a phone number, a price or
 * an ordinary six-letter word must not become a chip that says "Paste".
 */

export const CODE_LENGTH = 6

/**
 * A numeric code (the sign-in OTP): six digits, alone or with one space or hyphen in the middle
 * ("123 456"), and not part of a longer run of digits — a phone number has no code in it.
 */
export function extractNumericCode(text: string | null | undefined): string | null {
  if (!text) return null
  const match = /(?<!\d)(\d{3})[\s-]?(\d{3})(?!\d)/.exec(text)
  return match ? `${match[1]}${match[2]}` : null
}

/**
 * An alphanumeric code (the join code): a six-character token that is the whole clipboard in any
 * case, or inside longer text is either upper-case or contains a digit. That rule is what keeps
 * "please" from being a code and lets "KM7Q2X" be one.
 */
export function extractJoinCode(text: string | null | undefined): string | null {
  if (!text) return null
  const trimmed = text.trim()
  if (/^[A-Za-z0-9]{6}$/.test(trimmed)) return trimmed.toUpperCase()
  for (const token of trimmed.split(/[^A-Za-z0-9]+/)) {
    if (token.length !== CODE_LENGTH) continue
    if (/\d/.test(token) || token === token.toUpperCase()) return token.toUpperCase()
  }
  return null
}

export const extractCode = (text: string | null | undefined, numeric: boolean): string | null =>
  numeric ? extractNumericCode(text) : extractJoinCode(text)
