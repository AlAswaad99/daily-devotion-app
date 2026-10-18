import { useEffect, useState } from 'react'
import { AppState } from 'react-native'
import { useReducedMotion } from 'react-native-reanimated'
import { isPowerSaveMode } from '../../modules/temuagn-device'

/**
 * Whether looping animation should hold still: the member asked for reduced motion, or the phone is
 * in battery saver.
 *
 * Today runs three Rive canvases at once, a full-screen sky, the mascot and the flame, which on a
 * modest phone with the battery already low is exactly the cost battery saver exists to avoid.
 * Reduced motion already has a still rendering of each; battery saver borrows it. The state is read
 * when the screen mounts and whenever the app comes back to the front, which is when the member
 * could have changed it. Without the native side (iOS, the web) only reduced motion applies.
 */
export function useCalmMotion(): boolean {
  const reduced = useReducedMotion()
  const [saving, setSaving] = useState(() => isPowerSaveMode())

  useEffect(() => {
    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'active') setSaving(isPowerSaveMode())
    })
    return () => sub.remove()
  }, [])

  return reduced || saving
}
