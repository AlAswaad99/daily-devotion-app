import { Platform, Pressable, StyleSheet, Text, View } from 'react-native'
import { useProfile } from '../../lib/profile'
import type { StringKey } from '../../lib/i18n'
import { fonts, theme, themedStyles } from '../../lib/theme'
import { withAlpha, type EditorCommand, type EditorState } from './shared'

/**
 * The formatting row under a rich text field.
 *
 * It sits under the text, not over it, so the line being typed never moves when the row appears.
 * A button acts on press-in rather than on release: the field must not lose its caret first.
 */
const BUTTONS: Array<{
  command: EditorCommand
  on: keyof EditorState
  label: StringKey
  glyph: string
  look?: 'bold' | 'italic' | 'underline'
}> = [
  { command: 'bold', on: 'b', label: 'editorBold', glyph: 'B', look: 'bold' },
  { command: 'italic', on: 'i', label: 'editorItalic', glyph: 'I', look: 'italic' },
  { command: 'underline', on: 'u', label: 'editorUnderline', glyph: 'U', look: 'underline' },
  { command: 'ul', on: 'ul', label: 'editorBullets', glyph: '•' },
  { command: 'ol', on: 'ol', label: 'editorNumbers', glyph: '1.' },
  { command: 'h2', on: 'h', label: 'editorHeading', glyph: 'H' },
  { command: 'quote', on: 'q', label: 'editorQuote', glyph: '❝' },
]

export function EditorToolbar({
  state,
  onRun,
}: {
  state: EditorState
  onRun: (command: EditorCommand) => void
}) {
  const { t, language } = useProfile()
  const f = fonts(language)

  return (
    <View style={styles.bar} accessibilityRole="toolbar">
      {BUTTONS.map((b) => {
        const active = state[b.on]
        return (
          <Pressable
            key={b.command}
            accessibilityRole="button"
            accessibilityLabel={t(b.label)}
            accessibilityState={{ selected: active }}
            hitSlop={4}
            /* On the web the click has already moved focus to the button, so the page takes it back. */
            {...(Platform.OS === 'web'
              ? { onPress: () => onRun(b.command) }
              : { onPressIn: () => onRun(b.command) })}
            style={[styles.button, active && styles.buttonOn]}
          >
            <Text
              style={[
                styles.glyph,
                { fontFamily: f.uiMedium },
                b.look === 'bold' && styles.bold,
                b.look === 'italic' && styles.italic,
                b.look === 'underline' && styles.underline,
                active && styles.glyphOn,
              ]}
            >
              {b.glyph}
            </Text>
          </Pressable>
        )
      })}
    </View>
  )
}

const styles = themedStyles(() => StyleSheet.create({
  bar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 6,
    paddingVertical: 5,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: theme.color.line,
  },
  button: {
    minWidth: 38,
    height: 34,
    borderRadius: 9,
    alignItems: 'center',
    justifyContent: 'center',
  },
  buttonOn: { backgroundColor: withAlpha(theme.color.accent, 0.16) },
  glyph: { fontSize: 15, color: theme.color.inkSecondary },
  glyphOn: { color: theme.color.accentDeep },
  bold: { fontWeight: '800' },
  italic: { fontStyle: 'italic' },
  underline: { textDecorationLine: 'underline' },
}))
