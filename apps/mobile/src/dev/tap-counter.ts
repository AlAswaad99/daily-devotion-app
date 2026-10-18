/**
 * The hidden gesture that opens the developer tools: seven taps on the version number, each within
 * a couple of seconds of the one before. Pure, so it can be tested without a screen.
 */
export interface TapCounter {
  /** Register a tap at `now` (milliseconds). Returns how many are still needed; 0 means unlocked. */
  tap(now: number): number
  reset(): void
}

export function createTapCounter(needed = 7, windowMs = 2000): TapCounter {
  let count = 0
  let last = -Infinity
  return {
    tap(now) {
      count = now - last > windowMs ? 1 : count + 1
      last = now
      if (count >= needed) {
        count = 0
        return 0
      }
      return needed - count
    },
    reset() {
      count = 0
      last = -Infinity
    },
  }
}
