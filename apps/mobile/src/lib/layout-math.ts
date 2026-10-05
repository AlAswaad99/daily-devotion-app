/**
 * The arithmetic behind responsiveness — pure, so it can be tested without a phone.
 *
 * One answer to "how big is this phone", so every screen shrinks and grows by the same rule.
 *
 * The design was drawn on a 390×844 phone. Most screens are scrolling lists or flex columns
 * and simply fill whatever they are given; the trouble is the handful that are laid out by
 * hand — Today above all, where the mascot, the greeting and the card are placed from fixed
 * offsets — and the many fixed font sizes that read well at 390 wide and crowd at 360.
 * Rather than patch each screen with its own breakpoint, they all ask here.
 *
 * Two scales, because the two things scale for different reasons:
 *   - `scale` follows the *shorter* of width and height against the design, and is for
 *     lengths — icon tiles, buttons, gaps, the mascot — so a short phone gets a smaller
 *     picture even when it is wide enough;
 *   - `type` follows width only and moves less, because text that is too small to read is
 *     worse than text that is slightly crowded, and what limits text is the line length.
 *
 * Both are clamped. Below 360×640 nothing is promised; above a tablet's width the app is a
 * centred column (see the root layout), so there is nothing larger to plan for.
 */

export const DESIGN = { width: 390, height: 844 } as const
/** The smallest phone the layout is guaranteed on. */
export const MIN_PHONE = { width: 360, height: 640 } as const
/** The root layout centres the app in a column this wide at most. */
export const MAX_COLUMN = 768

const clamp = (n: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, n))
const round1 = (n: number) => Math.round(n * 10) / 10

export interface Metrics {
  /** Usable width: the window, capped at the column the app is centred in. */
  width: number
  height: number
  /** For lengths. 1 at the design frame. */
  scale: number
  /** For font sizes. 1 at the design frame; moves about half as fast as `scale`. */
  type: number
  /** A short phone (about 700dp tall or less): the layout drops optional chrome. */
  compact: boolean
  /** Scale a length. */
  s: (n: number) => number
  /** Scale a font size. */
  fs: (n: number) => number
}

export function metricsFor(windowWidth: number, windowHeight: number): Metrics {
  const width = Math.min(windowWidth, MAX_COLUMN)
  const height = windowHeight
  const scale = clamp(Math.min(width / DESIGN.width, height / DESIGN.height), 0.78, 1.1)
  const type = clamp(0.5 + 0.5 * Math.min(width / DESIGN.width, 1.1), 0.9, 1.05)
  return {
    width,
    height,
    scale,
    type,
    compact: height < 700,
    s: (n) => round1(n * scale),
    fs: (n) => round1(n * type),
  }
}

/* ------------------------------------------------------------------ today ---- */

export interface TodayLayoutInput {
  height: number
  insetTop: number
  insetBottom: number
  /** Measured: how tall the greeting block actually is. */
  greetingHeight: number
  /** Measured: how tall everything stacked above the nav is — the card, and the "waiting to sync" line. */
  cardStackHeight: number
  compact: boolean
}

export interface TodayLayout {
  greetingTop: number
  /** Where the mascot's zone starts and ends, as distances from the top and the bottom. */
  zoneTop: number
  zoneBottom: number
  /** The mascot's width; its height follows at 150:214. */
  mascotSize: number
  /** The card stack sits this far above the screen's bottom edge. */
  cardBottom: number
}

/** The mascot is 150 wide by 214 tall. */
const MASCOT_ASPECT = 214 / 150
const MASCOT_MAX = 150
const MASCOT_MIN = 64
/** The floating nav, and the air between it and the card (a little less on a short phone). */
const NAV_RESERVE = 118
const NAV_RESERVE_COMPACT = 106
/** Air above the card and below the greeting that the mascot must keep clear of. */
const GAP = 10

/**
 * Where everything on Today goes, worked out from what is actually on screen.
 *
 * It used to be fixed offsets — the zone ended 262 from the bottom whether the card was one
 * line or two, and began 148 from the top whether or not there was room — so on a short
 * phone the mascot simply landed on the card. Now the card and the greeting are measured, the
 * space between them is what is left, and the mascot is as large as that space allows, up to
 * its design size. If there is almost no space, the mascot gets small rather than overlapping.
 */
export function todayLayout(input: TodayLayoutInput): TodayLayout {
  const { height, insetTop, insetBottom, greetingHeight, cardStackHeight, compact } = input

  const greetingTop = insetTop + (compact ? 70 : 93)
  const zoneTop = greetingTop + greetingHeight + GAP
  const cardBottom = insetBottom + (compact ? NAV_RESERVE_COMPACT : NAV_RESERVE)
  const zoneBottom = cardBottom + cardStackHeight + GAP

  const room = Math.max(0, height - zoneTop - zoneBottom)
  const mascotSize = Math.round(clamp(room / MASCOT_ASPECT, MASCOT_MIN, MASCOT_MAX))

  return { greetingTop, zoneTop, zoneBottom, mascotSize, cardBottom }
}
