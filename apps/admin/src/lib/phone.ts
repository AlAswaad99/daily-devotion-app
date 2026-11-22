/**
 * An Ethiopian number as a person types it — `0911 234 567`, `911234567`, `+251 911 234 567` — as the
 * international form the sign-in service wants. Anything already starting with `+` is left alone, so
 * a number from elsewhere still works.
 */
export function toE164(input: string): string {
  const digits = input.replace(/[^\d+]/g, '')
  if (digits.startsWith('+')) return digits
  if (digits.startsWith('251')) return `+${digits}`
  if (digits.startsWith('0')) return `+251${digits.slice(1)}`
  return `+251${digits}`
}
