import {
  createContext, forwardRef, useCallback, useContext, useImperativeHandle, useMemo, useRef,
  type ComponentProps,
} from 'react'
import {
  ScrollView, type LayoutChangeEvent, type NativeScrollEvent, type NativeSyntheticEvent, type View,
} from 'react-native'

/**
 * A `ScrollView` that can be told to bring a place inside one of its children into view.
 *
 * The rich text editor lives in a web view, so the system cannot tell where its caret is and will
 * not scroll to it: without this, a long note typed on a phone runs off the bottom of the screen
 * while the keyboard is up. The editor reports where its caret is, `reveal` turns that into a
 * position in this scroll view, and the view scrolls just far enough to show it. A native
 * `TextInput` needs none of this — the system already scrolls to it.
 */
interface Reveal {
  /** `bottom` and `top` are in the node's own coordinates; `margin` is the room to leave below. */
  reveal: (node: View, top: number, bottom: number, margin?: number) => void
}

const RevealContext = createContext<Reveal | null>(null)

/** The nearest `RevealScrollView`'s way of scrolling a caret into view, or null outside one. */
export const useReveal = (): Reveal | null => useContext(RevealContext)

export const RevealScrollView = forwardRef<ScrollView, ComponentProps<typeof ScrollView>>(
  function RevealScrollView({ onScroll, onLayout, children, ...rest }, ref) {
    const scroll = useRef<ScrollView>(null)
    const offset = useRef(0)
    const viewport = useRef(0)

    useImperativeHandle(ref, () => scroll.current as ScrollView)

    const reveal = useCallback<Reveal['reveal']>((node, top, bottom, margin = 28) => {
      const view = scroll.current as unknown as { getInnerViewRef?: () => unknown; getInnerViewNode?: () => unknown } | null
      const inner = view?.getInnerViewRef?.() ?? view?.getInnerViewNode?.()
      if (!inner) return
      node.measureLayout(
        inner as never,
        (_x, y) => {
          const from = y + top
          const to = y + bottom + margin
          const visibleTop = offset.current
          const visibleBottom = offset.current + viewport.current
          if (viewport.current === 0) return
          if (to > visibleBottom) scroll.current?.scrollTo({ y: to - viewport.current, animated: true })
          else if (from < visibleTop) scroll.current?.scrollTo({ y: Math.max(0, from - margin), animated: true })
        },
        () => {},
      )
    }, [])

    const value = useMemo<Reveal>(() => ({ reveal }), [reveal])

    return (
      <RevealContext.Provider value={value}>
        <ScrollView
          {...rest}
          ref={scroll}
          scrollEventThrottle={rest.scrollEventThrottle ?? 32}
          onScroll={(e: NativeSyntheticEvent<NativeScrollEvent>) => {
            offset.current = e.nativeEvent.contentOffset.y
            onScroll?.(e)
          }}
          onLayout={(e: LayoutChangeEvent) => {
            viewport.current = e.nativeEvent.layout.height
            onLayout?.(e)
          }}
        >
          {children}
        </ScrollView>
      </RevealContext.Provider>
    )
  },
)
