import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react'
import { useColorScheme } from 'react-native'
import AsyncStorage from '@react-native-async-storage/async-storage'
import { setActiveScheme, type ColorScheme } from './theme'

/**
 * The member's colour-scheme choice for the paper (reading) screens.
 *
 * "System" is the default, so someone who never opens Settings gets whatever their
 * phone is set to. The choice is a per-device preference, not profile data: it is
 * about the glass in the member's hand, and it should apply on the sign-in screen
 * before there is a profile to read it from.
 */
export type SchemePreference = 'system' | 'light' | 'dark'

const STORAGE_KEY = 'abide.scheme'

interface ThemeValue {
  /** What the member chose. */
  preference: SchemePreference
  /** What is actually showing. */
  scheme: ColorScheme
  setPreference: (next: SchemePreference) => void
  /** Flip between light and dark from wherever it is now — the header buttons. */
  toggle: () => void
}

const ThemeContext = createContext<ThemeValue>({
  preference: 'system',
  scheme: 'light',
  setPreference: () => {},
  toggle: () => {},
})

export function ThemeProvider({ children }: { children: React.ReactNode }) {
  const system = useColorScheme()
  const [preference, setPreferenceState] = useState<SchemePreference>('system')

  useEffect(() => {
    let cancelled = false
    void (async () => {
      try {
        const stored = await AsyncStorage.getItem(STORAGE_KEY)
        if (!cancelled && (stored === 'light' || stored === 'dark' || stored === 'system')) {
          setPreferenceState(stored)
        }
      } catch {
        // Storage unavailable: stay on "system", which is a fine answer.
      }
    })()
    return () => {
      cancelled = true
    }
  }, [])

  const scheme: ColorScheme =
    preference === 'system' ? (system === 'dark' ? 'dark' : 'light') : preference

  /*
   * Set during render, not in an effect. Every style below this point reads the active
   * palette while it renders, so the palette has to be right before the first child
   * runs — an effect would paint one frame in the old scheme on every switch.
   */
  setActiveScheme(scheme)

  const setPreference = useCallback((next: SchemePreference) => {
    setPreferenceState(next)
    void AsyncStorage.setItem(STORAGE_KEY, next).catch(() => {})
  }, [])

  const toggle = useCallback(
    () => setPreference(scheme === 'dark' ? 'light' : 'dark'),
    [scheme, setPreference],
  )

  const value = useMemo(
    () => ({ preference, scheme, setPreference, toggle }),
    [preference, scheme, setPreference, toggle],
  )

  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>
}

/**
 * Subscribes the caller to scheme changes, and returns the controls.
 *
 * Every screen that paints paper calls this once. `theme.color` itself is a proxy and
 * carries no subscription, so a screen that skips the call keeps its old colours until
 * something else makes it render.
 */
export function useScheme(): ThemeValue {
  return useContext(ThemeContext)
}
