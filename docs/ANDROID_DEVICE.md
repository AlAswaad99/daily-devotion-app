# The phone beyond the app (Android)

`apps/mobile/modules/temuagn-device` is a local Expo module with three jobs. JavaScript only ever
*writes down* what should happen (`src/lib/device-sync.ts`); Android does it later, with the app
closed, from what was written (`DeviceStore`, plain SharedPreferences).

## Home screen widget
Streak and today's devotion. `TodayWidgetProvider` redraws from the stored data (on the system's
30-minute schedule, on boot, and whenever Today writes new data). Tapping opens
`temuagn://day/<id>`. If the stored day is not the phone's today it keeps the streak and says to
open the app, instead of showing yesterday's devotion.

## Alarm reminder (Settings → Ring like an alarm)
Rings at the start of the devotion window until dismissed, snoozed (5/10/15 min) or opened.

- `AlarmScheduler` keeps exactly one alarm pending (`setAlarmClock`; falls back to
  `setAndAllowWhileIdle` when exact alarms are not allowed) and re-arms on every fire, boot, update,
  clock or time-zone change.
- `AlarmReceiver` stays quiet on a day the devotion is finished (`markCompleted` is called from
  `completeDay`) and always re-arms tomorrow first.
- `AlarmService` is a `mediaPlayback` foreground service: looping alarm-stream sound, vibration,
  wake lock, gives up after 10 minutes. Its notification has Snooze and Dismiss and a full-screen
  intent to `AlarmActivity` (over the lock screen).
- Android 12+ asks the member to allow exact alarms, Android 14+ may revoke the full-screen intent;
  both are explained and linked in Settings, each on a system screen.
- With the alarm on, the plain `daily_reminder` notification is dropped from the local ladder.
- Needs a device to verify: sound, lock-screen behaviour and OEM battery managers.

## Holiday icon (`plugins/with-seasonal-icons.js`)
The plugin moves the launcher entry from `MainActivity` to six `activity-alias` entries (default +
Enkutatash, Meskel, Genna, Timkat, Fasika), all but the default disabled, and copies the artwork from
`assets/seasonal-icons/res` (drawn by `scripts/make-seasonal-icons.py`). `syncAppIcon` enables the
right one from `lib/seasons.ts`, on app start. Some launchers restart the app when the entry it was
launched from is disabled, so it only switches when it has to (a handful of times a year).

## Elfie's holiday accessories
`lib/seasons.ts` finds the holiday (kenat's calendar, Fasika from Bahire Hasab) with a day either
side. `useSeasonalAccessory` puts the daisy crown, shamma or halo on every Elfie, replacing the
time-of-day sunglasses/mask. Drawn in both the vector build and `assets/rive/mascot.riv`
(`accessory` enum: `daisy`, `shamma`, `halo`).
