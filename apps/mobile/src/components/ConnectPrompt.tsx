import { useEffect, useRef, useState } from 'react'
import { BackHandler, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native'
import { LinearGradient } from 'expo-linear-gradient'
import Animated, { FadeIn } from 'react-native-reanimated'
import { router } from 'expo-router'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { AuthApiError, isAuthRetryableFetchError } from '@supabase/supabase-js'
import { Mascot } from './Mascot'
import { PrimaryButton } from './PrimaryButton'
import { Body } from './ui'
import { contentCounts } from '../data/repository'
import { connectNeed, type ConnectNeed, type ConnectReason } from '../lib/connect-need'
import { daysPastExpiry } from '../lib/lapsed-session'
import { translate, type StringKey } from '../lib/i18n'
import { log } from '../lib/log'
import { useProfile } from '../lib/profile'
import { useMetrics } from '../lib/responsive'
import { useSession } from '../lib/session'
import { useSimulated } from '../lib/simulated'
import { supabase } from '../lib/supabase'
import { fonts, theme, themedStyles } from '../lib/theme'
import { isOnline } from '../sync/sync'

/**
 * When the app opens and something is left that only a connection can fix, a whole screen says so,
 * once, with Elfie: turn your data on for a minute. Not anywhere else, and not again until the app is
 * next opened.
 *
 * "Left" is the point: by the time this looks, the app has already tried to renew the sign-in, send
 * what was waiting and download the study by itself. What it finds then is one of
 *
 * - the sign-in could not be renewed for four days or more (a stored one is being trusted),
 * - changes made on this phone have waited four days or more,
 * - the study has never finished downloading,
 *
 * or, differently, that the server ended the sign-in — the member is asked to sign in again. In every
 * case the screen can be dismissed, and everything on the phone stays readable and writable. It is a
 * request, never a gate. See `connect-need.ts` for the rules and `docs/OFFLINE.md` for the whole picture.
 */

const REASON_TEXT: Record<ConnectReason, StringKey> = {
  session: 'connectReasonSession',
  unsent: 'connectReasonUnsent',
  empty: 'connectReasonEmpty',
}

type Step = 'idle' | 'busy' | 'offline' | 'failed' | 'done'

export function ConnectPrompt() {
  const insets = useSafeAreaInsets()
  const { compact } = useMetrics()
  const { session, unverified, lapsed, loading: sessionLoading } = useSession()
  const { profile, startupSynced, contentDays, unsyncedDays, sync, retryStuck, language } = useProfile()
  const f = fonts(language)
  const t = (key: StringKey, vars?: Record<string, string | number>) => translate(key, language, vars)

  const [need, setNeed] = useState<ConnectNeed | null>(null)
  const [open, setOpen] = useState(false)
  const [step, setStep] = useState<Step>('idle')
  /** Decided once per run of the app: this is a request made at startup, not a standing banner. */
  const decided = useRef(false)

  /* The developer tools can pretend the sign-in has gone unrenewed for days. */
  const simulated = useSimulated()
  const inputs = {
    lapsed,
    unverified,
    daysPastExpiry: simulated?.session === 'unrenewed' ? simulated.unrenewedDays : daysPastExpiry(session),
    unsyncedDays,
    contentDays,
  }

  useEffect(() => {
    if (decided.current || sessionLoading || !session || !profile || !startupSynced) return
    decided.current = true
    const found = connectNeed(inputs)
    log.info('connect', found ? 'asking the member to connect' : 'nothing needs a connection', { ...inputs, need: found })
    if (found) {
      setNeed(found)
      setOpen(true)
    }
    // `inputs` is rebuilt every render; what it is made of is listed.
  }, [sessionLoading, session, profile, startupSynced, lapsed, unverified, unsyncedDays, contentDays])

  /* Asked for again from the developer tools: decided afresh from whatever is being simulated. */
  const shownBefore = useRef(simulated?.showConnect ?? 0)
  useEffect(() => {
    if (!simulated || simulated.showConnect === shownBefore.current) return
    shownBefore.current = simulated.showConnect
    decided.current = true
    const found = connectNeed(inputs)
    log.info('connect', 'asked for again by the developer tools', { ...inputs, need: found })
    setStep('idle')
    setNeed(found)
    setOpen(found !== null)
  }, [simulated?.showConnect])

  // The server can end the sign-in while this is on screen (renewing it is what finds out).
  useEffect(() => {
    if (lapsed && open) setNeed({ kind: 'signin' })
  }, [lapsed, open])

  // The back button is "Not now", as it is on any other screen that asks for something.
  useEffect(() => {
    if (!open) return undefined
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      setOpen(false)
      return true
    })
    return () => sub.remove()
  }, [open])

  if (!need || !open) return null

  const close = () => {
    log.info('connect', 'closed without connecting', { step })
    setOpen(false)
  }

  const syncNow = async () => {
    if (need.kind !== 'connect') return
    setStep('busy')
    log.info('connect', 'member asked to sync now', { reasons: need.reasons })
    if (!(await isOnline())) {
      log.info('connect', 'no connection yet')
      setStep('offline')
      return
    }
    try {
      if (need.reasons.includes('session')) {
        const { error } = await supabase.auth.refreshSession()
        if (error) {
          // The server saying no ends the sign-in, which the session provider turns into `lapsed`
          // and the effect above into the other screen. Anything else is the connection.
          if (error instanceof AuthApiError && error.status >= 400 && error.status < 500) {
            setStep('idle')
            return
          }
          setStep(isAuthRetryableFetchError(error) ? 'offline' : 'failed')
          return
        }
      }
      if (need.reasons.includes('unsent')) await retryStuck()
      const wantsContent = need.reasons.includes('empty')
      const result = await sync({ force: true, full: wantsContent })
      const downloaded = !wantsContent || ((await contentCounts().catch(() => null))?.days ?? 0) > 0
      const outcome = result.ok && downloaded ? 'done' : result.reason === 'offline' ? 'offline' : 'failed'
      log.info('connect', `sync from the connect screen: ${outcome}`, { ok: result.ok, reason: result.reason ?? null, downloaded })
      setStep(outcome)
    } catch (error) {
      log.error('connect', 'sync from the connect screen threw', error)
      setStep('failed')
    }
  }

  const signIn = () => {
    log.info('connect', 'going to sign in again')
    close()
    router.push('/sign-in')
  }

  const status =
    step === 'offline' ? t('syncOverdueOffline') : step === 'failed' ? t('syncOverdueFailed') : step === 'done' ? t('connectDone') : null
  const elfie = compact ? 112 : 150

  return (
    /*
     * A view over the app, not a native `Modal`. A Modal opened while the app is still finding its
     * first screen could leave Android with its dimmed window and none of the content, covering
     * everything and swallowing every touch until the app was closed. A view in the tree cannot
     * outlive the screen it belongs to, and "Not now" and the back button always reach it.
     */
    <Animated.View entering={FadeIn.duration(220)} style={styles.overlay}>
      <View style={styles.screen}>
        <LinearGradient colors={theme.gradient.inkWelcome} style={StyleSheet.absoluteFill} />
        <ScrollView
          contentContainerStyle={[styles.content, { paddingTop: insets.top + 24, paddingBottom: insets.bottom + 24 }]}
          showsVerticalScrollIndicator={false}
          bounces={false}
        >
          <View style={styles.middle}>
            <Mascot mood={step === 'done' ? 'pleased' : 'waiting'} size={elfie} />

            <Text style={[styles.title, { fontFamily: f.title }]} accessibilityRole="header">
              {need.kind === 'signin' ? t('signinTitle') : t('connectTitle')}
            </Text>
            <Body language={language} size={16} colour={theme.color.onInkSecondary} style={styles.body}>
              {need.kind === 'signin' ? t('signinBody') : t('connectBody')}
            </Body>

            {need.kind === 'connect' && (
              <View style={styles.reasons}>
                {need.reasons.map((reason) => (
                  <View key={reason} style={styles.reason}>
                    <View style={styles.dot} />
                    <Text style={[styles.reasonText, { fontFamily: f.ui }]}>
                      {t(REASON_TEXT[reason], { days: unsyncedDays })}
                    </Text>
                  </View>
                ))}
              </View>
            )}

            {status !== null && (
              <Text
                accessibilityLiveRegion="polite"
                style={[styles.status, step === 'done' && styles.statusDone, { fontFamily: f.ui }]}
              >
                {status}
              </Text>
            )}
          </View>

          <View style={styles.actions}>
            {need.kind === 'signin' ? (
              <PrimaryButton language={language} label={t('signinAction')} glow={false} arrow={false} onPress={signIn} />
            ) : step === 'done' ? (
              <PrimaryButton language={language} label={t('momentContinue')} glow={false} arrow={false} onPress={close} />
            ) : (
              <PrimaryButton
                language={language}
                label={step === 'busy' ? t('syncOverdueBusy') : t('syncOverdueAction')}
                glow={false}
                arrow={false}
                busy={step === 'busy'}
                enabled={step !== 'busy'}
                onPress={() => void syncNow()}
              />
            )}
            {step !== 'done' && (
              <Pressable accessibilityRole="button" style={styles.later} onPress={close}>
                <Text style={[styles.laterText, { fontFamily: f.label }]}>{t('notNow')}</Text>
              </Pressable>
            )}
          </View>
        </ScrollView>
      </View>
    </Animated.View>
  )
}

