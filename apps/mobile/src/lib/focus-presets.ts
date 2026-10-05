import { useCallback, useEffect, useState } from 'react'
import AsyncStorage from '@react-native-async-storage/async-storage'

/**
 * The prayer times a member has saved for themselves, on top of the three the design ships.
 *
 * Stored on the device and not on the profile: it is a habit of this phone, it never needs
 * to be right on a second one, and a prayer timer should open instantly with no network.
 * Kept sorted and unique, and capped, so the row of chips never grows past a screen's width.
 */
const KEY = 'abide.focusPresets'

export const MIN_PRESET = 1
export const MAX_PRESET = 240
const MAX_SAVED = 6

const clean = (values: unknown): number[] => {
  if (!Array.isArray(values)) return []
  const ok = values
    .map((v) => Math.round(Number(v)))
    .filter((v) => Number.isFinite(v) && v >= MIN_PRESET && v <= MAX_PRESET)
  return [...new Set(ok)].sort((a, b) => a - b).slice(0, MAX_SAVED)
}

export function useCustomPresets() {
  const [values, setValues] = useState<number[]>([])

  useEffect(() => {
    let cancelled = false
    void AsyncStorage.getItem(KEY)
      .then((raw) => {
        if (!cancelled && raw) setValues(clean(JSON.parse(raw)))
      })
      .catch(() => {})
    return () => {
      cancelled = true
    }
  }, [])

  const write = useCallback((next: number[]) => {
    setValues(next)
    void AsyncStorage.setItem(KEY, JSON.stringify(next)).catch(() => {})
  }, [])

  /** Adds a time; when the list is full the oldest-listed (smallest) one makes room. */
  const add = useCallback(
    (minutes: number) => {
      const next = clean([...values, minutes])
      write(next.includes(minutes) ? next : clean([...values.slice(1), minutes]))
    },
    [values, write],
  )

  const remove = useCallback((minutes: number) => write(values.filter((v) => v !== minutes)), [values, write])

  return { values, add, remove }
}
