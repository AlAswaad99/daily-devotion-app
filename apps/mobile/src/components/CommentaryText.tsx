import { StyleSheet, Text, View } from 'react-native'
import { lineHeightFor } from '../lib/i18n'
import type { CommentarySection } from '../lib/commentary'
import { fonts, theme, themedStyles } from '../lib/theme'

/**
 * A chapter's commentary as the printed edition sets it: each section under its own heading
 * ("Verses 3-5"), its paragraphs below. Used by the quick-look sheet and by the full reader, so the
 * two read the same. The commentary is English, so it is always set in the English face.
 */
export function CommentaryText({
  sections,
  scale = 1,
  marked,
  onMarkedLayout,
}: {
  sections: CommentarySection[]
  scale?: number
  /** The first verse of the section to pick out, when the reader came from a particular verse. */
  marked?: number | null
  /** Where that section starts, so a scroll view can bring it to the top. */
  onMarkedLayout?: (y: number) => void
}) {
  const f = fonts('en')
  const size = 16 * scale
  return (
    <View style={styles.wrap}>
      {sections.map((section, i) => (
        <View
          key={`${section.verse}-${i}`}
          style={[styles.section, marked === section.verse && styles.marked]}
          onLayout={marked === section.verse ? (e) => onMarkedLayout?.(e.nativeEvent.layout.y) : undefined}
        >
          {section.heading !== '' && (
            <Text style={[styles.heading, { fontFamily: f.labelStrong }]}>{section.heading.toUpperCase()}</Text>
          )}
          {section.body.split(/\n{2,}/).map((paragraph, k) => (
            <Text
              key={k}
              style={[styles.paragraph, { fontFamily: f.body, fontSize: size, lineHeight: lineHeightFor('en', size) }]}
            >
              {paragraph.replace(/\n/g, ' ')}
            </Text>
          ))}
        </View>
      ))}
    </View>
  )
}

const styles = themedStyles(() => StyleSheet.create({
  wrap: { gap: 20 },
  section: { gap: 8 },
  marked: {
    borderLeftWidth: 3,
    borderLeftColor: theme.color.accent,
    paddingLeft: 12,
  },
  heading: { fontSize: 11, letterSpacing: 1.4, color: theme.color.accent },
  paragraph: { color: theme.color.inkBody },
}))
