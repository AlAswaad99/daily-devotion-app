package org.temuagn.device

import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.app.Service
import android.content.Context
import android.content.Intent
import android.content.pm.ServiceInfo
import android.graphics.drawable.Icon
import android.media.AudioAttributes
import android.media.MediaPlayer
import android.media.RingtoneManager
import android.os.Build
import android.os.Handler
import android.os.IBinder
import android.os.Looper
import android.os.PowerManager
import android.os.VibrationEffect
import android.os.Vibrator
import android.util.Log

/**
 * The ringing: a sound that keeps going until the member does something about it.
 *
 * It is a foreground service because that is what lets a sound play, with the screen off and the
 * app closed, for as long as it needs to. Three things end it: **Dismiss** (stop, and tomorrow's
 * alarm is already set), **Snooze** (stop, and ring again after the chosen number of minutes), or
 * **Open** (stop, and go to the devotion). If the member does none of them it gives up after ten
 * minutes rather than ring for ever — a phone left in another room should not be a siren.
 *
 * The notification carries the same three buttons and a full-screen intent, so over the lock screen
 * the alarm appears as a screen of its own (`AlarmActivity`), and on an unlocked phone as a
 * notification at the top of the screen.
 */
class AlarmService : Service() {

  companion object {
    private const val TAG = "TemuagnAlarm"
    const val ACTION_START = "org.temuagn.device.ALARM_START"
    const val ACTION_SNOOZE = "org.temuagn.device.ALARM_SNOOZE"
    const val ACTION_DISMISS = "org.temuagn.device.ALARM_DISMISS"

    private const val CHANNEL = "temuagn.alarm"
    private const val NOTIFICATION_ID = 8802
    private const val GIVE_UP_MS = 10 * 60 * 1000L

    fun start(context: Context) {
      val intent = Intent(context, AlarmService::class.java).setAction(ACTION_START)
      context.startForegroundService(intent)
    }

    fun snooze(context: Context) {
      context.startService(Intent(context, AlarmService::class.java).setAction(ACTION_SNOOZE))
    }

    fun dismiss(context: Context) {
      context.startService(Intent(context, AlarmService::class.java).setAction(ACTION_DISMISS))
    }
  }

  private val handler = Handler(Looper.getMainLooper())
  private var giveUp: Runnable? = null
  private var player: MediaPlayer? = null
  private var wakeLock: PowerManager.WakeLock? = null

  override fun onBind(intent: Intent?): IBinder? = null

