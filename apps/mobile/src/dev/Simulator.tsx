import type { ReactNode } from 'react'
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native'
import { useRouter } from 'expo-router'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { InkBackdrop } from '../components/Backdrop'
import { ScreenHeader } from '../components/ui'
import { theme, themedStyles } from '../lib/theme'
import { useScheme } from '../lib/theme-provider'
import {
  activeSimulations, getSimulation, QUIET, resetSimulation, simulate, SLOW_MS, useSimulation,
  type JoinMode, type NetworkMode, type SessionMode, type SignInMode,
} from './simulation'

/**
 * Situations the app is hard to get into for real, one tap away.
 *
 * Each switch changes what the app is told, not what it does (see `simulation.ts`), so the screens
 * you then open are the real ones in the real state. Everything resets when the app is closed, and a
 * badge at the top of every screen says while something is on.
 */

const NETWORK: Array<[NetworkMode, string, string]> = [
  ['online', 'As it really is', 'No simulation.'],
  ['offline', 'No connection', 'Airplane mode: the phone knows it has no connection, and every request fails at once.'],
  ['dead', 'Connected, nothing answers', `Wi-Fi with no internet: it looks connected, and each request waits ${SLOW_MS / 1000} s, then fails.`],
  ['slow', 'Slow server', `Every request waits an extra ${SLOW_MS / 1000} s, then goes through. Shows busy states.`],
  ['failing', 'Server errors', 'Every request is answered with a 503 after a moment. Shows the "could not finish" states.'],
]

const SESSION: Array<[SessionMode, string, string]> = [
  ['normal', 'As it really is', 'No simulation.'],
  ['unrenewed', 'Not renewed for some days', 'The phone could not renew the stored sign-in. Four days or more asks to connect.'],
  ['lapsed', 'Ended by the server', 'The account was removed or access revoked: "Sign in again", nothing is sent.'],
]

const SIGN_IN: Array<[SignInMode, string, string]> = [
  ['normal', 'As it really is', 'No simulation.'],
  ['not-linked', 'Phone not linked to Telegram', 'The sign-in screen asks to activate Telegram first.'],
  ['otp-expired', 'Code expired or wrong', 'Entering the sign-in code is refused as expired.'],
]

const JOIN: Array<[JoinMode, string, string]> = [
  ['normal', 'As it really is', 'No simulation.'],
  ['unknown', 'Unknown join code', 'The server says it has never heard of it.'],
  ['expired', 'Expired join code', 'The server says the code expired.'],
  ['exhausted', 'Used-up join code', 'The server says the code has been used.'],
  ['account-gone', 'Account no longer exists', 'The signed-in account is gone from the server: signs out.'],
]

