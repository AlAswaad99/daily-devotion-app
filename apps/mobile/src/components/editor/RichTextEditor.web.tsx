import { createElement, useCallback, useEffect, useRef, useState } from 'react'
import { StyleSheet, View } from 'react-native'
import { editorPage } from '../../lib/rich-editor-page'
import { toEditorHtml } from '../../lib/rich-text'
import { theme, themedStyles } from '../../lib/theme'
import { EditorToolbar } from './EditorToolbar'
import {
  NO_STATE, editorTheme, parseMessage, type EditorCommand, type EditorState,
} from './shared'
import type { RichTextEditorProps } from './RichTextEditor'

/**
 * The web build's rich text field: the same editing page as on the phone, in an iframe.
 *
 * Messages travel by `postMessage`, tagged `rte:` so nothing else on the page is mistaken for
 * the editor, and only the frame this component made is listened to. See `RichTextEditor.tsx`
 * for what the props mean.
 */
export function RichTextEditor({
  value,
  onChange,
  placeholder = '',
  minHeight = 96,
  fontSize = 16,
  toolbar = 'focus',
  autoFocus = false,
  style,
}: RichTextEditorProps) {
  const frame = useRef<HTMLIFrameElement | null>(null)
  const palette = editorTheme()
  const [srcDoc] = useState(() => editorPage({ theme: palette, placeholder, fontSize }))
  const [ready, setReady] = useState(false)
  const [height, setHeight] = useState(minHeight)
  const [focused, setFocused] = useState(false)
  const [formatting, setFormatting] = useState<EditorState>(NO_STATE)
  const known = useRef<string | null>(null)
  const typing = useRef(false)
  const blurTimer = useRef<ReturnType<typeof setTimeout> | null>(null)

  useEffect(() => () => {
    if (blurTimer.current) clearTimeout(blurTimer.current)
  }, [])

  const post = useCallback((message: object) => {
    frame.current?.contentWindow?.postMessage(`rte:${JSON.stringify(message)}`, '*')
  }, [])

  useEffect(() => {
    const listen = (event: MessageEvent) => {
      if (event.source !== frame.current?.contentWindow) return
      const m = parseMessage(event.data)
      if (!m) return
      switch (m.t) {
        case 'ready':
          setReady(true)
          break
        case 'change':
          known.current = m.html
          onChange(m.html)
          break
        case 'height':
          setHeight(Math.max(minHeight, m.v))
          break
        case 'focus':
          typing.current = true
          if (blurTimer.current) clearTimeout(blurTimer.current)
          setFocused(true)
          break
        case 'blur':
          typing.current = false
          /* A press on the formatting row blurs the page for a moment; the row must outlast it. */
          blurTimer.current = setTimeout(() => setFocused(false), 350)
          break
        case 'state':
          setFormatting({ b: m.b, i: m.i, u: m.u, ul: m.ul, ol: m.ol, h: m.h, q: m.q })
          break
      }
    }
    window.addEventListener('message', listen)
    return () => window.removeEventListener('message', listen)
  }, [onChange, minHeight])

  useEffect(() => {
    if (!ready || value === known.current) return
    const first = known.current === null
    if (!first && typing.current) return
    known.current = value
    post({ t: 'set', html: toEditorHtml(value), keep: !first })
  }, [ready, value, post])

  useEffect(() => {
    if (ready && autoFocus) {
      frame.current?.contentWindow?.focus()
      post({ t: 'focus' })
    }
  }, [ready, autoFocus, post])

  useEffect(() => {
    if (ready) post({ t: 'theme', vars: palette })
  }, [ready, palette.ink, palette.muted, palette.accent, palette.selection, post]) // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <View style={[styles.wrap, style]}>
      {createElement('iframe', {
        ref: frame,
        srcDoc,
        title: placeholder || 'Rich text',
        style: {
          width: '100%',
          height,
          border: 0,
          display: 'block',
          background: 'transparent',
        },
      })}
      {(toolbar === 'always' || focused) && (
        <EditorToolbar
          state={formatting}
          onRun={(name: EditorCommand) => {
            /* The press moved focus out to the page; hand it back before the command runs. */
            frame.current?.contentWindow?.focus()
            post({ t: 'run', name })
          }}
        />
      )}
    </View>
  )
}

const styles = themedStyles(() => StyleSheet.create({
  wrap: {
    borderRadius: 12,
    backgroundColor: theme.color.field,
    overflow: 'hidden',
  },
}))
