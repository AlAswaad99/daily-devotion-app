import AsyncStorage from '@react-native-async-storage/async-storage'
import { useRouter } from 'expo-router'
import { useCallback, useEffect, useMemo, useState } from 'react'
import { ActivityIndicator, ScrollView, StyleSheet, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { InkBackdrop } from '../src/components/Backdrop'
import { StreakBody } from '../src/components/StreakBody'
import { useRestoreFlow } from '../src/components/RestoreFlow'
import { ScreenHeader } from '../src/components/ui'
import { isStripLength, type StripLength } from '../src/lib/streak-days'
import {
  getAllCompletions,
  getScheduledDays,
  serverStreak,
  type ServerStreak,
} from '../src/data/repository'
import { useProfile } from '../src/lib/profile'
import { streakCells, type CellCompletion, type CellDay } from '../src/lib/streak-cells'
import { streakFace } from '../src/lib/streak-view'
import { theme, themedStyles } from '../src/lib/theme'
import { useScheme } from '../src/lib/theme-provider'
import { isOnline } from '../src/sync/sync'

/**
 * The streak: a flame, a number, and the month it was kept in.
 *
 * The flame is the screen. It is drawn rather than typed — three rounded squares that
 * flicker out of phase — because the same shape has to carry three states: burning,
 * fading, and gone out with smoke rising off it. An emoji could carry one.
 *
 * What the screen says and offers is decided by `StreakBody` from the streak alone; this file loads
 * the data and handles the one action that needs the server, restoring. docs/STREAK.md has the rules.
 */

/** The member's choice of 3 or 7 days, kept on this phone. */
const STRIP_KEY = 'abide.streakDays'

export default function Streak() {
  /* Re-render when the colour theme or scheme changes. */
  useScheme()
  const { profile, streak, today, language, t } = useProfile()
  const router = useRouter()
  const insets = useSafeAreaInsets()

  const [days, setDays] = useState<CellDay[]>([])
  const [completions, setCompletions] = useState<CellCompletion[]>([])
  const [server, setServer] = useState<ServerStreak | null>(null)
  const [online, setOnline] = useState(true)
  const [loading, setLoading] = useState(true)
  /** How many recent days the strip shows, and whether the full month is open instead. */
  const [stripLength, setStripLength] = useState<StripLength>(7)

  useEffect(() => {
    void AsyncStorage.getItem(STRIP_KEY)
      .then((stored) => {
        const n = Number(stored)
        if (isStripLength(n)) setStripLength(n)
      })
      .catch(() => {})
  }, [])

  const chooseStripLength = (next: StripLength) => {
    setStripLength(next)
    void AsyncStorage.setItem(STRIP_KEY, String(next)).catch(() => {})
  }

  // Local reads only: the calendar is as complete offline as it is online.
  const load = useCallback(async () => {
    const [scheduled, done, cached, connected] = await Promise.all([
      getScheduledDays(),
      getAllCompletions(),
      serverStreak(),
      isOnline(),
    ])
    setDays(scheduled.map((d) => ({ id: d.id, scheduled_date: d.date })))
    setCompletions(done.map((c) => ({ devotion_day_id: c.devotion_day_id, method: c.method })))
    setServer(cached)
    setOnline(connected)
    setLoading(false)
  }, [])

  useEffect(() => {
    void load()
  }, [load])

  const cells = useMemo(
    () => streakCells(days, completions, profile?.joined_on ?? null, today),
    [days, completions, profile, today],
  )

  // Saving a held streak spends shields the server owns, so it is the one action that cannot happen
  // offline; the flow says so when asked without a connection.
  const flow = useRestoreFlow({ summary: streak, online, after: load })

  if (loading || !profile) {
    return (
      <View style={styles.centered}>
        <InkBackdrop variant="streak" />
        <ActivityIndicator color={theme.color.accentBright} />
      </View>
    )
  }

  const totalCounted = completions.filter((c) => c.method !== 'backfill').length
  const face = streakFace(streak, today)

  return (
    <View style={styles.screen}>
      <InkBackdrop variant="streak" />

      <ScrollView
        contentContainerStyle={[
          styles.content,
          { paddingTop: insets.top, paddingBottom: insets.bottom + 40 },
        ]}
        showsVerticalScrollIndicator={false}
      >
        <ScreenHeader
          kicker={t('myStreak')}
          language={language}
          variant="translucent"
          backLabel={t('back')}
          onBack={() => router.back()}
        />

        <StreakBody
          summary={streak}
          face={face}
          best={Math.max(streak?.best ?? 0, server?.best ?? 0)}
          totalCounted={totalCounted}
          cells={cells}
          today={today}
          language={language}
          online={online}
          restoring={flow.busy}
          onRestore={flow.start}
          onOpenDay={(id) => router.push(`/day/${id}`)}
          stripLength={stripLength}
          onStripLength={chooseStripLength}
        />
      </ScrollView>

      {flow.ui}
    </View>
  )
}

const styles = themedStyles(() => StyleSheet.create({
  screen: { flex: 1, backgroundColor: theme.color.inkDarkest },
  centered: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  content: { paddingBottom: 40 },
}))
