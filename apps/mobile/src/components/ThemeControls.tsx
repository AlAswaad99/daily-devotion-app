import { Pressable, StyleSheet, Text, View } from 'react-native'
import type { Language } from '@abide/domain'
import { Icon } from './Icon'
import { fonts, theme, themedStyles } from '../lib/theme'
import { useScheme, type SchemePreference } from '../lib/theme-provider'
import { translate } from '../lib/i18n'

/**
 * The quick switch: one round button that flips the reading surfaces between paper and
 * ink. It sits in the devotion and Bible headers, because those are the two places
 * someone is actually reading — and the one most likely to want the lights down at
 * night — so it should not take a trip to Settings.
 *
 * Settings keeps the full three-way choice (including "auto"); this button only ever
 * toggles, which pins the preference to whichever side it lands on.
 */
export function ThemeToggleButton({
  language,
  bare = false,
}: {
  language: Language
  /** No circle: for headers whose other icons are bare too, like the Bible's. */
  bare?: boolean
}) {
  const { scheme, toggle } = useScheme()
  const dark = scheme === 'dark'

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={translate(dark ? 'switchToLight' : 'switchToDark', language)}
      hitSlop={8}
      style={bare ? styles.bare : styles.button}
      onPress={toggle}
    >
      <Icon name={dark ? 'sun' : 'moon'} size={18} colour={theme.color.inkMuted} />
    </Pressable>
  )
}

const OPTIONS: { value: SchemePreference; key: 'schemeSystem' | 'schemeLight' | 'schemeDark' }[] = [
  { value: 'system', key: 'schemeSystem' },
  { value: 'light', key: 'schemeLight' },
  { value: 'dark', key: 'schemeDark' },
]

/** Settings' three-way choice, in the same card style as the language pickers. */
export function SchemePicker({ language }: { language: Language }) {
  const { preference, setPreference } = useScheme()
  const f = fonts(language)

  return (
    <View style={styles.row}>
      {OPTIONS.map((option) => {
        const on = preference === option.value
        return (
          <Pressable
            key={option.value}
            accessibilityRole="button"
            accessibilityState={{ selected: on }}
            style={[styles.card, on && styles.cardOn]}
            onPress={() => setPreference(option.value)}
          >
            <Text style={[styles.label, { fontFamily: f.label }, on && styles.labelOn]}>
              {translate(option.key, language)}
            </Text>
          </Pressable>
        )
      })}
    </View>
  )
}

const styles = themedStyles(() => StyleSheet.create({
  button: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: theme.color.surface,
    borderWidth: 1,
    borderColor: theme.color.line,
    alignItems: 'center',
    justifyContent: 'center',
  },
  bare: { width: 28, height: 28, alignItems: 'center', justifyContent: 'center' },
  row: { flexDirection: 'row', gap: 10 },
  card: {
    flex: 1,
    alignItems: 'center',
    paddingVertical: 14,
    borderRadius: 16,
    borderWidth: 1.5,
    borderColor: theme.color.line,
    backgroundColor: theme.color.surface,
  },
  cardOn: { backgroundColor: theme.color.selected, borderColor: theme.color.selected },
  label: { fontSize: 14, color: theme.color.inkSecondary },
  labelOn: { color: theme.color.accentBright },
}))
