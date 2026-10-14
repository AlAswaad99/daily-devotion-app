package org.temuagn.device

import android.app.Activity
import android.app.KeyguardManager
import android.content.Context
import android.content.Intent
import android.graphics.Color
import android.graphics.Typeface
import android.graphics.drawable.GradientDrawable
import android.os.Build
import android.os.Bundle
import android.view.Gravity
import android.view.ViewGroup
import android.view.WindowManager
import android.widget.Button
import android.widget.LinearLayout
import android.widget.TextView

/**
 * The alarm as a screen of its own, over the lock screen.
 *
 * Built in code, not from a layout, because it is small and because nothing about it may depend on
 * the app's own resources or theme being loaded: it has to appear when the app is not running. Three
 * buttons, biggest first: open the devotion, snooze, dismiss. Each tells the ringing service what to
 * do and closes this screen; the sound is the service's, so it stops no matter how this ends.
 */
class AlarmActivity : Activity() {

  override fun onCreate(savedInstanceState: Bundle?) {
    super.onCreate(savedInstanceState)

    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O_MR1) {
      setShowWhenLocked(true)
      setTurnScreenOn(true)
    } else {
      @Suppress("DEPRECATION")
      window.addFlags(
        WindowManager.LayoutParams.FLAG_SHOW_WHEN_LOCKED or
          WindowManager.LayoutParams.FLAG_TURN_SCREEN_ON,
      )
    }
    window.addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)

    val config = DeviceStore.alarm(this)
    setContentView(build(config))
  }

  private fun dp(value: Int): Int = (value * resources.displayMetrics.density).toInt()

  private fun build(config: DeviceStore.AlarmConfig): LinearLayout {
    val root = LinearLayout(this).apply {
      orientation = LinearLayout.VERTICAL
      gravity = Gravity.CENTER
      setBackgroundColor(Color.parseColor("#0A1005"))
      setPadding(dp(28), dp(48), dp(28), dp(36))
      layoutParams = ViewGroup.LayoutParams(
        ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT,
      )
    }

    root.addView(
      TextView(this).apply {
        text = "⏰"
        textSize = 54f
        gravity = Gravity.CENTER
      },
    )
    root.addView(
      TextView(this).apply {
        text = config.title
        textSize = 28f
        setTypeface(typeface, Typeface.BOLD)
        setTextColor(Color.parseColor("#F4F2E2"))
        gravity = Gravity.CENTER
        setPadding(0, dp(18), 0, dp(10))
      },
    )
    if (config.body.isNotEmpty()) {
      root.addView(
        TextView(this).apply {
          text = config.body
          textSize = 16f
          setTextColor(Color.parseColor("#B9C2A0"))
          gravity = Gravity.CENTER
          setPadding(0, 0, 0, dp(40))
        },
      )
    }

    root.addView(button(config.openLabel, "#A9C86A", "#0A1005") { open() })
    root.addView(button("${config.snoozeLabel} · ${config.snoozeMinutes}", "#1A2410", "#F4F2E2") { snooze() })
    root.addView(button(config.dismissLabel, "#00000000", "#B9C2A0") { dismiss() })
    return root
  }

  private fun button(label: String, background: String, foreground: String, onClick: () -> Unit): Button =
    Button(this).apply {
      text = label
      isAllCaps = false
      textSize = 17f
      setTextColor(Color.parseColor(foreground))
      this.background = GradientDrawable().apply {
        cornerRadius = dp(18).toFloat()
        setColor(Color.parseColor(background))
      }
      layoutParams = LinearLayout.LayoutParams(
        ViewGroup.LayoutParams.MATCH_PARENT, dp(56),
      ).apply { topMargin = dp(12) }
      setOnClickListener { onClick() }
    }

  private fun snooze() {
    AlarmService.snooze(this)
    finish()
  }

  private fun dismiss() {
    AlarmService.dismiss(this)
    finish()
  }

  /** Stops the ringing and goes to the devotion, asking the lock screen to step aside first. */
  private fun open() {
    AlarmService.dismiss(this)
    val keyguard = getSystemService(Context.KEYGUARD_SERVICE) as KeyguardManager
    val launch = packageManager.getLaunchIntentForPackage(packageName)
    val go = {
      launch?.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TOP)
      if (launch != null) startActivity(launch)
      finish()
    }
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O && keyguard.isKeyguardLocked) {
      keyguard.requestDismissKeyguard(
        this,
        object : KeyguardManager.KeyguardDismissCallback() {
          override fun onDismissSucceeded() = go()
          override fun onDismissCancelled() = finish()
        },
      )
    } else {
      go()
    }
  }
}
