import { useMemo, useState } from 'react'
import { FlatList, Pressable, StyleSheet, Text, View } from 'react-native'
import * as Clipboard from 'expo-clipboard'
import { useRouter } from 'expo-router'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { InkBackdrop } from '../components/Backdrop'
import { ScreenHeader } from '../components/ui'
import { alert } from '../lib/alert'
import type { LogEntry, LogLevel } from '../lib/log'
import { theme, themedStyles } from '../lib/theme'
import { useScheme } from '../lib/theme-provider'
import { clearEntries, clock, entriesAsText, sinceStart, useLogEntries } from './log-buffer'
import { shareLogs } from './share-logs'

/**
 * What the app has been doing, newest first: requests, sync, sign-in, screens, errors. Recorded only in a
 * build with the developer tools. The last few thousand lines are shown here; the whole run is in a file
 * (see `log-buffer.ts`), and "share all" sends that. Anything a member wrote and anything secret is
 * already scrubbed before it gets here (see `lib/log.ts`).
 */
const LEVELS: Array<LogLevel | 'all'> = ['all', 'info', 'warn', 'error']
const COLOUR: Record<LogLevel, string> = { info: '#9fb28a', warn: '#F6BC45', error: '#E8643C' }

export default function LogViewer() {
  useScheme()
  const router = useRouter()
  const insets = useSafeAreaInsets()
  const entries = useLogEntries()

  const [level, setLevel] = useState<LogLevel | 'all'>('all')
  const [scope, setScope] = useState<string | null>(null)
  const [open, setOpen] = useState<number | null>(null)

  const scopes = useMemo(() => [...new Set(entries.map((e) => e.scope))].sort(), [entries])
  const shown = useMemo(
    () =>
      entries
        .filter((e) => (level === 'all' || e.level === level) && (scope === null || e.scope === scope))
        .slice()
        .reverse(),
    [entries, level, scope],
  )

  const copy = async () => {
    await Clipboard.setStringAsync(entriesAsText(shown.slice().reverse()))
    alert('Copied', `${shown.length} entries are on the clipboard.`)
  }

  const share = async () => {
    const outcome = await shareLogs('current')
    if (outcome === 'copied') alert('Copied', 'This device cannot share a file, so the log is on the clipboard.')
    else if (outcome === 'failed') alert('Could not share', 'Something went wrong sharing the log.')
  }

  return (
    <View style={styles.screen}>
      <InkBackdrop variant="streak" />
      <View style={{ paddingTop: insets.top }}>
        <ScreenHeader
          kicker={`LOGS · ${shown.length}`}
          language="en"
          variant="translucent"
          backLabel="Back"
          onBack={() => router.back()}
        />
        <View style={styles.chips}>
          {LEVELS.map((l) => (
            <Chip key={l} label={l} on={level === l} onPress={() => setLevel(l)} />
          ))}
          <Chip label="share all" onPress={() => void share()} />
          <Chip label="copy" onPress={() => void copy()} />
          <Chip label="clear" onPress={clearEntries} />
        </View>
        <View style={styles.chips}>
          <Chip label="all scopes" on={scope === null} onPress={() => setScope(null)} />
          {scopes.map((s) => (
            <Chip key={s} label={s} on={scope === s} onPress={() => setScope(s)} />
          ))}
        </View>
      </View>

      <FlatList
        data={shown}
        keyExtractor={(e, i) => `${e.at}-${i}`}
        contentContainerStyle={{ paddingBottom: insets.bottom + 24 }}
        ListEmptyComponent={<Text style={styles.empty}>Nothing logged yet.</Text>}
        renderItem={({ item, index }) => <Row entry={item} open={open === index} onPress={() => setOpen(open === index ? null : index)} />}
      />
    </View>
  )
}

function Row({ entry, open, onPress }: { entry: LogEntry; open: boolean; onPress: () => void }) {
  const time = clock(entry.at).slice(11, 23)
  return (
    <Pressable style={styles.row} onPress={onPress} accessibilityRole="button">
      <Text style={styles.line}>
        <Text style={styles.time}>{time} {sinceStart(entry.at)} </Text>
        <Text style={{ color: COLOUR[entry.level] }}>{entry.level.toUpperCase()} </Text>
        <Text style={styles.scope}>[{entry.scope}] </Text>
        {entry.message}
      </Text>
      {entry.detail ? (
        <Text style={styles.detail} numberOfLines={open ? undefined : 2} selectable={open}>
          {entry.detail}
        </Text>
      ) : null}
    </Pressable>
  )
}

function Chip({ label, onPress, on = false }: { label: string; onPress: () => void; on?: boolean }) {
  return (
    <Pressable accessibilityRole="button" style={[styles.chip, on && styles.chipOn]} onPress={onPress}>
      <Text style={[styles.chipText, on && styles.chipTextOn]}>{label}</Text>
    </Pressable>
  )
}

const styles = themedStyles(() => StyleSheet.create({
  screen: { flex: 1, backgroundColor: theme.color.inkDarkest },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, paddingHorizontal: 16, marginTop: 6 },
  chip: { paddingVertical: 6, paddingHorizontal: 10, borderRadius: 999, borderWidth: 1, borderColor: 'rgba(255,255,255,.2)' },
  chipOn: { backgroundColor: theme.color.flame, borderColor: theme.color.flame },
  chipText: { color: theme.color.onInkBright, fontSize: 12 },
  chipTextOn: { color: theme.color.inkDeep, fontWeight: '700' },
  empty: { color: theme.color.onInkMuted, textAlign: 'center', marginTop: 40 },
  row: { paddingHorizontal: 16, paddingVertical: 8, borderBottomWidth: StyleSheet.hairlineWidth, borderColor: 'rgba(255,255,255,.1)' },
  line: { color: theme.color.onInkBright, fontSize: 11.5, lineHeight: 16, fontFamily: 'monospace' },
  time: { color: theme.color.onInkMuted },
  scope: { color: theme.color.onInkSecondary },
  detail: { color: theme.color.onInkMuted, fontSize: 11, lineHeight: 15, fontFamily: 'monospace', marginTop: 3 },
}))
