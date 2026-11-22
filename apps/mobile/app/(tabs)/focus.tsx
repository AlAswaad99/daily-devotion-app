import { useFocusEffect, useRouter } from 'expo-router'
import { useCallback, useEffect, useRef, useState } from 'react'
import AsyncStorage from '@react-native-async-storage/async-storage'
import { AppState, Platform, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import Svg, {
  Circle,
  Defs,
  LinearGradient,
  RadialGradient as RNRadialGradient,
  Stop,
  Text as SvgText,
} from 'react-native-svg'
import * as focus from '../../modules/temuagn-focus'
import { InkBackdrop } from '../../src/components/Backdrop'
import { CustomTimeSheet } from '../../src/components/CustomTimeSheet'
import { Icon } from '../../src/components/Icon'
import { Kicker } from '../../src/components/ui'
import { getCompletion, getDayForDate } from '../../src/data/repository'
import { endSession, startSession } from '../../src/data/prayer'
import { alert } from '../../src/lib/alert'
import { useCustomPresets } from '../../src/lib/focus-presets'
import { cancelFocusDone, scheduleFocusDone } from '../../src/lib/focus-notice'
import { lineHeightFor } from '../../src/lib/i18n'
import { log } from '../../src/lib/log'
import { useNavVisibility } from '../../src/lib/nav-visibility'
import { useProfile } from '../../src/lib/profile'
import { fonts, theme, themedStyles, tint } from '../../src/lib/theme'
import { useScheme } from '../../src/lib/theme-provider'

/**
 * Focus — a bounded, intentional prayer session.
 *
 * Separate from study on purpose, and it never touches the streak. Prayer is tracked
 * and shown; scoring it would change what it is for, and a member who prays daily but
 * reads irregularly should not be handed a streak they have not kept.
 *
 * Leaving the app is recorded, not punished. The spec's words for what it should feel
 * like are "no punishment, just a mirror" — so an interrupted session still counts as
 * a session, and the count is stated plainly afterwards rather than scolded about.
 *
 * Visually this is the design's ink screen: the timer is the whole page, the controls
 * sit under it, and the bottom nav slides away while a session runs so there is nothing
 * to leave for.
 */

/** The design's three. Five is a breath, twenty-five is a discipline. */
const PRESETS = [5, 15, 25]

/** The running session's id and length, kept so a screen that is rebuilt can pick it back up. */
const ACTIVE_KEY = 'abide.focus.active'

const mmss = (seconds: number) => {
  const s = Math.max(0, Math.round(seconds))
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`
}

export default function Focus() {
  /* Re-render when the colour theme or scheme changes. */
  useScheme()
  const { t, language, today } = useProfile()
  const router = useRouter()
  const insets = useSafeAreaInsets()
  const { setHidden } = useNavVisibility()

  const [minutes, setMinutes] = useState(15)
  const customs = useCustomPresets()
  const [customOpen, setCustomOpen] = useState(false)
  const [sessionId, setSessionId] = useState<string | null>(null)
  const [remaining, setRemaining] = useState(0)
  const [interruptions, setInterruptions] = useState(0)
  const [finished, setFinished] = useState<{ seconds: number; interruptions: number } | null>(
    null,
  )

  const [canSilence, setCanSilence] = useState(false)
  const [repaired, setRepaired] = useState(false)
  /** After a session: is there still a devotion to read today? Then that is the next step. */
  const [devotionToRead, setDevotionToRead] = useState(false)

  useEffect(() => {
    if (!finished || !today) {
      setDevotionToRead(false)
      return
    }
    let cancelled = false
    void (async () => {
      const day = await getDayForDate(today)
      const done = day ? (await getCompletion(day.id)) !== null : true
      if (!cancelled) setDevotionToRead(day !== null && !day.locked && !done)
    })()
    return () => {
      cancelled = true
    }
  }, [finished, today])

  /*
   * The end time, not a countdown that ticks down.
   *
   * A per-second decrement drifts and, worse, stops entirely while the screen is off
   * — so a member who pockets the phone mid-prayer would come back to a timer that
   * had barely moved. Anchoring to a wall-clock deadline makes the display a
   * function of real time, which is what someone praying actually experiences.
   */
  const endsAt = useRef<number | null>(null)
  const running = sessionId !== null

  /*
   * Read by the repair check, which runs whenever this tab regains focus — including
   * when a member switches to Devotions mid-prayer and comes back. Without this it
   * would cheerfully un-silence the phone underneath a session that is still going.
   */
  const runningRef = useRef(false)
  runningRef.current = running

  useFocusEffect(
    useCallback(() => {
      setCanSilence(focus.canSilence())

      /*
       * The check that matters more than the feature.
       *
       * If a previous session ended by being killed — home button then a low-memory
       * reclaim, a swipe from recents an OEM did not report, a flat battery — the
       * phone may still be silenced. This notices and puts it back, and says so,
       * because a member who missed calls deserves to know why rather than to have
       * it quietly corrected.
       */
      if (!runningRef.current && focus.repair()) {
        log.info('focus', 'restored Do Not Disturb left on by an earlier session')
        setRepaired(true)
      }
    }, []),
  )

  /*
   * A session that outlived this screen. Android can rebuild the activity under a running
   * session (a rotation, a language change, "don't keep activities"), and the service carries on
   * silencing the phone while this screen, starting from nothing, would show no session and no
   * way to end it. The service knows when it ends; the id and length were written down at the start.
   */
  useEffect(() => {
    const deadline = focus.activeDeadline()
    if (deadline <= Date.now()) return
    void AsyncStorage.getItem(ACTIVE_KEY)
      .then((raw) => {
        if (!raw || runningRef.current) return
        const saved = JSON.parse(raw) as { id: string; minutes: number }
        endsAt.current = deadline
        setMinutes(saved.minutes)
        setRemaining(Math.max(0, (deadline - Date.now()) / 1000))
        setSessionId(saved.id)
      })
      .catch(() => {})
  }, [])

  /* Coming back from Android's settings screen, what was granted has changed. */
  useEffect(() => {
    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'active') setCanSilence(focus.canSilence())
    })
    return () => sub.remove()
  }, [])

  /* The nav slides away for the length of a session, and comes back with it. */
  useEffect(() => {
    setHidden(running)
  }, [running, setHidden])

  /*
   * Always give the bar back the moment this tab loses focus, not just on
   * unmount — React Navigation keeps a tab screen mounted when you switch
   * away from it rather than unmounting it, so an unmount-only reset left
   * the nav hidden on every other tab if you left mid-session without
   * stopping it first.
   */
  useFocusEffect(useCallback(() => () => setHidden(false), [setHidden]))

  const stop = useCallback(
    async (completed: boolean) => {
      const id = sessionId
      if (!id) return
      const total = minutes * 60
      const left = endsAt.current ? Math.max(0, (endsAt.current - Date.now()) / 1000) : 0
      const elapsed = completed ? total : total - left

      setSessionId(null)
      endsAt.current = null
      focus.endSession()
      void AsyncStorage.removeItem(ACTIVE_KEY).catch(() => {})
      /*
       * The end-of-session notice is for someone who is not looking. Ending by hand, or
       * finishing with the app in front, has already said it; finishing in the background
       * is the case it exists for, so it is left to arrive.
       */
      if (!completed || AppState.currentState === 'active') void cancelFocusDone()
      setFinished({ seconds: elapsed, interruptions })

      await endSession(id, elapsed, completed, interruptions)
    },
    [sessionId, minutes, interruptions],
  )

  /*
   * Ending early asks once, and says what it does to progress: nothing is lost either way, the
   * session is kept with the time actually prayed.
   */
  const confirmEnd = useCallback(() => {
    const left = endsAt.current ? Math.max(0, (endsAt.current - Date.now()) / 1000) : 0
    const elapsed = minutes * 60 - left
    alert(t('focusEndTitle'), t('focusEndBody', { time: mmss(elapsed) }), [
      { text: t('focusKeepPraying'), style: 'cancel' },
      { text: t('focusEnd'), onPress: () => void stop(false) },
    ])
  }, [minutes, stop, t])

  // The clock. A second is plenty; nothing here is animated frame by frame.
  useEffect(() => {
    if (!running) return
    const tick = () => {
      const left = endsAt.current ? (endsAt.current - Date.now()) / 1000 : 0
      setRemaining(Math.max(0, left))
      if (left <= 0) void stop(true)
    }
    tick()
    const timer = setInterval(tick, 1000)
    return () => clearInterval(timer)
  }, [running, stop])

  /*
   * Leave-detection.
   *
   * This is the whole of what the spec promises on both platforms, and it is
   * deliberately modest: the app can tell it stopped being in front of you. It cannot
   * tell whether you took a call, checked a message, or put the phone down to kneel.
   * So it counts, and says how many times, and draws no conclusion.
   */
  useEffect(() => {
    if (!running) return
    const sub = AppState.addEventListener('change', (next) => {
      if (next === 'background') setInterruptions((n) => n + 1)
    })
    return () => sub.remove()
  }, [running])

  const begin = async () => {
    setFinished(null)
    setRepaired(false)
    setInterruptions(0)
    endsAt.current = Date.now() + minutes * 60 * 1000
    setRemaining(minutes * 60)
    // The service owns the session from here: it holds the deadline, silences the
    // phone, and restores it whatever becomes of this JavaScript.
    focus.beginSession(minutes * 60 * 1000, {
      title: t('focusServiceTitle'),
      silenced: t('focusServiceSilenced'),
      plain: t('focusServicePlain'),
    })
    void scheduleFocusDone({
      endsAt: endsAt.current,
      title: t('focusDoneNoticeTitle'),
      body: t('focusDoneNoticeBody', { n: minutes }),
    })
    const id = await startSession()
    void AsyncStorage.setItem(ACTIVE_KEY, JSON.stringify({ id, minutes })).catch(() => {})
    setSessionId(id)
  }

  const f = fonts(language)
  const progress = running ? 1 - remaining / (minutes * 60) : 0
  const clock = mmss(running ? remaining : minutes * 60)

  return (
    <View style={styles.screen}>
      <InkBackdrop variant="focus" />

      <Pressable
        accessibilityRole="button"
        accessibilityLabel={t('back')}
        hitSlop={10}
        style={[styles.close, { top: insets.top }]}
        onPress={() => router.replace('/')}
      >
        <Text style={styles.closeGlyph}>✕</Text>
      </Pressable>

      {/* Session history and totals live one tap away, not on the screen someone
          opens to sit still for a few minutes. */}
      {!running && (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={t('focusHistory')}
          hitSlop={10}
          style={[styles.info, { top: insets.top }]}
          onPress={() => router.push('/focus-history')}
        >
          <Icon name="info" size={19} colour={tint('#d5e0b5')} />
        </Pressable>
      )}

      <ScrollView
        contentContainerStyle={[
          styles.page,
          {
            paddingTop: insets.top + 2,
            paddingBottom: insets.bottom + theme.layout.navClearance,
          },
        ]}
        showsVerticalScrollIndicator={false}
      >
        <Kicker
          language={language}
          size={12}
          tracking={3}
          colour={theme.color.onInkSecondary}
          style={styles.kicker}
        >
          {t('focusWord')} · {minutes} {t('minShort')}
        </Kicker>
        <Text
          style={[
            styles.quote,
            { fontFamily: f.italic, lineHeight: lineHeightFor(language, 15) },
          ]}
        >
          {t('focusQuote')}
        </Text>

        <View style={styles.clockBlock}>
          {/*
           * The timer is drawn as vector text so it can carry a gradient. React Native
           * cannot fill glyphs with anything but a flat colour, and this number is the
           * whole screen — a flat lime would be a different design, not a smaller one.
           */}
          <Svg width="100%" height={132} viewBox="0 0 366 132">
            <Defs>
              <LinearGradient id="timer" x1="0" y1="0" x2="0" y2="1">
                <Stop offset="0" stopColor={tint('#EAF4C0')} />
                <Stop offset="0.55" stopColor={tint('#A9C86A')} />
                <Stop offset="1" stopColor={tint('#5E7E33')} />
              </LinearGradient>
            </Defs>
            <SvgText
              x="183"
              y="110"
              textAnchor="middle"
              fontSize="138"
              fontFamily={f.numeric}
              fill="url(#timer)"
            >
              {clock}
            </SvgText>
          </Svg>

          <View style={styles.bar}>
            <View style={[styles.barFill, { width: `${Math.round(progress * 100)}%` }]} />
          </View>

          {running && interruptions > 0 && (
            <Text style={[styles.away, { fontFamily: f.ui }]}>
              {t('focusSteppedAway')} {interruptions}
            </Text>
          )}
        </View>

        {!running && (
          <View style={styles.presets}>
            {/*
              * The three the design ships, then the ones this member saved, then whatever is
              * selected if it is a one-off — so a time used once still shows as chosen.
              */}
            {[...new Set([...PRESETS, ...customs.values, minutes])]
              .sort((a, b) => a - b)
              .map((m) => {
                const on = m === minutes
                const saved = customs.values.includes(m) && !PRESETS.includes(m)
                return (
                  <Pressable
                    key={m}
                    accessibilityRole="button"
                    accessibilityState={{ selected: on }}
                    onPress={() => setMinutes(m)}
                    /* Saved times are removed by holding them, which the confirm below spells out. */
                    onLongPress={
                      saved
                        ? () =>
                            alert(t('presetRemoveTitle', { n: m }), t('presetRemoveBody'), [
                              { text: t('cancel'), style: 'cancel' },
                              {
                                text: t('presetRemove'),
                                style: 'destructive',
                                onPress: () => customs.remove(m),
                              },
                            ])
                        : undefined
                    }
                    style={[styles.preset, on && styles.presetOn]}
                  >
                    <Text
                      style={[
                        styles.presetText,
                        { fontFamily: f.label },
                        on && styles.presetTextOn,
                      ]}
                    >
                      {m} {t('minShort')}
                    </Text>
                  </Pressable>
                )
              })}
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={t('presetCustom')}
              onPress={() => setCustomOpen(true)}
              style={[styles.preset, styles.presetAdd]}
            >
              <Text style={[styles.presetText, styles.presetAddGlyph, { fontFamily: f.label }]}>+</Text>
            </Pressable>
          </View>
        )}

        <View style={styles.controls}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={t('focusStartOver')}
            style={styles.side}
            onPress={() => {
              if (running) return confirmEnd()
              setFinished(null)
            }}
          >
            <Text style={styles.sideGlyph}>↺</Text>
          </Pressable>

          <Pressable
            accessibilityRole="button"
            accessibilityLabel={running ? t('focusEnd') : t('focusBegin')}
            style={styles.play}
            onPress={() => (running ? confirmEnd() : void begin())}
          >
            {/* The light comes from the upper left, as it does on every lime surface. */}
            <Svg width={84} height={84} style={StyleSheet.absoluteFill}>
              <Defs>
                <RNRadialGradient id="play" cx="0.38" cy="0.3" r="0.85">
                  <Stop offset="0" stopColor={tint('#D9E8A8')} />
                  <Stop offset="0.6" stopColor={tint('#8FB052')} />
                  <Stop offset="1" stopColor={tint('#5E7E33')} />
                </RNRadialGradient>
              </Defs>
              <Circle cx="42" cy="42" r="42" fill="url(#play)" />
            </Svg>
            <Text style={[styles.playGlyph, { fontFamily: f.labelStrong }]}>
              {running ? '■' : '▶'}
            </Text>
          </Pressable>

          {/* Nothing goes here. It only keeps the play button centred under the timer. */}
          <View style={styles.sideSpace} />
        </View>

        {/*
          Restored, and said out loud. A member who missed calls because a session
          never ended is owed the reason, not a silent correction.
        */}
        {repaired && !running && (
          <View style={styles.card}>
            <Text style={[styles.cardBody, { fontFamily: f.body }]}>{t('focusRestored')}</Text>
          </View>
        )}

        {/*
          What this session will do to the phone, said before it begins: silencing is only
          real on Android with the one permission granted, and the screen must not imply more.
        */}
        {!running && focus.canBlock() && canSilence && (
          <Text style={[styles.promise, { fontFamily: f.ui }]}>
            {t('focusWillSilence', { n: minutes })}
          </Text>
        )}
        {!running && !focus.canBlock() && Platform.OS !== 'ios' && (
          <Text style={[styles.promise, { fontFamily: f.ui }]}>{t('focusWillNotSilence')}</Text>
        )}

        {/* Android: the one permission, asked for on its own settings screen. */}
        {!running && focus.canBlock() && !canSilence && (
          <Pressable
            accessibilityRole="button"
            style={styles.card}
            onPress={() => focus.openSettings()}
          >
            <Kicker language={language} size={9.5} colour={theme.color.onInkSecondary}>
              {t('focusAllowTitle')}
            </Kicker>
            <Text style={[styles.cardBody, { fontFamily: f.body }]}>{t('focusAllowBody')}</Text>
            <Text style={[styles.cardAction, { fontFamily: f.label }]}>{t('focusAllowAction')}</Text>
          </Pressable>
        )}

        {/* iPhone: apps cannot turn Do Not Disturb on, so say what the member can do instead. */}
        {!running && Platform.OS === 'ios' && (
          <View style={styles.card}>
            <Kicker language={language} size={9.5} colour={theme.color.onInkSecondary}>
              {t('focusIosTitle')}
            </Kicker>
            <Text style={[styles.cardBody, { fontFamily: f.body }]}>{t('focusIosBody')}</Text>
          </View>
        )}

        {/*
          Said once, afterwards, without judgement. "You stepped away twice" is a
          mirror; "you failed to focus" would be a scold, and this is prayer.
        */}
        {finished && !running && (
          <View style={styles.card}>
            <Kicker language={language} size={9.5} colour={theme.color.accentBright}>
              {t('focusDone')} · {mmss(finished.seconds)}
            </Kicker>
            <Text style={[styles.cardBody, { fontFamily: f.body }]}>
              {finished.interruptions === 0
                ? t('focusUninterrupted')
                : `${t('focusSteppedAway')} ${finished.interruptions}`}
            </Text>
            {devotionToRead && (
              <Pressable
                accessibilityRole="button"
                hitSlop={8}
                onPress={() => router.replace('/')}
              >
                <Text style={[styles.cardAction, { fontFamily: f.label }]}>{t('focusNextRead')}</Text>
              </Pressable>
            )}
          </View>
        )}
      </ScrollView>

      <CustomTimeSheet
        visible={customOpen}
        initial={minutes}
        language={language}
        onClose={() => setCustomOpen(false)}
        onSave={(m) => {
          // A built-in time is already one tap away; saving it would only list it twice.
          if (!PRESETS.includes(m)) customs.add(m)
          setMinutes(m)
          setCustomOpen(false)
        }}
        onUseOnce={(m) => {
          setMinutes(m)
          setCustomOpen(false)
        }}
      />
    </View>
  )
}

const styles = themedStyles(() => StyleSheet.create({
  screen: { flex: 1, backgroundColor: theme.color.inkDarkest },
  /* Grows to fill the screen so the timer can take the middle, as the design has it. */
  page: { flexGrow: 1, alignItems: 'center', paddingHorizontal: 24 },

  close: {
    position: 'absolute',
    left: 22,
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: 'rgba(255,255,255,.08)',
    alignItems: 'center',
    justifyContent: 'center',
    zIndex: 5,
  },
  closeGlyph: { fontSize: 20, lineHeight: 23, color: tint('#d5e0b5') },
  info: {
    position: 'absolute',
    right: 22,
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: 'rgba(255,255,255,.08)',
    alignItems: 'center',
    justifyContent: 'center',
    zIndex: 5,
  },

  kicker: { marginTop: 44 },
  quote: {
    marginTop: 6,
    fontSize: 15,
    color: theme.color.onInkDim,
    textAlign: 'center',
    maxWidth: 240,
  },

  clockBlock: {
    flex: 1,
    alignSelf: 'stretch',
    alignItems: 'center',
    justifyContent: 'center',
    minHeight: 220,
  },
  bar: {
    width: 230,
    height: 6,
    borderRadius: 3,
    backgroundColor: 'rgba(255,255,255,.1)',
    marginTop: 14,
    overflow: 'hidden',
  },
  barFill: { height: '100%', borderRadius: 3, backgroundColor: theme.color.accentBright },
  away: { marginTop: 10, fontSize: 11.5, color: theme.color.onInkDim },

  presets: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', gap: 10, marginBottom: 18 },
  preset: {
    paddingVertical: 9,
    paddingHorizontal: 18,
    borderRadius: 30,
    borderWidth: 1,
    borderColor: tint('rgba(169,200,106,.4)'),
    backgroundColor: 'rgba(255,255,255,.05)',
  },
  presetOn: { backgroundColor: tint('rgba(169,200,106,.22)') },
  presetAdd: { borderStyle: 'dashed', backgroundColor: 'transparent', paddingHorizontal: 16 },
  presetAddGlyph: { fontSize: 17, lineHeight: 20 },
  presetText: { fontSize: 14, color: theme.color.navIdle },
  presetTextOn: { color: theme.color.accentBright },

  controls: { flexDirection: 'row', alignItems: 'center', gap: 14 },
  side: {
    width: 54,
    height: 54,
    borderRadius: 27,
    backgroundColor: 'rgba(255,255,255,.08)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  sideSpace: { width: 54, height: 54 },
  sideGlyph: { fontSize: 18, lineHeight: 21, color: tint('#d5e0b5') },
  play: {
    width: 84,
    height: 84,
    borderRadius: 42,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
    ...theme.shadow.cta,
  },
  playFill: { ...StyleSheet.absoluteFillObject, backgroundColor: theme.color.accentMid },
  playGlyph: { fontSize: 26, lineHeight: 30, color: tint('#1a230c') },

  card: {
    alignSelf: 'stretch',
    marginTop: 26,
    padding: 16,
    borderRadius: theme.radius.md,
    backgroundColor: 'rgba(255,255,255,.06)',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,.06)',
    gap: 6,
  },
  cardBody: { fontSize: 14, color: theme.color.onInkSecondary },
  cardAction: { fontSize: 13, color: theme.color.accentBright, marginTop: 2 },
  promise: { marginTop: 18, fontSize: 12.5, color: theme.color.onInkDim, textAlign: 'center' },
}))
