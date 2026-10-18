import { useCallback, useMemo, useState } from 'react'
import { Pressable, ScrollView, StyleSheet, Switch, Text, View } from 'react-native'
import { useRouter } from 'expo-router'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import type { Language } from '@abide/domain'
import { InkBackdrop } from '../components/Backdrop'
import { StreakBody } from '../components/StreakBody'
import { RestoreConfirm } from '../components/RestoreFlow'
import { StreakMomentView } from '../components/StreakMomentView'
import { ScreenHeader } from '../components/ui'
import { useProfile } from '../lib/profile'
import { streakCells } from '../lib/streak-cells'
import type { StripLength } from '../lib/streak-days'
import { restoredMoment, streakFace, streakMoment, type StreakMoment } from '../lib/streak-view'
import { theme, themedStyles } from '../lib/theme'
import { useScheme } from '../lib/theme-provider'
import {
  LAB_JOINED_ON, MOMENT_PREVIEWS, PRESETS, cycleDay, indexOfDay, labInput, labSummary, labWhere,
  nextDay, readToday, restoreHeld, setRoundLength, startRoundTomorrow, type LabState,
} from './streak-lab-model'

/**
 * The Streak lab — developer tools only.
 *
 * A sandbox for every streak case. It runs the real rules (`computeStreak`) and draws them with the
 * real screen (`StreakBody`) and the real celebration (`StreakMomentView`), over days that exist
 * only here: nothing is read from the account, saved, or sent. Pick a case, then read, let days pass,
 * restore, or tap a day to change what happened on it, and watch the screen respond.
 *
 * The notation under "The days" is the one in docs/STREAK.md, so a case from the document can be
 * checked here character for character.
 */

const ROUND_LENGTHS = [20, 30, 53, 60, 100]

