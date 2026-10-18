import { useState } from 'react'
import { Pressable, StyleSheet, Text, View } from 'react-native'
import { useLocalSearchParams } from 'expo-router'
import { PaperBackdrop } from '../../src/components/Backdrop'
import { NotesList } from '../../src/components/notes/NotesList'
import { ReflectionsList } from '../../src/components/notes/ReflectionsList'
import { SyncNotice } from '../../src/components/SyncNotice'
import { useProfile } from '../../src/lib/profile'
import { fonts, theme, themedStyles } from '../../src/lib/theme'
import { useScheme } from '../../src/lib/theme-provider'

/**
 * Everything the user has written, in two places.
 *
 * **Reflections** is what they wrote about devotions — the reflection each one asks for, and any
 * notes added beside it — grouped by series. **Notes** is everything else: notes on a verse, and
 * notes on nothing in particular, kept in folders of their own making. The two are kept apart so
 * that a devotion's writing stays with its series and a note stays where its owner put it.
 *
 * Private: no sharing and no export in v1, and nothing here ever reaches an admin — neither
 * `reflections` nor `notes` has an admin policy at all, which is a database guarantee rather
 * than a promise this screen makes. There is deliberately no share affordance anywhere on it,
 * because drawing one would misrepresent that.
 */
type Tab = 'reflections' | 'notes'

export default function Reflect() {
  useScheme()
  const { language, t } = useProfile()
  const params = useLocalSearchParams<{ tab?: string }>()
  const [tab, setTab] = useState<Tab>(params.tab === 'notes' ? 'notes' : 'reflections')
  const f = fonts(language)

  const top = (
    <View style={styles.top}>
      <Text style={[styles.kicker, { fontFamily: f.label }]}>{t('journalKicker')}</Text>
      <Text accessibilityRole="header" style={[styles.title, { fontFamily: f.title }]}>
        {tab === 'notes' ? t('segNotes') : t('reflectionsTitle')}
      </Text>
      <View style={styles.segment} accessibilityRole="tablist">
        {(['reflections', 'notes'] as const).map((key) => (
          <Pressable
            key={key}
            accessibilityRole="tab"
            accessibilityState={{ selected: tab === key }}
            style={[styles.segmentItem, tab === key && styles.segmentItemOn]}
            onPress={() => setTab(key)}
          >
            <Text
              style={[
                styles.segmentText,
                { fontFamily: f.uiMedium },
                tab === key && styles.segmentTextOn,
              ]}
            >
              {key === 'notes' ? t('segNotes') : t('segReflections')}
            </Text>
          </Pressable>
        ))}
      </View>
      <SyncNotice tone="paper" style={styles.sync} />
    </View>
  )

  return (
    <View style={styles.screen}>
      <PaperBackdrop />
      {tab === 'reflections' ? <ReflectionsList top={top} /> : <NotesList top={top} />}
    </View>
  )
}

const styles = themedStyles(() => StyleSheet.create({
  screen: { flex: 1, backgroundColor: theme.color.bg },
  top: { gap: theme.space(1.25) },
  sync: { alignItems: 'flex-start' },
  kicker: {
    fontSize: theme.size.kicker,
    letterSpacing: theme.tracking.kicker,
    color: theme.color.kicker,
  },
  title: { fontSize: 36, color: theme.color.ink },
  segment: {
    flexDirection: 'row',
    padding: 4,
    borderRadius: theme.radius.pillSoft,
    backgroundColor: theme.color.panel,
    alignSelf: 'flex-start',
    gap: 4,
  },
  segmentItem: {
    paddingVertical: 8,
    paddingHorizontal: 20,
    borderRadius: theme.radius.pillSoft,
  },
  segmentItemOn: { backgroundColor: theme.color.selected },
  segmentText: { fontSize: 13.5, color: theme.color.inkSecondary },
  segmentTextOn: { color: theme.color.accentBright },
}))
