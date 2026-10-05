import { useMemo } from 'react'
import { Platform, Text, TextInput, useWindowDimensions } from 'react-native'
import { metricsFor, type Metrics } from './layout-math'

export * from './layout-math'

/** The window's metrics, recomputed on rotation and on a split-screen resize. */
export function useMetrics(): Metrics {
  const { width, height } = useWindowDimensions()
  return useMemo(() => metricsFor(width, height), [width, height])
}

/* ---------------------------------------------------------------- font cap ---- */

let capped = false

/**
 * Stops the operating system's font-size setting from growing text without limit.
 *
 * People who set a large font should get larger text — and they do, up to this multiplier.
 * Past it, a card or a header built for text of a certain size starts to overflow, and the
 * app becomes harder to use rather than easier. 1.3 is where the Today card, the buttons and
 * the headers still hold. `defaultProps` is gone in React 19, so the render function of the two
 * text components is wrapped instead; an explicit `maxFontSizeMultiplier` on a component still wins.
 */
export function capFontScale(multiplier = 1.3): void {
  if (capped || Platform.OS === 'web') return
  capped = true
  for (const component of [Text, TextInput] as unknown[]) {
    const target = component as { render?: (props: Record<string, unknown>, ref: unknown) => unknown }
    const original = target.render
    if (typeof original !== 'function') continue
    target.render = function (this: unknown, props, ref) {
      return original.call(this, { maxFontSizeMultiplier: multiplier, ...props }, ref)
    }
  }
}
