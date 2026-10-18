package org.temuagn.focus

import android.app.NotificationManager
import android.content.Context
import android.os.Build
import android.util.Log

/**
 * What we did to the phone, remembered outside the app's memory.
 *
 * Everything here exists because of one failure: leaving a member's phone silent
 * after a prayer session they walked away from. Nothing may depend on the React
 * Native runtime still being alive, because in the common case — home button, app
 * backgrounded, phone pocketed — it may not be by the time the session should end.
 *
 * So the fact that we changed Do Not Disturb, and what it was before, lives in
 * SharedPreferences. It survives the process being killed, and it is what lets a
 * later launch notice the phone is still silenced and put it back.
 */
internal object FocusState {
  private const val PREFS = "temuagn.focus"
  private const val KEY_HELD = "dnd_held"
  private const val KEY_PREVIOUS = "previous_filter"
  private const val KEY_DEADLINE = "deadline"
  private const val KEY_STUCK = "stuck_silent"

  private fun prefs(context: Context) =
    context.getSharedPreferences(PREFS, Context.MODE_PRIVATE)

  fun notifications(context: Context): NotificationManager =
    context.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager

  /**
   * Whether the app is allowed to change the interruption filter.
   *
   * Granted once by the member on a system settings screen; it cannot be requested
   * from a dialog. Without it, everything below silently does nothing, so it is
   * checked before a session claims it will silence anything.
   */
  fun canSilence(context: Context): Boolean =
    notifications(context).isNotificationPolicyAccessGranted

  fun isHeld(context: Context): Boolean = prefs(context).getBoolean(KEY_HELD, false)

  /**
   * True once, if the last restore could not happen because access was taken away and the phone is
   * still silenced. Reading it clears it: the member is told one time, and it is theirs to fix.
   */
  fun consumeStuck(context: Context): Boolean {
    val prefs = prefs(context)
    val stuck = prefs.getBoolean(KEY_STUCK, false)
    if (stuck) prefs.edit().putBoolean(KEY_STUCK, false).apply()
    return stuck
  }

  fun deadline(context: Context): Long = prefs(context).getLong(KEY_DEADLINE, 0L)

  /**
   * Silence the phone, remembering what it was set to first.
   *
   * The previous filter is recorded rather than assumed to be "all": a member who
   * already had Do Not Disturb on, or priority-only, must get *their* setting back
   * and not ours.
   */
  fun silence(context: Context, deadline: Long) {
    if (!canSilence(context)) return

    val manager = notifications(context)
    val previous = manager.currentInterruptionFilter

    prefs(context).edit()
      .putBoolean(KEY_HELD, true)
      .putInt(KEY_PREVIOUS, previous)
      .putLong(KEY_DEADLINE, deadline)
      .apply()

    Log.i("TemuagnFocus", "silencing notifications until $deadline (was $previous)")

    /*
     * Priority only, not total silence: the member's own starred contacts and repeat callers can
     * still ring through, which for a young person is a parent or a leader who needs them. A phone
     * already set stricter than that (nothing at all, or alarms only) keeps its own setting; a
     * prayer session must never loosen it.
     */
    val stricter = previous == NotificationManager.INTERRUPTION_FILTER_NONE ||
      previous == NotificationManager.INTERRUPTION_FILTER_ALARMS
    if (!stricter) {
      manager.setInterruptionFilter(NotificationManager.INTERRUPTION_FILTER_PRIORITY)
    }
  }

  /**
   * Put the phone back.
   *
   * Idempotent on purpose. It is called from the service's deadline, from
   * `onTaskRemoved`, from `onDestroy`, from an alarm that fires even if the process
   * is gone, and from the next launch — several of which will often happen for the
   * same session, and none of which may assume it is the only one.
   *
   * @param by which layer is restoring, logged so the overlapping paths can be told
   *   apart afterwards. Inferring which one acted from the resulting state is
   *   guesswork, and this is the feature least worth guessing about.
   */
  fun restore(context: Context, by: String = "unknown"): Boolean {
    val prefs = prefs(context)
    if (!prefs.getBoolean(KEY_HELD, false)) return false

    val previous = prefs.getInt(KEY_PREVIOUS, NotificationManager.INTERRUPTION_FILTER_ALL)
    prefs.edit().putBoolean(KEY_HELD, false).putLong(KEY_DEADLINE, 0L).apply()

    if (!canSilence(context)) {
      /*
       * Access was withdrawn mid-session, so nothing here can put the filter back. Whether Android
       * gives it back itself is not something to assume: if the phone is still silenced, remember
       * it so the member is told, rather than left wondering why nothing rings.
       */
      val current = notifications(context).currentInterruptionFilter
      val stillSilenced = current == NotificationManager.INTERRUPTION_FILTER_PRIORITY &&
        previous != NotificationManager.INTERRUPTION_FILTER_PRIORITY
      if (stillSilenced) prefs.edit().putBoolean(KEY_STUCK, true).apply()
      Log.w("TemuagnFocus", "could not restore notifications (by $by): access is gone, silenced=$stillSilenced")
      return false
    }

    run {
      val manager = notifications(context)
      /*
       * `UNKNOWN` is what the system reports when it has no opinion, and passing it
       * back is rejected. Falling back to `ALL` means the worst case is a phone that
       * rings when it might have been on priority-only — never one that stays mute.
       */
      val target =
        if (previous == NotificationManager.INTERRUPTION_FILTER_UNKNOWN) {
          NotificationManager.INTERRUPTION_FILTER_ALL
        } else {
          previous
        }
      manager.setInterruptionFilter(target)
    }
    Log.i("TemuagnFocus", "restored notifications (by $by, filter $previous)")
    return true
  }

  /** Android 14 requires a foreground service type; older versions ignore it. */
  val needsServiceType: Boolean = Build.VERSION.SDK_INT >= Build.VERSION_CODES.UPSIDE_DOWN_CAKE
}