export default function Simulator() {
  useScheme()
  const router = useRouter()
  const insets = useSafeAreaInsets()
  const sim = useSimulation()
  const active = activeSimulations(sim)

  /** Shows the startup Connect screen for one situation, leaving the connection as it is. */
  const showConnect = (change: Partial<typeof sim>) =>
    simulate({
      session: 'normal',
      unrenewedDays: 5,
      unsentDays: null,
      emptyStudy: false,
      ...change,
      showConnect: getSimulation().showConnect + 1,
    })

  return (
    <View style={styles.screen}>
      <InkBackdrop variant="streak" />
      <ScrollView
        contentContainerStyle={{ paddingTop: insets.top, paddingBottom: insets.bottom + 48 }}
        showsVerticalScrollIndicator={false}
      >
        <ScreenHeader
          kicker="SIMULATE"
          language="en"
          variant="translucent"
          backLabel="Back"
          onBack={() => router.back()}
        />
        <Text style={styles.note}>
          Pretend a situation, then use the app as normal. Nothing is changed on the server or the phone's data; it
          all resets when the app is closed.
        </Text>

        <View style={[styles.status, active.length > 0 && styles.statusOn]}>
          <Text style={styles.statusText}>
            {active.length > 0 ? `On: ${active.join(' · ')}` : 'Nothing is being simulated.'}
          </Text>
          {active.length > 0 && <Button label="Reset everything" onPress={resetSimulation} />}
        </View>

        <Section title="SHOW NOW" body="Opens the real screen in the situation it is for.">
          <Button label="Connect screen · sign-in needs renewing" onPress={() => showConnect({ session: 'unrenewed' })} />
          <Button label="Connect screen · changes waiting 5 days" onPress={() => showConnect({ unsentDays: 5 })} />
          <Button label="Connect screen · study never downloaded" onPress={() => showConnect({ emptyStudy: true })} />
          <Button
            label="Connect screen · all three"
            onPress={() => showConnect({ session: 'unrenewed', unsentDays: 5, emptyStudy: true })}
          />
          <Button label="Connect screen · sign in again" onPress={() => showConnect({ session: 'lapsed' })} />
          <Button
            label="Settings · the 'changes are waiting' banner"
            onPress={() => {
              simulate({ unsentDays: 5 })
              router.push('/settings')
            }}
          />
          <Button
            label="Sign-in screen"
            onPress={() => {
              simulate({ session: 'lapsed' })
              router.push('/sign-in')
            }}
          />
          <Button
            label="Welcome screen"
            onPress={() => {
              simulate({ session: 'lapsed' })
              router.push('/welcome')
            }}
          />
          <Button label="Join-code step of onboarding" onPress={() => router.push('/onboarding?restart=1')} />
          <Button label="Streak lab (then turn on 'No connection' and press Restore)" onPress={() => router.push('/dev/streak-lab')} />
        </Section>

        <Section title="CONNECTION" body="Acts on every request the app makes to the server.">
          {NETWORK.map(([value, label, hint]) => (
            <Option key={value} on={sim.network === value} label={label} hint={hint} onPress={() => simulate({ network: value })} />
          ))}
        </Section>

        <Section title="STORED SIGN-IN" body="What the phone believes about the sign-in it holds.">
          {SESSION.map(([value, label, hint]) => (
            <Option key={value} on={sim.session === value} label={label} hint={hint} onPress={() => simulate({ session: value })} />
          ))}
          {sim.session === 'unrenewed' && (
            <Stepper
              label="Days not renewed"
              value={sim.unrenewedDays}
              onChange={(n) => simulate({ unrenewedDays: Math.max(0, n) })}
            />
          )}
        </Section>

        <Section title="WAITING ON THE SERVER" body="What the phone says is still owed, or still missing.">
          <Option
            on={sim.unsentDays !== null}
            label="Changes waiting to be sent"
            hint="Shows the oldest unsent change as this many days old. Four or more asks to sync."
            onPress={() => simulate({ unsentDays: sim.unsentDays === null ? 5 : null })}
          />
          {sim.unsentDays !== null && (
            <Stepper label="Days waiting" value={sim.unsentDays} onChange={(n) => simulate({ unsentDays: Math.max(0, n) })} />
          )}
          <Option
            on={sim.emptyStudy}
            label="Study never downloaded"
            hint="Shows the phone as holding no devotion days at all."
            onPress={() => simulate({ emptyStudy: !sim.emptyStudy })}
          />
        </Section>

        <Section title="SIGNING IN" body="What the server says on the sign-in screen.">
          {SIGN_IN.map(([value, label, hint]) => (
            <Option key={value} on={sim.signIn === value} label={label} hint={hint} onPress={() => simulate({ signIn: value })} />
          ))}
        </Section>

        <Section title="JOINING" body="What the server says when the join code is submitted at the end of onboarding.">
          {JOIN.map(([value, label, hint]) => (
            <Option key={value} on={sim.join === value} label={label} hint={hint} onPress={() => simulate({ join: value })} />
          ))}
        </Section>

        <Text style={styles.note}>
          The same switches are in the log: every change is recorded, and shared logs list what was being simulated.
        </Text>
        <View style={styles.footer}>
          <Button label="Reset everything" onPress={() => simulate({ ...QUIET, showConnect: getSimulation().showConnect })} />
        </View>
      </ScrollView>
    </View>
  )
}

function Section({ title, body, children }: { title: string; body: string; children: ReactNode }) {
  return (
    <View style={styles.card}>
      <Text style={styles.cardTitle}>{title}</Text>
      <Text style={styles.cardBody}>{body}</Text>
      <View style={styles.list}>{children}</View>
    </View>
  )
}

