package org.temuagn.device

import android.app.NotificationManager
import android.content.Context
import android.content.Intent
import android.net.Uri
import android.os.Build
import android.os.PowerManager
import android.provider.Settings
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

/**
 * What JavaScript can ask of the phone beyond the app: the home screen widget, the alarm, and the
 * icon.
 *
 * JavaScript only ever *writes down* what should happen — the streak, the reminder time, which icon
 * — and Android does it, later, with the app closed. Everything that must still work then lives in
 * the receivers and services, which read `DeviceStore`; nothing here is on the path of an alarm
 * actually ringing.
 */
class TemuagnDeviceModule : Module() {

  private val context: Context
    get() = requireNotNull(appContext.reactContext) { "no app context" }

  private fun string(map: Map<String, Any?>, key: String, fallback: String = ""): String =
    (map[key] as? String) ?: fallback

  private fun int(map: Map<String, Any?>, key: String, fallback: Int = 0): Int =
    (map[key] as? Number)?.toInt() ?: fallback

  override fun definition() = ModuleDefinition {
    Name("TemuagnDevice")

    /** Whether battery saver is on, so looping animation can hold still. */
    Function("powerSaveMode") {
      (context.getSystemService(Context.POWER_SERVICE) as PowerManager).isPowerSaveMode
    }

    /* ------------------------------------------------------------------ widget */

    /** Writes what the widget shows, and redraws it now. */
    Function("updateWidget") { data: Map<String, Any?> ->
      DeviceStore.saveWidget(
        context,
        DeviceStore.WidgetData(
          streak = int(data, "streak"),
          dayId = string(data, "dayId"),
          title = string(data, "title"),
          passage = string(data, "passage"),
          date = string(data, "date", DeviceStore.today()),
          done = (data["done"] as? Boolean) ?: false,
          streakLabel = string(data, "streakLabel", "day streak"),
          todayLabel = string(data, "todayLabel", "TODAY"),
          doneLabel = string(data, "doneLabel", "Done"),
          readLabel = string(data, "readLabel", "Tap to read"),
          staleLabel = string(data, "staleLabel", "Open Elfegn for today"),
        ),
      )
      TodayWidgetProvider.updateAll(context)
    }

    /* ------------------------------------------------------------------- alarm */

    /** Saves the alarm's settings and puts the single next alarm on the system clock. */
    Function("configureAlarm") { data: Map<String, Any?> ->
      DeviceStore.saveAlarm(
        context,
        DeviceStore.AlarmConfig(
          enabled = (data["enabled"] as? Boolean) ?: false,
          hour = int(data, "hour", 6).coerceIn(0, 23),
          minute = int(data, "minute", 0).coerceIn(0, 59),
          snoozeMinutes = int(data, "snoozeMinutes", 10).coerceIn(1, 60),
          title = string(data, "title", "Time for your devotion"),
          body = string(data, "body"),
          openLabel = string(data, "openLabel", "Open"),
          snoozeLabel = string(data, "snoozeLabel", "Snooze"),
          dismissLabel = string(data, "dismissLabel", "Dismiss"),
        ),
      )
      DeviceStore.setSnoozeUntil(context, 0)
      AlarmScheduler.schedule(context)
    }

    /** Tells the alarm today's devotion is finished, so it stays quiet for the rest of the day. */
    Function("markCompleted") { date: String -> DeviceStore.setCompletedOn(context, date) }

    /** Whether the member has allowed exact alarms, and whether the alarm may take over the screen. */
    Function("alarmStatus") {
      val manager = context.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
      mapOf(
        "exact" to AlarmScheduler.canScheduleExact(context),
        "fullScreen" to (Build.VERSION.SDK_INT < 34 || manager.canUseFullScreenIntent()),
        "notifications" to manager.areNotificationsEnabled(),
      )
    }

    /** Exact alarms are allowed on a system screen, not by a dialog. */
    Function("openExactAlarmSettings") {
      if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
        context.startActivity(
          Intent(Settings.ACTION_REQUEST_SCHEDULE_EXACT_ALARM, Uri.parse("package:${context.packageName}"))
            .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK),
        )
      }
    }

    Function("openFullScreenSettings") {
      if (Build.VERSION.SDK_INT >= 34) {
        context.startActivity(
          Intent(Settings.ACTION_MANAGE_APP_USE_FULL_SCREEN_INTENT, Uri.parse("package:${context.packageName}"))
            .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK),
        )
      }
    }

    /** Rings in five seconds, so the member can hear what they have asked for. */
    Function("testAlarm") { AlarmScheduler.scheduleTest(context) }

    /* -------------------------------------------------------------------- icon */

    Function("setAppIcon") { name: String -> AppIcons.set(context, name) }

    Function("currentAppIcon") { AppIcons.current(context) }
  }
}
