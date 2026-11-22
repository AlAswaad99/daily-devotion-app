import { useCallback, useEffect, useState } from 'react'
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native'
import * as Clipboard from 'expo-clipboard'
import Constants from 'expo-constants'
import { Platform } from 'react-native'
import { useRouter } from 'expo-router'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { InkBackdrop } from '../components/Backdrop'
import { ScreenHeader } from '../components/ui'
import { contentCounts } from '../data/repository'
import { getMeta, META_LAST_PULL, META_TODAY } from '../db/database'
import { alert } from '../lib/alert'
import { useProfile } from '../lib/profile'
import { theme, themedStyles } from '../lib/theme'
import { useScheme } from '../lib/theme-provider'
import { isOnline } from '../sync/sync'
import { entriesAsText, getEntries, hasPreviousRun, useLogEntries } from './log-buffer'
import { shareLogs, type ShareOutcome } from './share-logs'
import { activeSimulations, useSimulation } from './simulation'
import { setUnlocked } from './unlock'

/**
 * Developer tools — the hub.
 *
 * Reached by tapping the version number in Settings seven times, and only in a build made with the
 * developer-tools flag (see `src/dev/flag.ts`). It holds the Streak lab, the situation simulator (no
 * connection, an ended sign-in, a bad join code…), the log of what the app has been doing with a way to
 * send it, and a page of facts to paste into a bug report.
 */
export default function DevHub() {
  useScheme()
  const router = useRouter()
  const insets = useSafeAreaInsets()
  const { profile, today, queued, streak, sync } = useProfile()
  const entries = useLogEntries()
  const simulations = activeSimulations(useSimulation())

  const [facts, setFacts] = useState<Array<[string, string]>>([])

  const gather = useCallback(async () => {
    const [counts, lastPull, ministryDate, online] = await Promise.all([
      contentCounts().catch(() => null),
      getMeta(META_LAST_PULL).catch(() => null),
      getMeta(META_TODAY).catch(() => null),
      isOnline().catch(() => false),
    ])
    setFacts([
      ['app', `${Constants.expoConfig?.name ?? 'Elfegn'} ${Constants.expoConfig?.version ?? ''}`],
      ['platform', `${Platform.OS} ${String(Platform.Version)}`],
      ['member', profile ? profile.id.slice(0, 8) : 'signed out'],
      ['language', profile?.ui_language ?? '—'],
      ['joined', profile?.joined_on ?? '—'],
      ['ministry today', ministryDate ?? today ?? '—'],
      ['online', String(online)],
      ['waiting to sync', String(queued)],
      ['last pull', lastPull ?? 'never'],
      ['content', counts ? `${counts.days} days · ${counts.books} books · ${counts.rounds} rounds` : '—'],
      ['streak', streak ? `${streak.current} (run ${streak.run}, best ${streak.best})` : '—'],
      [
        'restores',
        streak
          ? `${streak.restores.remaining} left of ${streak.restores.total}${streak.restores.unlocked ? '' : ' (locked)'}`
          : '—',
      ],
      ['log entries', String(entries.length)],
      ['simulating', simulations.length > 0 ? simulations.join(', ') : 'nothing'],
    ])
  }, [profile, today, queued, streak, entries.length, simulations.join('|')])

  useEffect(() => {
    void gather()
  }, [gather])

  const copyDiagnostics = async () => {
    const text = [
      ...facts.map(([k, v]) => `${k}: ${v}`),
      '',
      '--- last log entries ---',
      entriesAsText(getEntries().slice(-80)),
    ].join('\n')
    await Clipboard.setStringAsync(text)
    alert('Copied', 'The facts and the last 80 log entries are on the clipboard.')
  }

  const share = async (which: 'current' | 'previous') => {
    const outcome: ShareOutcome = await shareLogs(which, facts)
    if (outcome === 'empty') alert('Nothing to share', which === 'previous' ? 'There is no log from an earlier run.' : 'The log is empty.')
    else if (outcome === 'copied') alert('Copied', 'This device cannot share a file, so the log is on the clipboard.')
    else if (outcome === 'failed') alert('Could not share', 'Something went wrong sharing the log. The reason is in the log itself.')
  }

  const lock = async () => {
    await setUnlocked(false)
    router.back()
  }

  return (
    <View style={styles.screen}>
      <InkBackdrop variant="streak" />
      <ScrollView
        contentContainerStyle={{ paddingTop: insets.top, paddingBottom: insets.bottom + 48 }}
        showsVerticalScrollIndicator={false}
      >
        <ScreenHeader
          kicker="DEVELOPER TOOLS"
          language="en"
          variant="translucent"
          backLabel="Back"
          onBack={() => router.back()}
        />

        <Text style={styles.note}>
          This build carries the developer tools. A normal build does not contain any of this.
        </Text>

        <Link
          title="Simulate"
          body={simulations.length > 0
            ? `On: ${simulations.join(' · ')}`
            : 'No connection, a sign-in the server ended, unsent changes, a bad join code… without waiting or doing it for real.'}
          onPress={() => router.push('/dev/simulate')}
        />
        <Link title="Streak lab" body="Every streak case in a sandbox: read, skip days, restore, play the celebrations." onPress={() => router.push('/dev/streak-lab')} />
        <Link title={`Logs (${entries.length})`} body="Everything the app has done since it opened, with times: requests, sync, sign-in, screens, errors." onPress={() => router.push('/dev/logs')} />

        <View style={styles.card}>
          <Text style={styles.cardTitle}>THIS PHONE</Text>
          {facts.map(([k, v]) => (
            <View key={k} style={styles.fact}>
              <Text style={styles.factKey}>{k}</Text>
              <Text style={styles.factValue} selectable>{v}</Text>
            </View>
          ))}
        </View>

        <View style={styles.actions}>
          <Action label="Share logs (this run)" onPress={() => void share('current')} />
          {hasPreviousRun() && <Action label="Share logs (the run before)" onPress={() => void share('previous')} />}
          <Action label="Copy diagnostics" onPress={() => void copyDiagnostics()} />
          <Action label="Sync now (full)" onPress={() => void sync({ force: true, full: true }).then(gather)} />
          <Action label="Refresh facts" onPress={() => void gather()} />
          <Action label="Lock developer tools" onPress={() => void lock()} />
        </View>
      </ScrollView>
    </View>
  )
}

