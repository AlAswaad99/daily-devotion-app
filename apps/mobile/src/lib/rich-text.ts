/**
 * Rich text, as stored.
 *
 * A note or a reflection is kept as a small, closed set of HTML: paragraphs, line breaks, bold,
 * italic, underline, bulleted and numbered lists, one heading level and a quote. The editor
 * (`RichTextEditor`) produces exactly that and cleans anything else away, so what is stored is
 * safe to hand back to it and cheap to turn into plain text for a list, a search or a count.
 *
 * Everything written before the editor existed is plain text. It is still valid: nothing here
 * assumes a stored body is HTML until it looks like HTML, and an old reflection opens in the
 * editor as ordinary paragraphs.
 */

/** What the editor writes, as opposed to what a person once typed into a plain box. */
const LOOKS_LIKE_HTML = /^\s*<(p|div|ul|ol|h2|blockquote|br)\b/i

export const isRichText = (body: string): boolean => LOOKS_LIKE_HTML.test(body)

const ENTITIES: Record<string, string> = {
  '&amp;': '&', '&lt;': '<', '&gt;': '>', '&quot;': '"', '&#39;': "'", '&nbsp;': ' ',
}

const decode = (text: string): string =>
  text.replace(/&(?:amp|lt|gt|quot|#39|nbsp);/g, (m) => ENTITIES[m] ?? m)

const escapeHtml = (text: string): string =>
  text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')

/**
 * Plain text, for a list's preview, a search, or "is there anything written". Blocks and list
 * items become lines; a list item keeps a marker so a preview still reads as a list.
 */
export function toPlain(body: string | null | undefined): string {
  if (!body) return ''
  if (!isRichText(body)) return body
  let order = 0
  let inOrdered = false
  // One pass over the list tags, in document order, so each list numbers from one.
  const text = body
    .replace(/<(ol|ul|li)\b[^>]*>/gi, (_m, tag: string) => {
      const name = tag.toLowerCase()
      if (name === 'li') return inOrdered ? `${++order}. ` : '• '
      inOrdered = name === 'ol'
      order = 0
      return ''
    })
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/(p|div|li|h2|blockquote|ul|ol)>/gi, '\n')
    .replace(/<[^>]+>/g, '')
  return decode(text)
    .replace(/\n{3,}/g, '\n\n')
    .trim()
}

/** Nothing worth saving: no text, whatever markup the editor left behind. */
export function isBlank(body: string | null | undefined): boolean {
  if (!body) return true
  // Markers are not writing: an empty list item is still empty.
  return decode(isRichText(body) ? body.replace(/<[^>]+>/g, '') : body).trim() === ''
}

/** A plain-text body as the editor's HTML: each line a paragraph, so nothing runs together. */
export function plainToHtml(text: string): string {
  const lines = text.replace(/\r\n?/g, '\n').split('\n')
  return lines.map((line) => (line === '' ? '<p><br></p>' : `<p>${escapeHtml(line)}</p>`)).join('')
}

/** Whatever is stored, as something the editor can open. */
export const toEditorHtml = (body: string | null | undefined): string => {
  if (!body) return ''
  return isRichText(body) ? body : plainToHtml(body)
}

/** A one-line preview of a body, whatever it is stored as. */
export function snippet(body: string | null | undefined, max = 140): string {
  const flat = toPlain(body).replace(/\s*\n+\s*/g, ' · ')
  return flat.length > max ? `${flat.slice(0, max - 1).trimEnd()}…` : flat
}
