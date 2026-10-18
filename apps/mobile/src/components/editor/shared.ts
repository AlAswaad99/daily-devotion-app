import { theme } from '../../lib/theme'
import type { EditorTheme } from '../../lib/rich-editor-page'

/** What the formatting under the caret is, for the toolbar's highlighted buttons. */
export interface EditorState {
  b: boolean
  i: boolean
  u: boolean
  ul: boolean
  ol: boolean
  h: boolean
  q: boolean
}

export const NO_STATE: EditorState = { b: false, i: false, u: false, ul: false, ol: false, h: false, q: false }

export type EditorCommand = 'bold' | 'italic' | 'underline' | 'ul' | 'ol' | 'h2' | 'quote'

/** Everything the page can tell the app. */
export type PageMessage =
  | { t: 'ready' }
  | { t: 'change'; html: string }
  | { t: 'height'; v: number }
  | { t: 'caret'; top: number; bottom: number }
  | { t: 'focus' }
  | { t: 'blur' }
  | ({ t: 'state' } & EditorState)

export function parseMessage(raw: unknown): PageMessage | null {
  if (typeof raw !== 'string') return null
  try {
    const m = JSON.parse(raw.startsWith('rte:') ? raw.slice(4) : raw) as PageMessage
    return m && typeof m.t === 'string' ? m : null
  } catch {
    return null
  }
}

/** `#rrggbb` at a given opacity; anything else is returned as it was. */
export function withAlpha(colour: string, alpha: number): string {
  const m = /^#([0-9a-f]{6})$/i.exec(colour)
  if (!m) return colour
  const a = Math.round(Math.min(Math.max(alpha, 0), 1) * 255).toString(16).padStart(2, '0')
  return `#${m[1]}${a}`
}

/** The colours the page uses, read from the current palette each time the editor renders. */
export function editorTheme(): EditorTheme {
  return {
    ink: theme.color.inputText,
    muted: theme.color.inkMuted,
    accent: theme.color.accent,
    selection: withAlpha(theme.color.accent, 0.28),
  }
}
