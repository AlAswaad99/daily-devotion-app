package org.temuagn.device

import android.content.ComponentName
import android.content.Context
import android.content.pm.PackageManager

/**
 * Switching the app's icon.
 *
 * Android has no call for it. The manifest instead declares one launcher entry per icon — each an
 * alias of the main activity, each with its own icon — and exactly one is enabled at a time. The
 * entries are written into the manifest by the app's config plugin (`plugins/with-seasonal-icons`),
 * named `Icon` plus the capitalised icon name, so `Icon_default`... is not used: `IconDefault`,
 * `IconEnkutatash`, and so on.
 *
 * Switching is done with `DONT_KILL_APP`, but some launchers still restart the app when the entry it
 * was started from is disabled, so the app only switches when it opens and nothing is on screen to
 * lose.
 */
object AppIcons {
  /** Every icon the manifest declares. The first is the everyday one. */
  val NAMES = listOf("default", "enkutatash", "meskel", "gena", "timket", "fasika")

  private fun alias(context: Context, name: String): ComponentName =
    ComponentName(context.packageName, "${context.packageName}.Icon${name.replaceFirstChar { it.uppercase() }}")

  fun current(context: Context): String = DeviceStore.currentIcon(context)

  /** Enables one entry and disables the rest. Returns false for a name the manifest does not declare. */
  fun set(context: Context, name: String): Boolean {
    if (name !in NAMES) return false
    if (name == current(context)) return true
    val packages = context.packageManager
    try {
      // The new one first, so that there is never a moment with no launcher entry at all.
      packages.setComponentEnabledSetting(
        alias(context, name), PackageManager.COMPONENT_ENABLED_STATE_ENABLED, PackageManager.DONT_KILL_APP,
      )
      for (other in NAMES) {
        if (other == name) continue
        packages.setComponentEnabledSetting(
          alias(context, other), PackageManager.COMPONENT_ENABLED_STATE_DISABLED, PackageManager.DONT_KILL_APP,
        )
      }
    } catch (error: IllegalArgumentException) {
      // An entry the build does not have (an older build): leave the icon as it is.
      return false
    }
    DeviceStore.setCurrentIcon(context, name)
    return true
  }
}
