import { useEffect, useRef, useState } from 'react'
import { Pressable, StyleSheet, Text, View } from 'react-native'
import Animated, { FadeInDown } from 'react-native-reanimated'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { useProfile } from '../../lib/profile'
import { log } from '../../lib/log'
import { fonts, theme, themedStyles } from '../../lib/theme'

/**
 * A line at the bottom of the screen that says what was just done, with Undo for a few seconds.
 *
 * It is one toast for the whole app, shown from wherever a deletion happens: a note deleted in
 * the editor closes the editor, and the Undo must still be there on the screen it returns to. So
 * `showUndo` is a plain function, and `UndoHost` — mounted once, in the root layout — is what
 * draws it. A new toast replaces the one showing; pressing Undo runs its callback and clears it.
 */
const VISIBLE_MS = 8000

interface Toast {
  id: number
  message: string
  onUndo: () => void
  /** On a screen with the floating tab bar, the line sits above it instead of under it. */
  aboveNav: boolean
}

let current: Toast | null = null
let counter = 0
let timer: ReturnType<typeof setTimeout> | null = null
const listeners = new Set<(toast: Toast | null) => void>()

function publish(next: Toast | null): void {
  current = next
  for (const listener of listeners) listener(next)
}

export function hideUndo(): void {
  if (timer) clearTimeout(timer)
  timer = null
  publish(null)
}

export function showUndo(message: string, onUndo: () => void, options: { aboveNav?: boolean } = {}): void {
  if (timer) clearTimeout(timer)
  counter += 1
  log.info('undo', 'offered', { message })
  publish({ id: counter, message, onUndo, aboveNav: options.aboveNav ?? false })
  timer = setTimeout(hideUndo, VISIBLE_MS)
}

export function UndoHost() {
  const [toast, setToast] = useState<Toast | null>(current)
  useEffect(() => {
    listeners.add(setToast)
    return () => {
      listeners.delete(setToast)
    }
  }, [])
  return toast === null ? null : <ToastView key={toast.id} toast={toast} />
}

function ToastView({ toast }: { toast: Toast }) {
  const { language, t } = useProfile()
  const insets = useSafeAreaInsets()
  const f = fonts(language)
  const pressed = useRef(false)

  return (
    <Animated.View
      entering={FadeInDown.duration(220)}
      style={[styles.wrap, { bottom: (toast.aboveNav ? theme.layout.navClearance - 14 : 24) + insets.bottom }]}
      pointerEvents="box-none"
    >
      <View style={styles.toast} accessibilityLiveRegion="polite">
        <Text style={[styles.message, { fontFamily: f.body }]} numberOfLines={2}>
          {toast.message}
        </Text>
        <Pressable
          accessibilityRole="button"
          hitSlop={10}
          style={styles.undo}
          onPress={() => {
            // Once: a double tap must not restore twice.
            if (pressed.current) return
            pressed.current = true
            log.info('undo', 'pressed', { message: toast.message })
            hideUndo()
            try {
              toast.onUndo()
            } catch (e) {
              log.error('undo', 'could not undo', e)
            }
          }}
        >
          <Text style={[styles.undoText, { fontFamily: f.uiMedium }]}>{t('undo')}</Text>
        </Pressable>
      </View>
    </Animated.View>
  )
}

const styles = themedStyles(() => StyleSheet.create({
  wrap: {
    position: 'absolute',
    left: 0,
    right: 0,
    alignItems: 'center',
    paddingHorizontal: 20,
    zIndex: 100,
    elevation: 100,
  },
  toast: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
    maxWidth: 520,
    width: '100%',
    paddingVertical: 12,
    paddingLeft: 18,
    paddingRight: 12,
    borderRadius: 16,
    backgroundColor: theme.color.selected,
    ...theme.shadow.cardBig,
  },
  message: { flex: 1, fontSize: 14.5, color: theme.color.onInk },
  undo: { paddingVertical: 6, paddingHorizontal: 12, borderRadius: 12 },
  undoText: { fontSize: 14, color: theme.color.accentBright },
}))
