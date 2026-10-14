import { useMemo } from 'react'
import { useProfile } from './profile'
import { localDate } from './device-sync'
import type { Accessory } from './mascot-accessory'
import { seasonOn } from './seasons'

/**
 * What Elfie wears: the holiday's accessory while one is on, otherwise whatever the caller asked
 * for (the time of day's sunglasses or mask, or nothing).
 *
 * Every Elfie in the app goes through this, so a holiday dresses her everywhere at once — on Today,
 * on a card, on the tour — without any screen having to know the calendar. The date is the
 * ministry's when it is known and the phone's otherwise (before sign-in).
 */
export function useSeasonalAccessory(asked: Accessory | null | undefined): Accessory | null {
  const { today } = useProfile()
  const date = today ?? localDate()
  const season = useMemo(() => seasonOn(date)?.accessory ?? null, [date])
  return season ?? asked ?? null
}
