package org.temuagn.device

import android.app.AlarmManager
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.os.Build
import android.util.Log

/**
 * Putting the alarm on the system clock.
 *
 * There is only ever one alarm pending: the next time the reminder is due, or the end of a snooze
 * if one is running (which takes the place of tomorrow's until it has rung). It is set as an alarm
 * clock — the kind the system treats as the member's own, which wakes the phone out of Doze and
 * shows in the status bar — and re-set every time it fires, whenever the phone restarts, and
 * whenever the clock or the time zone changes. `schedule` can therefore be called any time and
 * always leaves the right single alarm.
 */
object AlarmScheduler {
  private const val TAG = "TemuagnAlarm"
  const val ACTION_FIRE = "org.temuagn.device.ALARM_FIRE"
  private const val REQUEST_FIRE = 7301
  private const val REQUEST_SHOW = 7302

  /** Whether the system will let this app set an exact alarm. Android 12+ asks the member once. */
  fun canScheduleExact(context: Context): Boolean {
    if (Build.VERSION.SDK_INT < Build.VERSION_CODES.S) return true
    val manager = context.getSystemService(Context.ALARM_SERVICE) as AlarmManager
    return manager.canScheduleExactAlarms()
  }

  /** The moment the next alarm is due, or `null` when the alarm is off. */
  fun nextTrigger(context: Context, now: Long = System.currentTimeMillis()): Long? {
    val config = DeviceStore.alarm(context)
    if (!config.enabled) return null
    val snooze = DeviceStore.snoozeUntil(context)
    if (snooze > now) return snooze
    return DeviceStore.nextOccurrence(config.hour, config.minute, now)
  }

  fun schedule(context: Context) {
    val app = context.applicationContext
    cancel(app)
    val at = nextTrigger(app) ?: return
    setAt(app, at)
  }

  /** Rings in a few seconds, once, whatever the settings say: the "test the alarm" button. */
  fun scheduleTest(context: Context, afterMillis: Long = 5_000) {
    val app = context.applicationContext
    cancel(app)
    // The test must ring even when the alarm is switched off and even on a day already read.
    DeviceStore.setTest(app, true)
    setAt(app, System.currentTimeMillis() + afterMillis)
  }

  private fun setAt(context: Context, at: Long) {
    val manager = context.getSystemService(Context.ALARM_SERVICE) as AlarmManager
    val fire = fireIntent(context)
    try {
      if (canScheduleExact(context)) {
        manager.setAlarmClock(AlarmManager.AlarmClockInfo(at, showIntent(context)), fire)
      } else {
        // Not allowed to be exact: still wake the phone, as close to the time as the system will.
        manager.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, at, fire)
      }
    } catch (error: SecurityException) {
      Log.w(TAG, "exact alarm refused; falling back", error)
      manager.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, at, fire)
    }
  }

  fun cancel(context: Context) {
    val manager = context.getSystemService(Context.ALARM_SERVICE) as AlarmManager
    manager.cancel(fireIntent(context))
  }

  private fun fireIntent(context: Context): PendingIntent {
    val intent = Intent(context, AlarmReceiver::class.java).setAction(ACTION_FIRE)
    return PendingIntent.getBroadcast(
      context, REQUEST_FIRE, intent, PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT,
    )
  }

  /** What tapping the alarm's icon in the status bar opens: the app. */
  private fun showIntent(context: Context): PendingIntent {
    val launch = context.packageManager.getLaunchIntentForPackage(context.packageName) ?: Intent()
    return PendingIntent.getActivity(
      context, REQUEST_SHOW, launch, PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT,
    )
  }
}
