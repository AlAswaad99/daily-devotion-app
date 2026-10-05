import { StyleSheet, Text, View } from 'react-native'
import type { Language } from '@abide/domain'
import { Icon, type IconName } from './Icon'
import { Kicker } from './ui'
import { fonts, theme, themedStyles } from '../lib/theme'

/**
 * The title that opens each part of a devotion: an icon in a tinted tile, then the name.
 *
 * The parts used to be told apart only by a small grey word, which is not enough when a
 * devotion is four screens of similar-looking text. The tile gives each one a shape to
 * find again — a leaf for the devotion, quotation marks for the verse, a heart for the
 * prayer, a link for the cross references — and `right` takes whatever belongs at the
 * far end, such as the verse reference or the Pray now button.
 */
export function SectionTitle({
  icon,
  children,
  language,
  right,
}: {
  icon: IconName
  children: string
  language: Language
  right?: React.ReactNode
}) {
  return (
    <View style={styles.row}>
      <View style={styles.tile}>
        <Icon name={icon} size={17} colour={theme.color.accentDeep} />
      </View>
      <Kicker language={language} size={12.5} tracking={2.2} colour={theme.color.accentDeep} style={styles.title}>
        {children}
      </Kicker>
      {right}
    </View>
  )
}

/** A reference shown at the end of a section title, in the reader's own voice. */
export function SectionAside({ children, language }: { children: string; language: Language }) {
  return (
    <Text style={[styles.aside, { fontFamily: fonts(language).uiMedium }]} numberOfLines={1}>
      {children}
    </Text>
  )
}

const styles = themedStyles(() => StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  tile: {
    width: 32,
    height: 32,
    borderRadius: 11,
    backgroundColor: theme.color.tagBg,
    alignItems: 'center',
    justifyContent: 'center',
  },
  title: { flex: 1 },
  aside: { fontSize: 12.5, color: theme.color.inkMuted, flexShrink: 1 },
}))
