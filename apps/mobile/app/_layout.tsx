import { useEffect, useState, type ComponentType } from 'react'
import * as Notifications from 'expo-notifications'
import { Platform, Pressable, StyleSheet, Text, View, useWindowDimensions } from 'react-native'
import Animated, { Easing, useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated'
import { Stack, router } from 'expo-router'
import { StatusBar } from 'expo-status-bar'
import * as SplashScreen from 'expo-splash-screen'
import { GestureHandlerRootView } from 'react-native-gesture-handler'
import { SafeAreaInsetsContext, SafeAreaProvider } from 'react-native-safe-area-context'
import { BottomSheetModalProvider } from '@gorhom/bottom-sheet'
import { SessionProvider } from '../src/lib/session'
import { ProfileProvider } from '../src/lib/profile'
import { useAppFonts } from '../src/lib/fonts'
import { InkBackdrop } from '../src/components/Backdrop'
import { theme, themedStyles } from '../src/lib/theme'
import { auditEnabled, loadAudit, useAudit } from '../src/lib/audit'
import { ThemeProvider, useScheme } from '../src/lib/theme-provider'
import { capFontScale } from '../src/lib/responsive'
import { UndoHost } from '../src/components/notes/UndoToast'
import { FocusGuard } from '../src/components/FocusGuard'
import { ConnectPrompt } from '../src/components/ConnectPrompt'
import { log } from '../src/lib/log'
import { KeyboardShrink } from '../src/components/KeyboardShrink'

/*
 * A build with the developer tools records its log from the first line; any other build skips this
 * entirely. The test is written out (see src/dev/flag.ts) so Metro can drop the require.
 */
if (process.env.EXPO_PUBLIC_DEV_TOOLS === '1') require('../src/dev/log-buffer').installLogCapture()

/* The developer tools' badge and app-level logging, mounted inside the providers below. */
const DevOverlay: ComponentType | null =
  process.env.EXPO_PUBLIC_DEV_TOOLS === '1' ? require('../src/dev/DevOverlay').DevOverlay : null

/* People may enlarge text in their phone's settings, but only so far: see capFontScale. */
capFontScale(1.3)

/* Audit mode only (dev): the design frame's safe area, so headers line up with it. */
const DESIGN_INSETS = { top: 44, bottom: 0, left: 0, right: 0 }

/*
 * Held open only long enough to swap it for `SplashOverlay` below, not until
 * fonts are ready — Android 12+'s native splash-screen API has no "cover" mode
 * of its own, whatever `resizeMode` app.json asks for: it can only ever show
 * the image as a small centered icon on a solid background, the same way an
 * app icon renders. A full-bleed splash that actually matches the design only
 * exists as a JS-rendered view, so the native one's job is just to not flash
 * blank before that view is on screen — nothing more.
 */
void SplashScreen.preventAutoHideAsync().catch(() => {})

/**
 * The real splash.
 *
 * Android 12+'s native splash can only draw a small icon inside a circular mask on a solid
 * ground — it has no "cover" mode, whatever `resizeMode` app.json asks for — so the
 * native one shows just the mascot, at the size the mask allows, and this takes over from
 * it. The mascot here starts at exactly that native size and grows to its real one, so the
 * handoff reads as the splash arriving rather than as one image being swapped for another.
 * The wordmark is an image, not text: this renders before the fonts are loaded.
 */
const NATIVE_ICON_DP = 288
const NATIVE_MASCOT_FRACTION = 580 / 1152
const MASCOT_ASPECT = 1536 / 1117

function SplashOverlay() {
  const { width, height } = useWindowDimensions()
  const mascotW = Math.min(width * 0.56, 280)
  const mascotH = mascotW * MASCOT_ASPECT
  const nativeH = NATIVE_ICON_DP * NATIVE_MASCOT_FRACTION
  const grow = useSharedValue(0)

  useEffect(() => {
    grow.value = withTiming(1, { duration: 650, easing: Easing.out(Easing.cubic) })
  }, [grow])

  const mascotStyle = useAnimatedStyle(() => ({
    transform: [{ scale: nativeH / mascotH + (1 - nativeH / mascotH) * grow.value }],
  }))
  const wordStyle = useAnimatedStyle(() => ({
    opacity: grow.value,
    transform: [{ translateY: 14 * (1 - grow.value) }],
  }))

  return (
    <View style={styles.splash}>
      <InkBackdrop variant="welcome" />
      <Animated.Image
        source={require('../assets/images/mascot.png')}
        resizeMode="contain"
        style={[
          {
            position: 'absolute',
            width: mascotW,
            height: mascotH,
            left: (width - mascotW) / 2,
            top: (height - mascotH) / 2,
          },
          mascotStyle,
        ]}
      />
      <Animated.Image
        source={require('../assets/images/wordmark.png')}
        resizeMode="contain"
        style={[
          {
            position: 'absolute',
            width: Math.min(width * 0.5, 240),
            height: Math.min(width * 0.5, 240) * (189 / 672),
            left: (width - Math.min(width * 0.5, 240)) / 2,
            top: (height + mascotH) / 2 + 22,
          },
          wordStyle,
        ]}
      />
    </View>
  )
}

/*
 * However fast fonts load, SplashOverlay stays up at least this long. Without a
 * floor, a warm cold-start (fonts already cached from a previous launch) can
 * clear it in well under 100ms — the native icon-only splash's brief,
 * unavoidable flash before JS ever runs is the only thing left on screen long
 * enough to register, which is indistinguishable from the full-bleed fix not
 * having shipped at all.
 */
const SPLASH_MIN_MS = 1100

/** The taps already acted on, so the listener and the cold-start read never route one twice. */
const handledTaps = new Set<string>()

function routeNotificationTap(response: Notifications.NotificationResponse) {
  const key = `${response.notification.request.identifier}:${response.notification.date}`
  if (handledTaps.has(key)) return
  handledTaps.add(key)

  const kind = response.notification.request.content.data?.kind
  if (kind === 'repair_available' || kind === 'streak_at_risk' || kind === 'milestone') {
    router.push('/streak')
  } else if (kind === 'focus_done') {
    router.push('/focus')
  } else {
    router.push('/')
  }
}

/**
 * What a screen shows when it crashes while rendering, instead of a blank or a red box.
 *
 * Exported for expo-router, which renders it in place of the screen. It sits outside the app's
 * providers, so it cannot know the language and says it in both.
 */
export function ErrorBoundary({ error, retry }: { error: Error; retry: () => Promise<void> }) {
  useEffect(() => {
    log.error('app', 'a screen crashed', error)
  }, [error])

  return (
    <View style={boundary.screen}>
      <Text style={boundary.title}>Something went wrong here</Text>
      <Text style={boundary.body}>
        Your reading and notes are safe on this phone. Try again, and if it keeps happening, restart the app.
      </Text>
      <Text style={boundary.title}>እዚህ የሆነ ችግር ተፈጥሯል</Text>
      <Text style={boundary.body}>
        ንባብህና ማስታወሻዎችህ በዚህ ስልክ ላይ ደህና ናቸው። እንደገና ሞክር፤ ከቀጠለ መተግበሪያውን ዳግም አስነሳ።
      </Text>
      <Pressable accessibilityRole="button" style={boundary.button} onPress={() => void retry()}>
        <Text style={boundary.buttonText}>Try again · እንደገና ሞክር</Text>
      </Pressable>
    </View>
  )
}

const boundary = StyleSheet.create({
  screen: { flex: 1, backgroundColor: '#0a1005', alignItems: 'center', justifyContent: 'center', padding: 28, gap: 10 },
  title: { color: '#f4f2e2', fontSize: 18, textAlign: 'center', marginTop: 8 },
  body: { color: '#b9c7a0', fontSize: 14, lineHeight: 20, textAlign: 'center' },
  button: { marginTop: 22, paddingVertical: 12, paddingHorizontal: 26, borderRadius: 26, backgroundColor: '#2c3d14' },
  buttonText: { color: '#d5e0b5', fontSize: 14 },
})

export default function RootLayout() {
  return (
    <ThemeProvider>
      <RootLayoutInner />
    </ThemeProvider>
  )
}

function RootLayoutInner() {
  const { scheme } = useScheme()
  const fontsReady = useAppFonts()
  const audit = useAudit()
  const [splashMinElapsed, setSplashMinElapsed] = useState(false)

  useEffect(() => {
    if (auditEnabled) void loadAudit()
  }, [])

  useEffect(() => {
    const timer = setTimeout(() => setSplashMinElapsed(true), SPLASH_MIN_MS)
    return () => clearTimeout(timer)
  }, [])

  // The start of the app, in the log: when the fonts were in and when the splash let go.
  useEffect(() => {
    if (fontsReady) log.info('app', 'fonts ready')
  }, [fontsReady])
  useEffect(() => {
    if (splashMinElapsed) log.info('app', 'splash minimum elapsed')
  }, [splashMinElapsed])

  // `SplashOverlay` covers the screen from the very first frame, so the native
  // splash can hand off to it immediately rather than waiting on fonts.
  useEffect(() => {
    void SplashScreen.hideAsync()
  }, [])

  // Tapping a notification should land somewhere useful rather than just opening
  // the app. The kind travels in the payload precisely so this can decide.
  useEffect(() => {
    if (Platform.OS === 'web') return
    const subscription = Notifications.addNotificationResponseReceivedListener((response) => {
      routeNotificationTap(response)
    })
    return () => subscription.remove()
  }, [])

  /*
   * A tap that launches the app from nothing arrives before this listener exists, and is only
   * available afterwards as the "last response". Without reading it, the reminder opens the app
   * on whatever screen it last showed instead of where the notification pointed. It waits for the
   * splash so the navigator is there to push onto.
   */
  const ready = fontsReady && splashMinElapsed
  useEffect(() => {
    if (Platform.OS === 'web' || !ready) return
    void Notifications.getLastNotificationResponseAsync()
      .then((response) => {
        if (response) routeNotificationTap(response)
      })
      .catch(() => {})
  }, [ready])

  /*
   * Held until the faces are in memory. Ethiopic in the system fallback has visibly
   * different metrics, so rendering first and swapping after reflows every screen in
   * front of the reader — worse than a moment of nothing. `SplashOverlay`, not a
   * blank screen, fills this gap now that the native splash hands off immediately —
   * and `splashMinElapsed` keeps it up a beat longer than fonts alone might, so it
   * is a real full-bleed splash rather than a flash too brief to register.
   */
  if (!fontsReady || !splashMinElapsed) return <SplashOverlay />

  return (
    <GestureHandlerRootView style={{ flex: 1 }}>
    {/*
      * On a phone this cap never binds — every device is narrower than it. On a wide
      * browser window it stops every screen (the whole app is one Stack, so this is
      * the one place that reaches all of them) from stretching phone-width layouts
      * edge to edge; `windowSurround` fills the rest of the browser window so the
      * letterboxing reads as intentional rather than a layout bug.
      */}
    <View style={styles.windowSurround}>
    <View style={styles.appColumn}>
    <SafeAreaProvider>
      <SessionProvider>
      <ProfileProvider>
        <StatusBar style={scheme === 'dark' ? 'light' : 'auto'} />
        <SafeAreaInsetsContext.Provider value={audit.insets ? DESIGN_INSETS : null}>
        <BottomSheetModalProvider>
        <KeyboardShrink>
        <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: theme.color.bg } }}>
          <Stack.Screen name="(tabs)" />
          <Stack.Screen name="welcome" />
          <Stack.Screen name="sign-in" />
          <Stack.Screen name="onboarding" />
          <Stack.Screen name="day/[id]" options={{ presentation: 'card' }} />
          <Stack.Screen name="finish/[id]" options={{ presentation: 'card' }} />
          <Stack.Screen name="book/[id]" options={{ presentation: 'card' }} />
          <Stack.Screen name="note/[id]" options={{ presentation: 'card' }} />
          <Stack.Screen name="streak" options={{ presentation: 'modal' }} />
          <Stack.Screen name="settings" options={{ presentation: 'modal' }} />
          <Stack.Screen name="bible-compare" options={{ presentation: 'modal' }} />
          <Stack.Screen name="bible-search" options={{ presentation: 'card' }} />
          <Stack.Screen name="commentary" options={{ presentation: 'card' }} />
          <Stack.Screen name="focus-history" options={{ presentation: 'modal' }} />
        </Stack>
        </KeyboardShrink>
        </BottomSheetModalProvider>
        </SafeAreaInsetsContext.Provider>
        {/* The Undo line for deletions, over whichever screen is showing. It sits outside the
            audit override above, which can leave no safe-area value for it to read. */}
        <UndoHost />
        <FocusGuard />
        {/* At startup only, and only when a connection is the one thing that can fix what is left. */}
        <ConnectPrompt />
        {DevOverlay ? <DevOverlay /> : null}
      </ProfileProvider>
      </SessionProvider>
    </SafeAreaProvider>
    </View>
    </View>
    </GestureHandlerRootView>
  )
}

const styles = themedStyles(() => StyleSheet.create({
  windowSurround: { flex: 1, backgroundColor: theme.color.inkDarkest },
  /** Tablet-width cap: 768 is the common iPad-portrait breakpoint. */
  appColumn: { flex: 1, width: '100%', maxWidth: 768, alignSelf: 'center' },
  splash: { flex: 1, backgroundColor: '#0a1005' },
}))
