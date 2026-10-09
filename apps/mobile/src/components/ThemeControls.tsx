import { Pressable, StyleSheet, Text, View } from 'react-native'
import type { Language } from '@abide/domain'
import { Icon } from './Icon'
import { fonts, theme, themedStyles } from '../lib/theme'
import { PALETTES, paletteSpec, recolor, type PaletteId } from '../lib/theme-palettes'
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

const PALETTE_NAMES: Record<PaletteId, 'paletteOlive' | 'paletteOcean' | 'paletteTeal' | 'palettePlum' | 'paletteRose' | 'paletteClay' | 'paletteGraphite'> = {
  olive: 'paletteOlive',
  ocean: 'paletteOcean',
  teal: 'paletteTeal',
  plum: 'palettePlum',
  rose: 'paletteRose',
  clay: 'paletteClay',
  graphite: 'paletteGraphite',
}

/**
 * Settings' colour themes: the olive the app is drawn in, and six other hues.
 *
 * Each swatch is the palette's own dark ink with its accent on top — the two colours the app
 * is mostly made of — computed from the same function that recolours the app, so what is shown
 * here is what is selected. A theme changes the colours and nothing else: the streak's amber,
 * Elfie, and the skies stay as they are.
 */
export function PalettePicker({ language }: { language: Language }) {
  const { palette, setPalette } = useScheme()
  const f = fonts(language)

  return (
    <View style={styles.palettes}>
      {PALETTES.map(({ id }) => {
        const on = palette === id
        const spec = paletteSpec(id)
        return (
          <Pressable
            key={id}
            accessibilityRole="button"
            accessibilityLabel={translate(PALETTE_NAMES[id], language)}
            accessibilityState={{ selected: on }}
            style={[styles.paletteCard, on && styles.paletteCardOn]}
            onPress={() => setPalette(id)}
          >
            <View style={[styles.swatch, { backgroundColor: recolor('#16200c', spec) }]}>
              <View style={[styles.swatchDot, { backgroundColor: recolor('#A9C86A', spec) }]}>
                {on && <Icon name="check" size={13} colour={recolor('#16200c', spec)} strokeWidth={3} />}
              </View>
            </View>
            <Text style={[styles.paletteName, { fontFamily: f.label }, on && styles.paletteNameOn]}>
              {translate(PALETTE_NAMES[id], language)}
            </Text>
          </Pressable>
        )
      })}
    </View>
  )
}

const styles = themedStyles(() => StyleSheet.create({
  palettes: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  paletteCard: {
    width: '22.5%',
    flexGrow: 1,
    minWidth: 76,
    alignItems: 'center',
    gap: 8,
    paddingVertical: 12,
    borderRadius: 16,
    borderWidth: 1.5,
    borderColor: theme.color.line,
    backgroundColor: theme.color.surface,
  },
  paletteCardOn: { borderColor: theme.color.accent, borderWidth: 2.5, paddingVertical: 11.5 },
  swatch: {
    width: 44,
    height: 44,
    borderRadius: 22,
    alignItems: 'center',
    justifyContent: 'center',
  },
  swatchDot: {
    width: 24,
    height: 24,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  paletteName: { fontSize: 12.5, color: theme.color.inkSecondary },
  paletteNameOn: { color: theme.color.ink },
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
