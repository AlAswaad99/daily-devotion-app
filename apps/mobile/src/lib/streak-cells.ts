import type { CalendarCell, DayFace } from '../components/StreakCalendar'

export interface CellDay {
  id: string
  scheduled_date: string
}

export interface CellCompletion {
  devotion_day_id: string
  method: 'live' | 'backfill' | 'repair'
}

/**
 * How each scheduled day looks on the calendar and the strip: read, restored, read late, missed,
 * still to come, or from before the member joined. Shared by the Streak screen and the developer
 * Streak lab so both draw the same days the same way.
 */
export function streakCells(
  days: CellDay[],
  completions: CellCompletion[],
  joinedOn: string | null,
  today: string | null,
): Map<string, CalendarCell> {
  const methods = new Map(completions.map((c) => [c.devotion_day_id, c.method]))
  const map = new Map<string, CalendarCell>()
  for (const day of days) {
    const method = methods.get(day.id)
    const state: DayFace =
      joinedOn && day.scheduled_date < joinedOn
        ? 'preJoin'
        : method === 'repair'
          ? 'repaired'
          : method === 'backfill'
            ? 'backfilled'
            : method === 'live'
              ? 'counted'
              : today && day.scheduled_date >= today
                ? 'future'
                : 'missed'
    map.set(day.scheduled_date, { id: day.id, state })
  }
  return map
}