function Link({ title, body, onPress }: { title: string; body: string; onPress: () => void }) {
  return (
    <Pressable accessibilityRole="button" style={styles.link} onPress={onPress}>
      <Text style={styles.linkTitle}>{title}</Text>
      <Text style={styles.linkBody}>{body}</Text>
    </Pressable>
  )
}

function Action({ label, onPress }: { label: string; onPress: () => void }) {
  return (
    <Pressable accessibilityRole="button" style={styles.action} onPress={onPress}>
      <Text style={styles.actionText}>{label}</Text>
    </Pressable>
  )
}

const styles = themedStyles(() => StyleSheet.create({
  screen: { flex: 1, backgroundColor: theme.color.inkDarkest },
  note: { color: theme.color.onInkSecondary, fontSize: 12.5, marginHorizontal: 20, marginTop: 4, lineHeight: 18 },
  link: {
    marginHorizontal: 20,
    marginTop: 14,
    padding: 16,
    borderRadius: 16,
    backgroundColor: 'rgba(246,188,69,.12)',
    borderWidth: 1,
    borderColor: 'rgba(246,188,69,.28)',
    gap: 4,
  },
  linkTitle: { color: theme.color.onInkBright, fontSize: 16, fontWeight: '700' },
  linkBody: { color: theme.color.onInkSecondary, fontSize: 12.5, lineHeight: 18 },
  card: {
    marginHorizontal: 20,
    marginTop: 14,
    padding: 14,
    borderRadius: 16,
    backgroundColor: 'rgba(255,255,255,.06)',
    gap: 6,
  },
  cardTitle: { color: theme.color.onInkSecondary, fontSize: 11, letterSpacing: 1.2, fontWeight: '700', marginBottom: 4 },
  fact: { flexDirection: 'row', justifyContent: 'space-between', gap: 12 },
  factKey: { color: theme.color.onInkMuted, fontSize: 12.5 },
  factValue: { color: theme.color.onInkBright, fontSize: 12.5, flexShrink: 1, textAlign: 'right' },
  actions: { marginHorizontal: 20, marginTop: 14, gap: 8 },
  action: { padding: 14, borderRadius: 12, backgroundColor: 'rgba(255,255,255,.1)', alignItems: 'center' },
  actionText: { color: theme.color.onInkBright, fontSize: 14, fontWeight: '600' },
}))
