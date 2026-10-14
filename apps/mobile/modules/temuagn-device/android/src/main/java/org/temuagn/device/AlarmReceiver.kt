package org.temuagn.device

import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.util.Log

/**
 * The alarm's moment arriving.
 *
 * It decides whether to ring, and always re-arms for the next day first, so that nothing that goes
 * wrong while ringing can leave tomorrow without an alarm. It stays quiet on a day the devotion has
 * already been finished — the app tells it — because an alarm for something already done is the
 * quickest way to get an alarm turned off.
 */
class AlarmReceiver : BroadcastReceiver() {
  override fun onReceive(context: Context, intent: Intent) {
    if (intent.action != AlarmScheduler.ACTION_FIRE) return
    val app = context.applicationContext

    val config = DeviceStore.alarm(app)
    val test = DeviceStore.isTest(app)
    DeviceStore.setTest(app, false)
    // A snooze that has ended is over; the next alarm is tomorrow's.
    DeviceStore.setSnoozeUntil(app, 0)

    val doneToday = DeviceStore.completedOn(app) == DeviceStore.today()
    val shouldRing = test || (config.enabled && !doneToday)

    // Tomorrow's alarm first, whatever happens next.
    AlarmScheduler.schedule(app)

    if (!shouldRing) return
    try {
      AlarmService.start(app)
    } catch (error: Exception) {
      Log.w("TemuagnAlarm", "could not start the ringing service", error)
    }
  }
}
