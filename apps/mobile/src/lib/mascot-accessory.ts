import type { PartOfDay } from '@abide/domain'
import type { Mood } from './mascot-move-data'

/** What she is doing with her hands (and her eyes): reading a Bible, or praying. */
export type Pose = 'reading' | 'praying'

/**
 * What Elfie wears. Sunglasses and the sleeping mask go over her eyes, by the time of day; the
 * holiday accessories (see `lib/seasons`) are a daisy crown, a shamma and a halo, which leave her
 * face free and replace the time-of-day ones while a holiday lasts.
 */
export type Accessory = 'sunglasses' | 'mask' | 'daisy' | 'shamma' | 'halo'

/** Whether the accessory hides her eyes, which is what a wink or a blink would have to get past. */
export const coversEyes = (accessory: Accessory | null | undefined): boolean =>
  accessory === 'sunglasses' || accessory === 'mask'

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
  if (!accessory) return null
  // Only what sits on her eyes is dropped when she is sad: a crown on her head hides nothing.
  if (mood === 'sad' && coversEyes(accessory)) return null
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
