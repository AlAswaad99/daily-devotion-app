package org.temuagn.device

import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent

/**
 * Putting things back after the phone has forgotten them.
 *
 * A restart clears every alarm; an update of the app does too; and a change of the clock or the time
 * zone moves what "six o'clock" means. In each case the alarm is set again from what was saved, and
 * the widget is drawn again so it is not blank until the app is next opened.
 */
class BootReceiver : BroadcastReceiver() {
  override fun onReceive(context: Context, intent: Intent) {
    val app = context.applicationContext
    AlarmScheduler.schedule(app)
    TodayWidgetProvider.updateAll(app)
  }
}
