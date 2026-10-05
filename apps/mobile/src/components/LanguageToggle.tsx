import { Pressable, StyleSheet, Text, View, type StyleProp, type ViewStyle } from 'react-native'
import type { Language } from '@abide/domain'
import { fonts, theme, themedStyles } from '../lib/theme'

/**
 * A two-way EN | አማ switch, small enough to live in a header.
 *
 * The Bible used to bury the choice of version in a sheet behind the options icon, two taps
 * from something people do often — plenty of readers move between the Amharic and English
 * text of the same chapter. The same control as the one on the welcome screen's corner,
 * but drawn for paper, and it names the scripture language, not the interface's.
 */
export function LanguageToggle({
  value,
  onChange,
  style,
}: {
  value: Language
  onChange: (next: Language) => void
  style?: StyleProp<ViewStyle>
}) {
  return (
    <View style={[styles.track, style]} accessibilityRole="radiogroup">
      {(['en', 'am'] as const).map((code) => {
        const on = value === code
        return (
          <Pressable
            key={code}
            accessibilityRole="radio"
            accessibilityState={{ selected: on }}
            accessibilityLabel={code === 'en' ? 'English' : 'አማርኛ'}
            hitSlop={4}
            style={[styles.segment, on && styles.segmentOn]}
            onPress={() => onChange(code)}
          >
            <Text
              style={[
                styles.label,
                { fontFamily: fonts(code).labelStrong },
                on && styles.labelOn,
              ]}
            >
              {code === 'en' ? 'EN' : 'አማ'}
            </Text>
          </Pressable>
        )
      })}
    </View>
  )
}

const styles = themedStyles(() => StyleSheet.create({
  track: {
    flexDirection: 'row',
    padding: 3,
    borderRadius: theme.radius.pill,
    backgroundColor: theme.color.surface,
    borderWidth: 1,
    borderColor: theme.color.line,
  },
  segment: {
    minWidth: 40,
    paddingVertical: 6,
    paddingHorizontal: 11,
    borderRadius: theme.radius.pill,
    alignItems: 'center',
  },
  segmentOn: { backgroundColor: theme.color.selected },
  label: { fontSize: 12, lineHeight: 15, color: theme.color.inkMuted, includeFontPadding: false },
  labelOn: { color: theme.color.accentBright },
}))
