import { useCallback, useEffect, useRef, useState } from 'react'
import { StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native'
import { useReveal } from '../RevealScrollView'
import { WebView, type WebViewMessageEvent } from 'react-native-webview'
import { editorPage } from '../../lib/rich-editor-page'
import { toEditorHtml } from '../../lib/rich-text'
import { theme, themedStyles } from '../../lib/theme'
import { EditorToolbar } from './EditorToolbar'
import {
  NO_STATE, editorTheme, parseMessage, type EditorCommand, type EditorState,
} from './shared'

/**
 * A rich text field: bold, italic, underline, lists, a heading and a quote.
 *
 * On the phone it is a web view holding one small editing page (`lib/rich-editor-page`), which is
 * what makes live formatting possible — React Native has no styled text input. The page does the
 * editing and the cleaning; this component sizes the view to the text, owns the formatting row
 * under it, and passes the text both ways as the closed set of HTML in `lib/rich-text`.
 *
 * `value` is what is stored. A change that comes from somewhere else (a sync) replaces what is
 * shown only while the field is not being typed in, and a body this field itself just reported is
 * never sent back to it, which would move the caret.
 */
export interface RichTextEditorProps {
  value: string
  onChange: (html: string) => void
  placeholder?: string | undefined
  minHeight?: number
  fontSize?: number
  /** `focus` shows the formatting row only while the field is being written in. */
  toolbar?: 'focus' | 'always'
  autoFocus?: boolean
  style?: StyleProp<ViewStyle>
}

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
  const web = useRef<WebView>(null)
  const box = useRef<View>(null)
  const reveal = useReveal()
  const palette = editorTheme()
  /* The page is built once: reloading it would throw away the caret and the undo history. */
  const [source] = useState(() => ({ html: editorPage({ theme: palette, placeholder, fontSize }) }))
  const [ready, setReady] = useState(false)
  const [height, setHeight] = useState(minHeight)
  const [focused, setFocused] = useState(false)
  const [formatting, setFormatting] = useState<EditorState>(NO_STATE)
  /** The body the page last had: what it reported, or what it was given. */
  const known = useRef<string | null>(null)
  const typing = useRef(false)
  const blurTimer = useRef<ReturnType<typeof setTimeout> | null>(null)

  useEffect(() => () => {
    if (blurTimer.current) clearTimeout(blurTimer.current)
  }, [])

  const post = useCallback((message: object) => {
    web.current?.injectJavaScript(`window.__cmd(${JSON.stringify(message)});true;`)
  }, [])

  /* The first body, once the page can hear it; later ones only while nobody is typing. */
  useEffect(() => {
    if (!ready || value === known.current) return
    const first = known.current === null
    if (!first && typing.current) return
    known.current = value
    post({ t: 'set', html: toEditorHtml(value), keep: !first })
  }, [ready, value, post])

  useEffect(() => {
    if (ready && autoFocus) {
      post({ t: 'focus' })
      web.current?.requestFocus?.()
    }
  }, [ready, autoFocus, post])

  /* A new palette or scheme recolours the page in place. */
  useEffect(() => {
    if (ready) post({ t: 'theme', vars: palette })
  }, [ready, palette.ink, palette.muted, palette.accent, palette.selection, post]) // eslint-disable-line react-hooks/exhaustive-deps

  const onMessage = useCallback(
    (event: WebViewMessageEvent) => {
      const m = parseMessage(event.nativeEvent.data)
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
        case 'caret':
          /* The system cannot see into the page, so the screen is asked to scroll to the caret. */
          if (box.current) reveal?.reveal(box.current, m.top, m.bottom)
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
    },
    [onChange, minHeight, reveal],
  )

  return (
    <View ref={box} collapsable={false} style={[styles.wrap, style]}>
      <View style={{ height }}>
        <WebView
          ref={web}
          source={source}
          originWhitelist={['*']}
          onMessage={onMessage}
          style={styles.web}
          containerStyle={styles.web}
          scrollEnabled={false}
          overScrollMode="never"
          bounces={false}
          javaScriptEnabled
          domStorageEnabled={false}
          setSupportMultipleWindows={false}
          allowFileAccess={false}
          automaticallyAdjustContentInsets={false}
          hideKeyboardAccessoryView
          keyboardDisplayRequiresUserAction={false}
          showsVerticalScrollIndicator={false}
          showsHorizontalScrollIndicator={false}
          nestedScrollEnabled
          textZoom={100}
        />
      </View>
      {(toolbar === 'always' || focused) && (
        <EditorToolbar state={formatting} onRun={(name: EditorCommand) => post({ t: 'run', name })} />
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
  web: { backgroundColor: 'transparent' },
}))