  override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
    when (intent?.action) {
      ACTION_SNOOZE -> snoozeNow()
      ACTION_DISMISS -> stopRinging()
      else -> ring()
    }
    return START_NOT_STICKY
  }

  override fun onDestroy() {
    release()
    super.onDestroy()
  }

  /* ---------------------------------------------------------------- ringing */

  private fun ring() {
    val config = DeviceStore.alarm(this)
    ensureChannel()
    val notification = buildNotification(config)
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
      startForeground(NOTIFICATION_ID, notification, ServiceInfo.FOREGROUND_SERVICE_TYPE_MEDIA_PLAYBACK)
    } else {
      startForeground(NOTIFICATION_ID, notification)
    }

    val power = getSystemService(Context.POWER_SERVICE) as PowerManager
    wakeLock = power.newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "temuagn:alarm").apply {
      acquire(GIVE_UP_MS + 5_000)
    }

    startSound()
    startVibration()

    giveUp = Runnable { stopRinging() }.also { handler.postDelayed(it, GIVE_UP_MS) }
  }

  private fun startSound() {
    release(soundOnly = true)
    val uri = RingtoneManager.getDefaultUri(RingtoneManager.TYPE_ALARM)
      ?: RingtoneManager.getDefaultUri(RingtoneManager.TYPE_RINGTONE)
      ?: return
    try {
      player = MediaPlayer().apply {
        setAudioAttributes(
          AudioAttributes.Builder()
            .setUsage(AudioAttributes.USAGE_ALARM)
            .setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION)
            .build(),
        )
        setDataSource(this@AlarmService, uri)
        isLooping = true
        prepare()
        start()
      }
    } catch (error: Exception) {
      // No sound is better than no alarm: the notification and the vibration still reach them.
      Log.w(TAG, "could not play the alarm sound", error)
      player = null
    }
  }

  @Suppress("DEPRECATION")
  private fun startVibration() {
    val vibrator = getSystemService(Context.VIBRATOR_SERVICE) as? Vibrator ?: return
    val pattern = longArrayOf(0, 700, 500)
    try {
      if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
        vibrator.vibrate(VibrationEffect.createWaveform(pattern, 0))
      } else {
        vibrator.vibrate(pattern, 0)
      }
    } catch (error: Exception) {
      Log.w(TAG, "could not vibrate", error)
    }
  }

  /* ------------------------------------------------------------- what ends it */

  private fun snoozeNow() {
    val minutes = DeviceStore.alarm(this).snoozeMinutes.coerceIn(1, 60)
    DeviceStore.setSnoozeUntil(this, System.currentTimeMillis() + minutes * 60_000L)
    // This replaces tomorrow's alarm until the snooze has rung; the receiver puts tomorrow's back.
    AlarmScheduler.schedule(this)
    stopRinging()
  }

  private fun stopRinging() {
    release()
    stopForeground(STOP_FOREGROUND_REMOVE)
    stopSelf()
  }

  private fun release(soundOnly: Boolean = false) {
    player?.let {
      try {
        if (it.isPlaying) it.stop()
      } catch (error: IllegalStateException) {
        // Already stopped.
        Log.d(TAG, "player was already stopped", error)
      }
      it.release()
    }
    player = null
    if (soundOnly) return

    giveUp?.let { handler.removeCallbacks(it) }
    giveUp = null
    (getSystemService(Context.VIBRATOR_SERVICE) as? Vibrator)?.cancel()
    wakeLock?.let { if (it.isHeld) it.release() }
    wakeLock = null
  }

  /* ----------------------------------------------------------- notification */

  private fun ensureChannel() {
    if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) return
    val manager = getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
    if (manager.getNotificationChannel(CHANNEL) != null) return
    // The sound is the service's own, so the channel is silent: two sounds would be worse than one.
    val channel = NotificationChannel(CHANNEL, "Alarm", NotificationManager.IMPORTANCE_HIGH).apply {
      description = "The daily devotion alarm"
      setSound(null, null)
      enableVibration(false)
      lockscreenVisibility = Notification.VISIBILITY_PUBLIC
    }
    manager.createNotificationChannel(channel)
  }

  @Suppress("DEPRECATION")
  private fun buildNotification(config: DeviceStore.AlarmConfig): Notification {
    val builder = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
      Notification.Builder(this, CHANNEL)
    } else {
      Notification.Builder(this).setPriority(Notification.PRIORITY_MAX)
    }

    val screen = PendingIntent.getActivity(
      this, 1, Intent(this, AlarmActivity::class.java).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK),
      PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT,
    )
    val snooze = PendingIntent.getService(
      this, 2, Intent(this, AlarmService::class.java).setAction(ACTION_SNOOZE),
      PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT,
    )
    val dismiss = PendingIntent.getService(
      this, 3, Intent(this, AlarmService::class.java).setAction(ACTION_DISMISS),
      PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT,
    )

    fun action(label: String, intent: PendingIntent) = Notification.Action.Builder(
      Icon.createWithResource(this, android.R.drawable.ic_lock_idle_alarm), label, intent,
    ).build()

    return builder
      .setSmallIcon(android.R.drawable.ic_lock_idle_alarm)
      .setContentTitle(config.title)
      .setContentText(config.body)
      .setCategory(Notification.CATEGORY_ALARM)
      .setVisibility(Notification.VISIBILITY_PUBLIC)
      .setOngoing(true)
      .setAutoCancel(false)
      .setContentIntent(screen)
      .setFullScreenIntent(screen, true)
      .addAction(action(config.snoozeLabel, snooze))
      .addAction(action(config.dismissLabel, dismiss))
      .build()
  }
}
