import { useEffect } from 'react'
import { Pressable, StyleSheet, Text, View } from 'react-native'
import { router, usePathname } from 'expo-router'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { log } from '../lib/log'
import { useProfile } from '../lib/profile'
import { useSession } from '../lib/session'
import { activeSimulations, useSimulation } from './simulation'

/**
 * What the developer tools add on top of every screen, mounted once inside the providers: a badge while
 * anything is being simulated, and the app-level events nobody else logs (where the member is, and how
 * the sign-in and the profile are doing). Both are only in a build with the tools.
 */
export function DevOverlay() {
  return (
    <>
      <Telemetry />
      <SimulationBadge />
    </>
  )
}

function Telemetry() {
  const pathname = usePathname()
  const { session, loading: sessionLoading, unverified, lapsed } = useSession()
  const {
    profile, loading, today, todayStale, queued, stuck, unsyncedDays, startupSynced, contentDays, streak,
  } = useProfile()

  useEffect(() => {
    log.info('route', `→ ${pathname}`)
  }, [pathname])

  const expiresIn = session?.expires_at ? Math.round(session.expires_at - Date.now() / 1000) : null
  useEffect(() => {
    log.info('session', 'state', {
      loading: sessionLoading,
      signedIn: session !== null,
      unverified,
      lapsed,
      // Seconds until the access token ends; negative means it already has. The token itself is never logged.
      expiresInSeconds: expiresIn,
    })
    // `expiresIn` moves every second; it is read when something else changes.
  }, [sessionLoading, session?.user.id, unverified, lapsed])

  useEffect(() => {
    log.info('profile', 'state', {
      loading,
      hasProfile: profile !== null,
      today,
      todayStale,
      waitingToSync: queued,
      stuck,
      unsyncedDays,
      startupSynced,
      contentDays,
      streak: streak ? { current: streak.current, run: streak.run, best: streak.best } : null,
    })
  }, [loading, profile?.id, today, todayStale, queued, stuck, unsyncedDays, startupSynced, contentDays, streak?.current])

  return null
}

function SimulationBadge() {
  const insets = useSafeAreaInsets()
  const active = activeSimulations(useSimulation())
  if (active.length === 0) return null
  return (
    <View pointerEvents="box-none" style={[styles.wrap, { top: insets.top + 2 }]}>
      <Pressable accessibilityRole="button" style={styles.badge} onPress={() => router.push('/dev/simulate')}>
        <Text style={styles.text} numberOfLines={1}>
          SIMULATING · {active.join(' · ')}
        </Text>
      </Pressable>
    </View>
  )
}

const styles = StyleSheet.create({
  wrap: { position: 'absolute', left: 0, right: 0, alignItems: 'center', zIndex: 2000, elevation: 2000 },
  badge: {
    maxWidth: '92%',
    paddingVertical: 3,
    paddingHorizontal: 10,
    borderRadius: 10,
    backgroundColor: '#F6BC45',
  },
  text: { color: '#2b1d00', fontSize: 10.5, fontWeight: '700', letterSpacing: 0.3 },
})
