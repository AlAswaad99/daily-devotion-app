import { formatRef } from '@abide/content'
import type { Language, StreakSummary } from '@abide/domain'
import {
  configureAlarm, currentAppIcon, deviceFeatures, markDevotionCompleted, setAppIcon, updateWidget,
} from '../../modules/temuagn-device'
import { loadAlarmSettings } from './alarm-settings'
import { translate } from './i18n'
import { seasonOn } from './seasons'
import { streakFace } from './streak-view'

/**
 * Telling the phone what its widget, its alarm and its icon should be.
 *
 * Everything here is "write it down for Android": the native side reads it later, with the app
 * closed. Each call is cheap, safe to repeat, and does nothing on a build without the native module
 * (the web, iOS, an old APK), so screens call these without checking.
 */

/** The phone's own date, `YYYY-MM-DD` — what a widget or an alarm means by "today". */
export function localDate(now: Date = new Date()): string {
  const month = String(now.getMonth() + 1).padStart(2, '0')
  const day = String(now.getDate()).padStart(2, '0')
  return `${now.getFullYear()}-${month}-${day}`
}

/** Redraws the home screen widget from what Today knows. */
export function pushWidget(input: {
  language: Language
  /** The summary the app itself shows, so the widget says what Today and the Streak screen say. */
  streak: StreakSummary | null
  today: string | null
  day: {
    id: string
    topic_en: string
    topic_am: string
    passage: Parameters<typeof formatRef>[0] | null
  } | null
  done: boolean
}): void {
  if (!deviceFeatures()) return
  const { language, day } = input
  const t = (key: Parameters<typeof translate>[0]) => translate(key, language)
  /*
   * The same face as the Streak screen: the streak while there is one, "4 of 7" while building
   * toward it, the held number marked as on hold. `current` alone read 0 in both of the latter.
   */
  const face = streakFace(input.streak, input.today)
  const label =
    face.stage === 'building' ? t('widgetBuilding') : face.stage === 'held' ? t('widgetHeld') : t('widgetStreak')
  updateWidget({
    streak: face.number,
    dayId: day?.id ?? '',
    title: day ? (language === 'am' ? day.topic_am : day.topic_en) : '',
    passage: day?.passage ? formatRef(day.passage, language) : '',
    date: localDate(),
    done: input.done,
    streakLabel: label,
    todayLabel: t('widgetToday'),
    doneLabel: t('widgetDone'),
    readLabel: t('widgetRead'),
    staleLabel: t('widgetStale'),
  })
}

/**
 * Sets the alarm from the saved settings and the member's devotion window. `startMinute` is the
 * window's start as minutes after midnight; the alarm rings then. Called whenever either changes.
 */
export async function syncAlarm(input: {
  language: Language
  name: string
  startMinute: number
}): Promise<void> {
  if (!deviceFeatures()) return
  const settings = await loadAlarmSettings()
  const { language } = input
  const t = (key: Parameters<typeof translate>[0], vars?: Record<string, string | number>) =>
    translate(key, language, vars)
  configureAlarm({
    enabled: settings.enabled,
    hour: Math.floor(input.startMinute / 60) % 24,
    minute: input.startMinute % 60,
    snoozeMinutes: settings.snoozeMinutes,
    title: t('alarmTitle'),
    body: input.name.trim() ? t('alarmBody', { name: input.name.trim() }) : t('alarmBodyPlain'),
    openLabel: t('alarmOpen'),
    snoozeLabel: t('alarmSnooze'),
    dismissLabel: t('alarmDismiss'),
  })
}

/** Signing out: nobody's streak on the next person's home screen, and no alarm for a member who has gone. */
export function clearDeviceState(): void {
  if (!deviceFeatures()) return
  configureAlarm({
    enabled: false, hour: 6, minute: 0, snoozeMinutes: 10, title: '', body: '',
    openLabel: '', snoozeLabel: '', dismissLabel: '',
  })
  updateWidget({
    streak: 0, dayId: '', title: '', passage: '', date: '', done: false,
    streakLabel: '', todayLabel: '', doneLabel: '', readLabel: '', staleLabel: '',
  })
}

/** Today's devotion is finished: the alarm stays quiet until tomorrow. */
export function noteDevotionFinished(): void {
  markDevotionCompleted(localDate())
}

/**
 * The app icon for a ministry date: the holiday's during a season, the everyday one otherwise.
 *
 * Switching can make some launchers restart the app, so it is only done when the icon actually has
 * to change — a handful of times a year — and by the caller when nothing is on screen to lose.
 */
export function syncAppIcon(ministryDate: string | null | undefined): void {
  if (!deviceFeatures()) return
  const wanted = seasonOn(ministryDate)?.key ?? 'default'
  if (currentAppIcon() !== wanted) setAppIcon(wanted)
}
