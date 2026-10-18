import { useEffect, useState } from 'react'
import { Keyboard, Platform } from 'react-native'

/**
 * How tall the on-screen keyboard is, in points; 0 when it is away, and always 0 off Android.
 *
 * Android is the only place this is needed. The app draws edge to edge there, and in that mode the
 * system no longer shrinks the window for the keyboard (`adjustResize` does nothing), so a screen
 * has to make room itself. iOS has `KeyboardAvoidingView`, which the screens that need it already use.
 */
export function useKeyboardHeight(): number {
  const [height, setHeight] = useState(0)

  useEffect(() => {
    if (Platform.OS !== 'android') return undefined
    const show = Keyboard.addListener('keyboardDidShow', (e) => setHeight(e.endCoordinates.height))
    const hide = Keyboard.addListener('keyboardDidHide', () => setHeight(0))
    return () => {
      show.remove()
      hide.remove()
    }
  }, [])

  return height
}