function Option({ on, label, hint, onPress }: { on: boolean; label: string; hint: string; onPress: () => void }) {
  return (
    <Pressable accessibilityRole="button" accessibilityState={{ selected: on }} style={[styles.option, on && styles.optionOn]} onPress={onPress}>
      <View style={[styles.dot, on && styles.dotOn]} />
      <View style={styles.optionText}>
        <Text style={styles.optionLabel}>{label}</Text>
        <Text style={styles.optionHint}>{hint}</Text>
      </View>
    </Pressable>
  )
}

function Stepper({ label, value, onChange }: { label: string; value: number; onChange: (n: number) => void }) {
  return (
    <View style={styles.stepper}>
      <Text style={styles.optionLabel}>{label}</Text>
      <View style={styles.stepperButtons}>
        <Pressable accessibilityRole="button" accessibilityLabel="fewer" style={styles.step} onPress={() => onChange(value - 1)}>
          <Text style={styles.stepText}>−</Text>
        </Pressable>
        <Text style={styles.stepValue}>{value}</Text>
        <Pressable accessibilityRole="button" accessibilityLabel="more" style={styles.step} onPress={() => onChange(value + 1)}>
          <Text style={styles.stepText}>+</Text>
        </Pressable>
      </View>
    </View>
  )
}

function Button({ label, onPress }: { label: string; onPress: () => void }) {
  return (
    <Pressable accessibilityRole="button" style={styles.button} onPress={onPress}>
      <Text style={styles.buttonText}>{label}</Text>
    </Pressable>
  )
}

const styles = themedStyles(() => StyleSheet.create({
  screen: { flex: 1, backgroundColor: theme.color.inkDarkest },
  note: { color: theme.color.onInkSecondary, fontSize: 12.5, marginHorizontal: 20, marginTop: 4, lineHeight: 18 },
  status: {
    marginHorizontal: 20,
    marginTop: 14,
    padding: 14,
    borderRadius: 16,
    backgroundColor: 'rgba(255,255,255,.06)',
    gap: 10,
  },
  statusOn: { backgroundColor: 'rgba(246,188,69,.14)', borderWidth: 1, borderColor: 'rgba(246,188,69,.35)' },
  statusText: { color: theme.color.onInkBright, fontSize: 13, lineHeight: 18 },
  card: { marginHorizontal: 20, marginTop: 14, padding: 14, borderRadius: 16, backgroundColor: 'rgba(255,255,255,.06)', gap: 4 },
  cardTitle: { color: theme.color.onInkSecondary, fontSize: 11, letterSpacing: 1.2, fontWeight: '700' },
  cardBody: { color: theme.color.onInkMuted, fontSize: 12, lineHeight: 17, marginBottom: 6 },
  list: { gap: 8 },
  option: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 12,
    padding: 12,
    borderRadius: 12,
    backgroundColor: 'rgba(255,255,255,.05)',
    borderWidth: 1,
    borderColor: 'transparent',
  },
  optionOn: { backgroundColor: 'rgba(246,188,69,.14)', borderColor: 'rgba(246,188,69,.4)' },
  dot: { width: 16, height: 16, borderRadius: 8, borderWidth: 2, borderColor: 'rgba(255,255,255,.35)', marginTop: 2 },
  dotOn: { borderColor: '#F6BC45', backgroundColor: '#F6BC45' },
  optionText: { flex: 1, gap: 2 },
  optionLabel: { color: theme.color.onInkBright, fontSize: 14, fontWeight: '600' },
  optionHint: { color: theme.color.onInkMuted, fontSize: 12, lineHeight: 17 },
  stepper: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 12, paddingVertical: 6 },
  stepperButtons: { flexDirection: 'row', alignItems: 'center', gap: 14 },
  step: { width: 38, height: 38, borderRadius: 19, backgroundColor: 'rgba(255,255,255,.12)', alignItems: 'center', justifyContent: 'center' },
  stepText: { color: theme.color.onInkBright, fontSize: 20, lineHeight: 24 },
  stepValue: { color: theme.color.onInkBright, fontSize: 16, fontWeight: '700', minWidth: 22, textAlign: 'center' },
  button: { padding: 13, borderRadius: 12, backgroundColor: 'rgba(255,255,255,.1)', alignItems: 'center' },
  buttonText: { color: theme.color.onInkBright, fontSize: 13.5, fontWeight: '600', textAlign: 'center' },
  footer: { marginHorizontal: 20, marginTop: 14 },
}))