const styles = themedStyles(() => StyleSheet.create({
  overlay: { ...StyleSheet.absoluteFillObject, zIndex: 1000, elevation: 1000 },
  screen: { flex: 1, backgroundColor: theme.color.inkDeeper },
  content: { flexGrow: 1, paddingHorizontal: 26, width: '100%', maxWidth: 560, alignSelf: 'center' },
  middle: { flex: 1, justifyContent: 'center', alignItems: 'center', gap: 18, paddingVertical: 16 },
  title: { fontSize: 30, lineHeight: 37, color: theme.color.onInk, textAlign: 'center', marginTop: 10 },
  body: { textAlign: 'center' },
  reasons: { alignSelf: 'stretch', gap: 10, marginTop: 4 },
  reason: { flexDirection: 'row', alignItems: 'flex-start', gap: 12 },
  dot: { width: 7, height: 7, borderRadius: 4, marginTop: 7, backgroundColor: theme.color.accentBright },
  reasonText: { flex: 1, fontSize: 14.5, lineHeight: 21, color: theme.color.onInkSecondary },
  status: { fontSize: 14, lineHeight: 20, color: theme.color.onInkMuted, textAlign: 'center' },
  statusDone: { color: theme.color.accentBright },
  actions: { gap: 14 },
  later: { alignItems: 'center', paddingVertical: 8 },
  laterText: { fontSize: 13.5, color: theme.color.onInkMuted },
}))
