import type { ReactNode } from 'react'
import { View } from 'react-native'
import { useKeyboardHeight } from '../lib/keyboard'

/**
 * Gives the keyboard its room: while it is up, everything inside ends where it begins.
 *
 * It is what `adjustResize` used to do for free. Screens then lay out in the smaller space, so a
 * text field is never under the keys, and a `ScrollView` is as tall as what can actually be seen —
 * which is what lets the rest of a long note be scrolled to. Does nothing where there is no
 * keyboard to make room for (iOS, the web).
 */
export function KeyboardShrink({ children }: { children: ReactNode }) {
  const keyboard = useKeyboardHeight()
  return <View style={{ flex: 1, paddingBottom: keyboard }}>{children}</View>
}