export default function StreakLab() {
  useScheme()
  const router = useRouter()
  const insets = useSafeAreaInsets()
  const profile = useProfile()

  const [state, setState] = useState<LabState>(PRESETS[3]!.state)
  const [history, setHistory] = useState<LabState[]>([])
  const [hint, setHint] = useState(PRESETS[3]!.hint)
  const [online, setOnline] = useState(true)
  const [celebrate, setCelebrate] = useState(true)
  const [language, setLanguage] = useState<Language>(profile.language)
  const [moment, setMoment] = useState<StreakMoment | null>(null)
  const [asking, setAsking] = useState(false)
  const [stripLength, setStripLength] = useState<StripLength>(7)

  const summary = useMemo(() => labSummary(state), [state])
  const face = useMemo(() => streakFace(summary, labInput(state).today), [summary, state])
  const where = labWhere(state)

  const days = useMemo(() => {
    const { scheduled, completions } = labInput(state)
    return {
      days: scheduled.map((d) => ({ id: d.id, scheduled_date: d.date })),
      completions: completions.map((c) => ({ devotion_day_id: c.devotionDayId, method: c.method })),
    }
  }, [state])
  const today = labInput(state).today
  const cells = useMemo(
    () => streakCells(days.days, days.completions, LAB_JOINED_ON, today),
    [days, today],
  )

  const apply = useCallback(
    (next: LabState, showMoment = false) => {
      if (next === state) return
      setHistory((h) => [...h.slice(-49), state])
      setState(next)
      if (showMoment && celebrate) {
        const m = streakMoment(summary, labSummary(next))
        if (m) setMoment(m)
      }
    },
    [state, summary, celebrate],
  )

  const restore = () => {
    const held = summary.held
    if (!held) return
    const next = restoreHeld(state)
    apply(next)
    if (celebrate) setMoment(restoredMoment(labSummary(next), held.number))
  }

  const undo = () => {
    const previous = history.at(-1)
    if (!previous) return
    setHistory((h) => h.slice(0, -1))
    setState(previous)
  }

  const pick = (key: string) => {
    const preset = PRESETS.find((p) => p.key === key)!
    setHistory([])
    setState(preset.state)
    setHint(preset.hint)
  }

  return (
    <View style={styles.screen}>
      <InkBackdrop variant="streak" />
      <ScrollView
        contentContainerStyle={{ paddingTop: insets.top, paddingBottom: insets.bottom + 48 }}
        showsVerticalScrollIndicator={false}
      >
        <ScreenHeader
          kicker="STREAK LAB"
          language="en"
          variant="translucent"
          backLabel="Back"
          onBack={() => router.back()}
        />

        <Text style={styles.note}>
          The real rules and the real screen, over days that exist only here. Nothing is saved or sent.
        </Text>

        <Section title="Start from a case">
          <View style={styles.chips}>
            {PRESETS.map((p) => (
              <Chip key={p.key} label={p.label} onPress={() => pick(p.key)} />
            ))}
          </View>
          <Text style={styles.hint}>{hint}</Text>
        </Section>

        <Section title={`Day ${where.day} of ${where.of} · round ${where.round}`}>
          <Text style={styles.pattern} selectable>
            {state.pattern.slice(0, -1)}
            <Text style={styles.patternToday}>{state.pattern.slice(-1)}</Text>
          </Text>
          <Text style={styles.legend}>
            R read · . missed · b read late · x restored · _ today, not read yet. Tap a day below to change it.
          </Text>

          <View style={styles.row}>
            <Btn label="Read today" onPress={() => apply(readToday(state), true)} disabled={state.pattern.at(-1) !== '_'} primary />
            <Btn label="Next day" onPress={() => apply(nextDay(state))} />
            <Btn label="Read + next" onPress={() => apply(nextDay(readToday(state)), true)} />
          </View>
          <View style={styles.row}>
            <Btn label={summary.held ? `Use shields (${summary.held.missedDays})` : 'Use shields'} onPress={() => setAsking(true)} disabled={!summary.held || !online} />
            <Btn label="Undo" onPress={undo} disabled={history.length === 0} />
          </View>

          <Text style={styles.label}>Round length</Text>
          <View style={styles.chips}>
            {ROUND_LENGTHS.map((n) => (
              <Chip
                key={n}
                label={`${n} days`}
                on={state.rounds.length === 1 && state.rounds[0] === n}
                onPress={() => apply(setRoundLength(state, n))}
              />
            ))}
            <Chip label="New round tomorrow (40)" onPress={() => apply(startRoundTomorrow(state, 40))} />
          </View>
        </Section>

        <Section title="Pretend">
          <ToggleRow label="Online (using shields needs a connection)" value={online} onChange={setOnline} />
          <ToggleRow label="Celebrate when a day adds to the streak" value={celebrate} onChange={setCelebrate} />
          <ToggleRow label="Amharic" value={language === 'am'} onChange={(v) => setLanguage(v ? 'am' : 'en')} />
        </Section>

        <Section title="Preview a celebration">
          <View style={styles.chips}>
            {MOMENT_PREVIEWS.map((p) => (
              <Chip key={p.key} label={p.label} onPress={() => setMoment(p.moment)} />
            ))}
          </View>
        </Section>

        <Section title="What the rules say">
          <Facts
            rows={[
              ['stage', face.stage],
              ['streak number', summary.current],
              ['straight days (run)', summary.run],
              ['best', summary.best],
              ['round', `${summary.restores.roundDays} days → pool of ${summary.restores.total}`],
              ['restores unlocked', String(summary.restores.unlocked)],
              ['restores used / left', `${summary.restores.used} / ${summary.restores.remaining}`],
              [
                'held',
                summary.held
                  ? `${summary.held.number}-day streak, ${summary.held.missedDays} missed → ${summary.held.restoredTo}`
                  : 'none',
              ],
              ['missed dates', summary.missedDates.length],
            ]}
          />
        </Section>

        <View style={styles.divider}>
          <Text style={styles.dividerText}>The Streak screen, as a member sees it</Text>
        </View>

        <StreakBody
          summary={summary}
          face={face}
          best={summary.best}
          totalCounted={days.completions.filter((c) => c.method !== 'backfill').length}
          cells={cells}
          today={today}
          language={language}
          online={online}
          restoring={false}
          onRestore={() => setAsking(true)}
          onOpenDay={(id) => apply(cycleDay(state, indexOfDay(id)))}
          stripLength={stripLength}
          onStripLength={setStripLength}
        />
      </ScrollView>

      {summary.held && (
        <RestoreConfirm
          visible={asking}
          held={summary.held}
          remaining={summary.restores.remaining}
          language={language}
          onConfirm={() => {
            setAsking(false)
            restore()
          }}
          onCancel={() => setAsking(false)}
        />
      )}
      <StreakMomentView moment={moment} language={language} onClose={() => setMoment(null)} />
    </View>
  )
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <View style={styles.section}>
      <Text style={styles.sectionTitle}>{title.toUpperCase()}</Text>
      {children}
    </View>
  )
}

