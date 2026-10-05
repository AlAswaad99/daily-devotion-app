import { describe, expect, it } from 'vitest'
import { MIN_PHONE, metricsFor, todayLayout } from '../src/lib/layout-math'

/**
 * Responsiveness, pinned. The point of these is not the exact numbers but the two promises:
 * nothing on Today overlaps anything else on any phone down to 360×640, and the same rule
 * gives a larger layout on a larger phone rather than a different one.
 */

const PHONES = [
  { name: 'small Android 360×640', width: 360, height: 640, top: 24, bottom: 0 },
  { name: 'Android 360×740', width: 360, height: 740, top: 24, bottom: 0 },
  { name: 'iPhone 13 390×844', width: 390, height: 844, top: 47, bottom: 34 },
  { name: 'large 430×932', width: 430, height: 932, top: 59, bottom: 34 },
  { name: 'tablet 768×1024', width: 768, height: 1024, top: 24, bottom: 0 },
] as const

describe('metrics', () => {
  it('is exactly 1 at the design frame and never leaves its clamp', () => {
    const m = metricsFor(390, 844)
    expect(m.scale).toBe(1)
    expect(m.type).toBe(1)
    expect(m.s(10)).toBe(10)
    for (const { width, height } of [{ width: 200, height: 300 }, { width: 2000, height: 3000 }]) {
      const x = metricsFor(width, height)
      expect(x.scale).toBeGreaterThanOrEqual(0.78)
      expect(x.scale).toBeLessThanOrEqual(1.1)
      expect(x.type).toBeGreaterThanOrEqual(0.9)
      expect(x.type).toBeLessThanOrEqual(1.05)
    }
  })

  it('shrinks lengths with the shorter side but text only with width', () => {
    // Same width, much shorter: lengths shrink, text does not.
    const tall = metricsFor(390, 844)
    const short = metricsFor(390, 640)
    expect(short.scale).toBeLessThan(tall.scale)
    expect(short.type).toBe(tall.type)
  })

  it('treats the minimum phone as compact and an ordinary one as not', () => {
    expect(metricsFor(MIN_PHONE.width, MIN_PHONE.height).compact).toBe(true)
    expect(metricsFor(390, 844).compact).toBe(false)
  })

  it('caps a wide window at the column the app is centred in', () => {
    expect(metricsFor(1400, 900).width).toBe(768)
  })
})

describe('Today', () => {
  for (const phone of PHONES) {
    const m = metricsFor(phone.width, phone.height)

    // Both card heights the design produces: one-line and two-line title; and a greeting
    // with and without its motivation line.
    for (const cardStackHeight of [135, 175, 215]) {
      for (const greetingHeight of [48, 84]) {
        it(`${phone.name}: nothing overlaps (card ${cardStackHeight}, greeting ${greetingHeight})`, () => {
          const layout = todayLayout({
            height: phone.height,
            insetTop: phone.top,
            insetBottom: phone.bottom,
            greetingHeight,
            cardStackHeight,
            compact: m.compact,
          })
          const mascotHeight = (layout.mascotSize * 214) / 150
          const zoneH = phone.height - layout.zoneTop - layout.zoneBottom

          // The mascot sits inside the space between the greeting and the card…
          if (zoneH >= (64 * 214) / 150) expect(mascotHeight).toBeLessThanOrEqual(zoneH + 1)
          // …which begins below the greeting and ends above the card stack.
          expect(layout.zoneTop).toBeGreaterThan(layout.greetingTop + greetingHeight - 1)
          expect(phone.height - layout.zoneBottom).toBeLessThanOrEqual(
            phone.height - layout.cardBottom - cardStackHeight,
          )
          // And it is never invisible, nor larger than it was designed to be.
          expect(layout.mascotSize).toBeGreaterThanOrEqual(64)
          expect(layout.mascotSize).toBeLessThanOrEqual(150)
        })
      }
    }
  }

  it('gives the mascot its full size when there is plenty of room, and less on a short phone', () => {
    const roomy = todayLayout({ height: 932, insetTop: 59, insetBottom: 34, greetingHeight: 84, cardStackHeight: 175, compact: false })
    const tight = todayLayout({ height: 640, insetTop: 24, insetBottom: 0, greetingHeight: 48, cardStackHeight: 175, compact: true })
    expect(roomy.mascotSize).toBe(150)
    expect(tight.mascotSize).toBeLessThan(roomy.mascotSize)
    expect(tight.mascotSize).toBeGreaterThanOrEqual(80)
  })

  it('keeps the mascot above a taller card rather than behind it', () => {
    const base = { height: 640, insetTop: 24, insetBottom: 0, greetingHeight: 48, compact: true }
    const one = todayLayout({ ...base, cardStackHeight: 135 })
    const two = todayLayout({ ...base, cardStackHeight: 215 })
    expect(two.mascotSize).toBeLessThan(one.mascotSize)
    expect(two.zoneBottom).toBeGreaterThan(one.zoneBottom)
  })
})
