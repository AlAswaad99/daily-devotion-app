import type { PartOfDay } from '@abide/domain'
import type { Mood } from './mascot-move-data'

/** What she is doing with her hands (and her eyes): reading a Bible, or praying. */
export type Pose = 'reading' | 'praying'

/** What Elfie wears over her eyes. */
export type Accessory = 'sunglasses' | 'mask'

/**
 * Sunglasses for the daylight hours, a sleeping mask for the night, nothing at dusk — the same
 * four parts of the day that colour the sky behind her.
 */
export function accessoryForPart(part: PartOfDay): Accessory | null {
  switch (part) {
    case 'morning':
    case 'afternoon':
      return 'sunglasses'
    case 'night':
      return 'mask'
    default:
      return null
  }
}

/**
 * Whether the accessory is on her face right now.
 *
 * A sad mascot goes without: her eyes, and the tear in one of them, are the whole of the mood,
 * and an accessory over them would hide the one thing the face is saying.
 */
export function visibleAccessory(accessory: Accessory | null | undefined, mood: Mood): Accessory | null {
  if (!accessory || mood === 'sad') return null
  return accessory
}

/**
 * Which pose the set-apart screen shows today. It alternates by calendar day, so the same screen
 * is not the same picture every morning, and it is the same all day rather than flipping each time
 * the screen is opened.
 */
export function poseForDay(now: number = Date.now()): Pose {
  return Math.floor(now / 86_400_000) % 2 === 0 ? 'reading' : 'praying'
}