function Chip({ label, onPress, on = false }: { label: string; onPress: () => void; on?: boolean }) {
  return (
    <Pressable accessibilityRole="button" style={[styles.chip, on && styles.chipOn]} onPress={onPress}>
      <Text style={[styles.chipText, on && styles.chipTextOn]}>{label}</Text>
    </Pressable>
  )
}

function Btn({
  label, onPress, disabled = false, primary = false,
}: { label: string; onPress: () => void; disabled?: boolean; primary?: boolean }) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ disabled }}
      disabled={disabled}
      style={[styles.btn, primary && styles.btnPrimary, disabled && styles.btnOff]}
      onPress={onPress}
    >
      <Text style={[styles.btnText, primary && styles.btnTextPrimary]}>{label}</Text>
    </Pressable>
  )
}

function ToggleRow({ label, value, onChange }: { label: string; value: boolean; onChange: (v: boolean) => void }) {
  return (
    <View style={styles.toggle}>
      <Text style={styles.toggleLabel}>{label}</Text>
      <Switch value={value} onValueChange={onChange} />
    </View>
  )
}

function Facts({ rows }: { rows: Array<[string, string | number]> }) {
  return (
    <View style={styles.facts}>
      {rows.map(([k, v]) => (
        <View key={k} style={styles.fact}>
          <Text style={styles.factKey}>{k}</Text>
          <Text style={styles.factValue}>{String(v)}</Text>
        </View>
      ))}
    </View>
  )
}

const styles = themedStyles(() => StyleSheet.create({
  screen: { flex: 1, backgroundColor: theme.color.inkDarkest },
  note: { color: theme.color.onInkSecondary, fontSize: 12.5, marginHorizontal: 20, marginTop: 4, lineHeight: 18 },
  section: {
    marginHorizontal: 20,
    marginTop: 16,
    padding: 14,
    borderRadius: 16,
    backgroundColor: 'rgba(255,255,255,.06)',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,.06)',
    gap: 10,
  },
  sectionTitle: { color: theme.color.onInkSecondary, fontSize: 11, letterSpacing: 1.2, fontWeight: '700' },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: {
    paddingVertical: 8,
    paddingHorizontal: 12,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,.2)',
  },
  chipOn: { backgroundColor: theme.color.flame, borderColor: theme.color.flame },
  chipText: { color: theme.color.onInkBright, fontSize: 12.5 },
  chipTextOn: { color: theme.color.inkDeep, fontWeight: '700' },
  hint: { color: theme.color.onInkSecondary, fontSize: 12.5, lineHeight: 18 },
  pattern: { color: theme.color.onInkBright, fontSize: 15, fontFamily: 'monospace', letterSpacing: 1.5, lineHeight: 22 },
  patternToday: { color: theme.color.flame, fontWeight: '700' },
  legend: { color: theme.color.onInkMuted, fontSize: 11.5, lineHeight: 16 },
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  label: { color: theme.color.onInkSecondary, fontSize: 12, marginTop: 4 },
  btn: {
    paddingVertical: 10,
    paddingHorizontal: 14,
    borderRadius: 12,
    backgroundColor: 'rgba(255,255,255,.1)',
  },
  btnPrimary: { backgroundColor: theme.color.flame },
  btnOff: { opacity: 0.4 },
  btnText: { color: theme.color.onInkBright, fontSize: 13.5, fontWeight: '600' },
  btnTextPrimary: { color: theme.color.inkDeep },
  toggle: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12 },
  toggleLabel: { color: theme.color.onInkBright, fontSize: 13, flex: 1 },
  facts: { gap: 4 },
  fact: { flexDirection: 'row', justifyContent: 'space-between', gap: 12 },
  factKey: { color: theme.color.onInkMuted, fontSize: 12.5 },
  factValue: { color: theme.color.onInkBright, fontSize: 12.5, flexShrink: 1, textAlign: 'right' },
  divider: { marginTop: 22, marginHorizontal: 20, borderTopWidth: 1, borderColor: 'rgba(255,255,255,.12)', paddingTop: 12 },
  dividerText: { color: theme.color.onInkMuted, fontSize: 11.5, textAlign: 'center', letterSpacing: 0.6 },
}))
