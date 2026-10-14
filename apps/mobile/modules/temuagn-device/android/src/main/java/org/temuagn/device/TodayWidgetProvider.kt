package org.temuagn.device

import android.app.PendingIntent
import android.appwidget.AppWidgetManager
import android.appwidget.AppWidgetProvider
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.net.Uri
import android.view.View
import android.widget.RemoteViews

/**
 * The home screen widget: the streak, and today's devotion.
 *
 * It draws from what the app last wrote to `DeviceStore`, so it needs no network and no running
 * app, and it redraws on the system's schedule and whenever the app has something new to say.
 * A tap opens today's devotion directly (the `temuagn://day/<id>` link the app already answers to);
 * with nothing to open it opens the app.
 *
 * What is stored belongs to a day. If that is not today on the phone's own clock — the app has not
 * been opened since yesterday — the widget does not pretend: it keeps the streak and says to open
 * the app, instead of showing yesterday's devotion as if it were today's.
 */
class TodayWidgetProvider : AppWidgetProvider() {

  override fun onUpdate(context: Context, manager: AppWidgetManager, ids: IntArray) {
    for (id in ids) manager.updateAppWidget(id, render(context))
  }

  companion object {
    /** Redraws every widget on the home screen; called when the app writes new data. */
    fun updateAll(context: Context) {
      val manager = AppWidgetManager.getInstance(context)
      val ids = manager.getAppWidgetIds(ComponentName(context, TodayWidgetProvider::class.java))
      if (ids.isEmpty()) return
      for (id in ids) manager.updateAppWidget(id, render(context))
    }

    private fun render(context: Context): RemoteViews {
      val views = RemoteViews(context.packageName, R.layout.temuagn_widget_today)
      val data = DeviceStore.widget(context)

      if (data == null) {
        // Never opened since it was added: the app has told us nothing yet.
        views.setTextViewText(R.id.temuagn_widget_streak, "–")
        views.setTextViewText(R.id.temuagn_widget_title, "Temuagn")
        views.setViewVisibility(R.id.temuagn_widget_passage, View.GONE)
        views.setViewVisibility(R.id.temuagn_widget_status, View.GONE)
        views.setOnClickPendingIntent(R.id.temuagn_widget_root, openApp(context, null))
        return views
      }

      val current = data.date == DeviceStore.today()
      views.setTextViewText(R.id.temuagn_widget_streak, data.streak.toString())
      views.setTextViewText(R.id.temuagn_widget_streak_label, data.streakLabel)
      views.setTextViewText(R.id.temuagn_widget_kicker, data.todayLabel)

      if (current && data.title.isNotEmpty()) {
        views.setTextViewText(R.id.temuagn_widget_title, data.title)
        views.setTextViewText(R.id.temuagn_widget_passage, data.passage)
        views.setViewVisibility(
          R.id.temuagn_widget_passage,
          if (data.passage.isEmpty()) View.GONE else View.VISIBLE,
        )
        views.setTextViewText(
          R.id.temuagn_widget_status,
          if (data.done) "✓ ${data.doneLabel}" else "${data.readLabel} →",
        )
      } else {
        views.setTextViewText(R.id.temuagn_widget_title, data.staleLabel)
        views.setViewVisibility(R.id.temuagn_widget_passage, View.GONE)
        views.setTextViewText(R.id.temuagn_widget_status, "")
      }
      views.setViewVisibility(R.id.temuagn_widget_status, View.VISIBLE)

      val target = if (current && data.dayId.isNotEmpty()) data.dayId else null
      views.setOnClickPendingIntent(R.id.temuagn_widget_root, openApp(context, target))
      return views
    }

    /** Opens today's devotion by its link, or just the app. */
    private fun openApp(context: Context, dayId: String?): PendingIntent {
      val intent = if (dayId != null) {
        Intent(Intent.ACTION_VIEW, Uri.parse("temuagn://day/$dayId")).setPackage(context.packageName)
      } else {
        context.packageManager.getLaunchIntentForPackage(context.packageName) ?: Intent()
      }
      intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TOP)
      return PendingIntent.getActivity(
        context,
        if (dayId != null) 1 else 0,
        intent,
        PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT,
      )
    }
  }
}
