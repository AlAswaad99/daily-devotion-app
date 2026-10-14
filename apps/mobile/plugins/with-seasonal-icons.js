/**
 * Alternate launcher icons for Android, for the Ethiopian holidays.
 *
 * Android cannot change an app's icon at run time. What it can do is switch between launcher entries
 * the manifest already declares, so this plugin declares one per icon: an `activity-alias` of the
 * main activity for the everyday icon and one for each holiday, all but the everyday one disabled.
 * The app enables one and disables the rest (`modules/temuagn-device`, `AppIcons`).
 *
 * It does two things to the generated project:
 *
 *  1. The main activity stops being the launcher entry (an alias is the launcher entry now, or the
 *     app would show two icons), and the aliases are added. The main activity keeps its other
 *     intent filters, so the `temuagn://` links, the widget and notifications still open it.
 *  2. The icon artwork from `assets/seasonal-icons/res`, which `scripts/make-seasonal-icons.py`
 *     draws, is copied into the project's resources.
 *
 * The names must match `AppIcons.NAMES` in the native module.
 */
const fs = require('node:fs')
const path = require('node:path')
const { withAndroidManifest, withDangerousMod } = require('@expo/config-plugins')

const NAMES = ['default', 'enkutatash', 'meskel', 'gena', 'timket', 'fasika']

const className = (name) => `.Icon${name.charAt(0).toUpperCase()}${name.slice(1)}`
const iconRef = (name, round) =>
  `@mipmap/ic_launcher${name === 'default' ? '' : `_${name}`}${round ? '_round' : ''}`

const isLauncher = (filter) =>
  (filter.category ?? []).some((c) => c.$['android:name'] === 'android.intent.category.LAUNCHER')

function withManifest(config) {
  return withAndroidManifest(config, (cfg) => {
    const application = cfg.modResults.manifest.application[0]
    const main = application.activity.find((a) => a.$['android:name'] === '.MainActivity')
    if (!main) throw new Error('with-seasonal-icons: MainActivity not found in the manifest')

    // The launcher entry moves to the aliases.
    main['intent-filter'] = (main['intent-filter'] ?? []).filter((f) => !isLauncher(f))

    // Idempotent: a second prebuild must not stack up aliases.
    application['activity-alias'] = (application['activity-alias'] ?? []).filter(
      (a) => !NAMES.some((n) => a.$['android:name'] === className(n)),
    )

    for (const name of NAMES) {
      application['activity-alias'].push({
        $: {
          'android:name': className(name),
          'android:targetActivity': '.MainActivity',
          'android:enabled': name === 'default' ? 'true' : 'false',
          'android:exported': 'true',
          'android:icon': iconRef(name, false),
          'android:roundIcon': iconRef(name, true),
          'android:label': '@string/app_name',
        },
        'intent-filter': [
          {
            action: [{ $: { 'android:name': 'android.intent.action.MAIN' } }],
            category: [{ $: { 'android:name': 'android.intent.category.LAUNCHER' } }],
          },
        ],
      })
    }
    return cfg
  })
}

function withIconArtwork(config) {
  return withDangerousMod(config, [
    'android',
    async (cfg) => {
      const from = path.join(cfg.modRequest.projectRoot, 'assets', 'seasonal-icons', 'res')
      const to = path.join(cfg.modRequest.platformProjectRoot, 'app', 'src', 'main', 'res')
      if (fs.existsSync(from)) fs.cpSync(from, to, { recursive: true })
      return cfg
    },
  ])
}

module.exports = (config) => withIconArtwork(withManifest(config))
