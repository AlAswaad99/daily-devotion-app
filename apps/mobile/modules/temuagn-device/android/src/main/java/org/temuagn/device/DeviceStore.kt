package org.temuagn.device

import android.content.Context
import android.content.SharedPreferences
import java.text.SimpleDateFormat
import java.util.Calendar
import java.util.Date
import java.util.Locale

/**
 * What the widget, the alarm and the icon switch need to know while the app is not running.
 *
 * JavaScript writes it whenever something worth knowing changes — the streak, today's devotion, the
 * reminder time — and everything here reads it later without JavaScript: a widget redraws itself, an
 * alarm rings after a reboot, with the app long closed. Plain SharedPreferences, because nothing
 * here is large, and because a receiver woken by the system must be able to read it at once.
 */
object DeviceStore {
  private const val FILE = "temuagn_device"

  fun prefs(context: Context): SharedPreferences =
    context.applicationContext.getSharedPreferences(FILE, Context.MODE_PRIVATE)

  /** Today on the phone's own clock, `YYYY-MM-DD`: what "today" means to a widget or an alarm. */
  fun today(now: Long = System.currentTimeMillis()): String =
    SimpleDateFormat("yyyy-MM-dd", Locale.US).format(Date(now))

  /* ------------------------------------------------------------------ widget */

  data class WidgetData(
    val streak: Int,
    /** The devotion's id, for the link that opens it; empty when there is none today. */
    val dayId: String,
    val title: String,
    val passage: String,
    /** The phone's date this was written for. A widget showing yesterday's devotion says so. */
    val date: String,
    val done: Boolean,
    val streakLabel: String,
    val todayLabel: String,
    val doneLabel: String,
    val readLabel: String,
    val staleLabel: String,
  )

  fun saveWidget(context: Context, data: WidgetData) {
    prefs(context).edit()
      .putInt("widget.streak", data.streak)
      .putString("widget.dayId", data.dayId)
      .putString("widget.title", data.title)
      .putString("widget.passage", data.passage)
      .putString("widget.date", data.date)
      .putBoolean("widget.done", data.done)
      .putString("widget.streakLabel", data.streakLabel)
      .putString("widget.todayLabel", data.todayLabel)
      .putString("widget.doneLabel", data.doneLabel)
      .putString("widget.readLabel", data.readLabel)
      .putString("widget.staleLabel", data.staleLabel)
      .apply()
  }

  fun widget(context: Context): WidgetData? {
    val p = prefs(context)
    if (!p.contains("widget.date")) return null
    return WidgetData(
      streak = p.getInt("widget.streak", 0),
      dayId = p.getString("widget.dayId", "") ?: "",
      title = p.getString("widget.title", "") ?: "",
      passage = p.getString("widget.passage", "") ?: "",
      date = p.getString("widget.date", "") ?: "",
      done = p.getBoolean("widget.done", false),
      streakLabel = p.getString("widget.streakLabel", "day streak") ?: "day streak",
      todayLabel = p.getString("widget.todayLabel", "TODAY") ?: "TODAY",
      doneLabel = p.getString("widget.doneLabel", "Done") ?: "Done",
      readLabel = p.getString("widget.readLabel", "Tap to read") ?: "Tap to read",
      staleLabel = p.getString("widget.staleLabel", "Open Temuagn for today") ?: "Open Temuagn for today",
    )
  }

  /* ------------------------------------------------------------------- alarm */

  data class AlarmConfig(
    val enabled: Boolean,
    val hour: Int,
    val minute: Int,
    val snoozeMinutes: Int,
    val title: String,
    val body: String,
    val openLabel: String,
    val snoozeLabel: String,
    val dismissLabel: String,
  )

  fun saveAlarm(context: Context, config: AlarmConfig) {
    prefs(context).edit()
      .putBoolean("alarm.enabled", config.enabled)
      .putInt("alarm.hour", config.hour)
      .putInt("alarm.minute", config.minute)
      .putInt("alarm.snooze", config.snoozeMinutes)
      .putString("alarm.title", config.title)
      .putString("alarm.body", config.body)
      .putString("alarm.open", config.openLabel)
      .putString("alarm.snoozeLabel", config.snoozeLabel)
      .putString("alarm.dismissLabel", config.dismissLabel)
      .apply()
  }

  fun alarm(context: Context): AlarmConfig {
    val p = prefs(context)
    return AlarmConfig(
      enabled = p.getBoolean("alarm.enabled", false),
      hour = p.getInt("alarm.hour", 6),
      minute = p.getInt("alarm.minute", 0),
      snoozeMinutes = p.getInt("alarm.snooze", 10),
      title = p.getString("alarm.title", "Time for your devotion") ?: "",
      body = p.getString("alarm.body", "") ?: "",
      openLabel = p.getString("alarm.open", "Open") ?: "Open",
      snoozeLabel = p.getString("alarm.snoozeLabel", "Snooze") ?: "Snooze",
      dismissLabel = p.getString("alarm.dismissLabel", "Dismiss") ?: "Dismiss",
    )
  }

  /** When a snooze ends, in epoch milliseconds; 0 when nothing is snoozed. */
  fun snoozeUntil(context: Context): Long = prefs(context).getLong("alarm.snoozeUntil", 0)

  fun setSnoozeUntil(context: Context, at: Long) {
    prefs(context).edit().putLong("alarm.snoozeUntil", at).apply()
  }

  /** Set for the "test the alarm" ring, which must sound whatever the settings and the day say. */
  fun setTest(context: Context, on: Boolean) {
    prefs(context).edit().putBoolean("alarm.test", on).apply()
  }

  fun isTest(context: Context): Boolean = prefs(context).getBoolean("alarm.test", false)

  /** The phone's date on which today's devotion was finished: the alarm stays quiet that day. */
  fun completedOn(context: Context): String = prefs(context).getString("alarm.completed", "") ?: ""

  fun setCompletedOn(context: Context, date: String) {
    prefs(context).edit().putString("alarm.completed", date).apply()
  }

  /** The next time a given clock time comes round: today if it has not passed, otherwise tomorrow. */
  fun nextOccurrence(hour: Int, minute: Int, now: Long = System.currentTimeMillis()): Long {
    val at = Calendar.getInstance().apply {
      timeInMillis = now
      set(Calendar.HOUR_OF_DAY, hour)
      set(Calendar.MINUTE, minute)
      set(Calendar.SECOND, 0)
      set(Calendar.MILLISECOND, 0)
    }
    if (at.timeInMillis <= now) at.add(Calendar.DAY_OF_YEAR, 1)
    return at.timeInMillis
  }

  /* -------------------------------------------------------------------- icon */

  fun currentIcon(context: Context): String = prefs(context).getString("icon.current", "default") ?: "default"

  fun setCurrentIcon(context: Context, name: String) {
    prefs(context).edit().putString("icon.current", name).apply()
  }
}
