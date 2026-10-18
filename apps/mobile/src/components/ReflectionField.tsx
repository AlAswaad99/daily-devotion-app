import { useEffect, useRef, useState } from 'react'
import { AppState, Pressable, StyleSheet, Text, View } from 'react-native'
import { useProfile } from '../lib/profile'
import { isBlank } from '../lib/rich-text'
import { fonts, theme, themedStyles } from '../lib/theme'
import { RichTextEditor } from './editor/RichTextEditor'

/**
 * A reflection box (the rich text editor) that saves itself, with a button that says so.
 *
 * Reflections are optional and never a completion condition, so there is no save button
 * to *forget*: typing stops, and a moment later it is written locally and queued. The
 * debounce exists because every keystroke would otherwise be an outbox row, and the
 * conflict rule compares `updated_at` — one row per pause is the right granularity for
 * "last write wins".
 *
 * The design draws a Save button, and it earns its place even with autosave behind it:
 * it tells a member their words are kept, and pressing it flushes the pending write
 * immediately rather than waiting out the pause. What it never does is gate anything.
 */
const SAVE_AFTER_MS = 900

export function ReflectionField({
  value,
  onSave,
  minHeight,
  fontSize,
  placeholder,
  /** The reader shows the Save button; the summary's four cards would be a wall of them. */
  showSave = false,
  saveLabel,
  onTextChange,
}: {
  value: string
  onSave: (text: string) => Promise<void>
  /** The summary screen's fields are a little shorter and smaller than the reader's. */
  minHeight?: number | undefined
  fontSize?: number | undefined
  placeholder?: string | undefined
  showSave?: boolean
  saveLabel?: string | undefined
  /** Mirrors every keystroke upward, for a page that submits the text itself. */
  onTextChange?: ((text: string) => void) | undefined
}) {
  const { t, language } = useProfile()
  const [text, setText] = useState(value)
  const [saved, setSaved] = useState(false)
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const f = fonts(language)

  /*
   * What the field holds now and what was last written, kept in refs so the leave handlers below
   * see the latest of both. A pause in typing saves; so does leaving the screen and sending the
   * app to the background — otherwise the last second of typing before Back, or before the
   * phone is pocketed and the process reclaimed, is the one that is lost.
   */
  const latest = useRef(value)
  const written = useRef(value)
  const save = useRef(onSave)
  save.current = onSave

  const writeNow = (next: string) => {
    if (timer.current) clearTimeout(timer.current)
    timer.current = null
    if (next === written.current) return Promise.resolve()
    written.current = next
    return save.current(next)
  }

  // Adopt a value that arrived from a sync while this field was idle.
  useEffect(() => {
    setText(value)
    latest.current = value
    written.current = value
  }, [value])

  useEffect(() => {
    const sub = AppState.addEventListener('change', (state) => {
      if (state !== 'active' && timer.current) void writeNow(latest.current)
    })
    return () => {
      sub.remove()
      if (timer.current) void writeNow(latest.current)
    }
  }, [])

  const change = (next: string) => {
    setText(next)
    latest.current = next
    onTextChange?.(next)
    setSaved(false)
    if (timer.current) clearTimeout(timer.current)
    timer.current = setTimeout(() => {
      void writeNow(next).then(() => setSaved(true))
    }, SAVE_AFTER_MS)
  }

  const flush = () => {
    void writeNow(text).then(() => setSaved(true))
  }

  const ready = !isBlank(text)

  return (
    <View style={styles.wrap}>
      <RichTextEditor
        value={text}
        onChange={change}
        placeholder={placeholder ?? t('writePlaceholder')}
        {...(minHeight !== undefined ? { minHeight } : {})}
        {...(fontSize !== undefined ? { fontSize } : {})}
      />

      {showSave ? (
        <View style={styles.row}>
          <Text style={[styles.note, { fontFamily: f.label }]}>
            {saved ? t('savedNote') : ''}
          </Text>
          <Pressable
            accessibilityRole="button"
            accessibilityState={{ disabled: !ready }}
            disabled={!ready}
            style={[styles.save, !ready && styles.saveOff]}
            onPress={flush}
          >
            <Text
              style={[styles.saveText, { fontFamily: f.label }, !ready && styles.saveTextOff]}
            >
              {saveLabel ?? t('saveReflectionBtn')}
            </Text>
          </Pressable>
        </View>
      ) : (
        saved && <Text style={[styles.quiet, { fontFamily: f.ui }]}>{t('savedOnThisPhone')}</Text>
      )}
    </View>
  )
}

const styles = themedStyles(() => StyleSheet.create({
  wrap: { gap: 10 },
  row: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 10 },
  note: { flex: 1, fontSize: 12, color: theme.color.accent },
  save: {
    paddingVertical: 10,
    paddingHorizontal: 20,
    borderRadius: 24,
    backgroundColor: theme.color.selected,
  },
  saveOff: { backgroundColor: theme.color.ctaOff },
  saveText: { fontSize: 13, color: theme.color.accentBright },
  saveTextOff: { color: theme.color.inkFaint },
  quiet: { fontSize: 11, color: theme.color.inkMuted, textAlign: 'right' },
}))
