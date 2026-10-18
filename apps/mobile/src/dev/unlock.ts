import { useEffect, useState } from 'react'
import AsyncStorage from '@react-native-async-storage/async-storage'

/**
 * Whether the developer tools have been unlocked on this phone. Kept on the phone, not the account:
 * unlocking is something done to a device, and signing out should not take it away.
 */
const KEY = 'temuagn.devtools.unlocked'

const listeners = new Set<(on: boolean) => void>()
let cached: boolean | null = null

const emit = (on: boolean) => {
  cached = on
  listeners.forEach((l) => l(on))
}

export async function isUnlocked(): Promise<boolean> {
  if (cached !== null) return cached
  try {
    cached = (await AsyncStorage.getItem(KEY)) === '1'
  } catch {
    cached = false
  }
  return cached
}

export async function setUnlocked(on: boolean): Promise<void> {
  emit(on)
  try {
    if (on) await AsyncStorage.setItem(KEY, '1')
    else await AsyncStorage.removeItem(KEY)
  } catch {
    /* Unlocked for this session at least. */
  }
}

export function useUnlocked(): boolean {
  const [on, setOn] = useState(cached ?? false)
  useEffect(() => {
    let live = true
    void isUnlocked().then((v) => live && setOn(v))
    listeners.add(setOn)
    return () => {
      live = false
      listeners.delete(setOn)
    }
  }, [])
  return on
}
