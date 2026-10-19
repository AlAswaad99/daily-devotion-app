# Premium-feel audit: states, consistency, failure, tone

Audited 2026-10-18 against `main` (with the working tree's uncommitted changes). No code was changed.
Everything below cites code I read. Anything that needs a phone to confirm is marked **(needs manual check)**.

Ground rules agreed before the audit:

- The streak rules in `docs/STREAK.md` are the intended rules. The streak day is the Addis Ababa (EAT) day. The server's answer wins.
- Android and iOS are both required. Where iOS cannot do what Android does (Do Not Disturb), the app should be honest about it and offer the best alternative.
- The tone is warm and pastoral. Gentle and factual on failure, never guilt. Elfie shows the mood; text gives the facts.
- Amharic copy below is a **draft for a native-speaker check**. It follows the app's dominant register: informal, masculine singular.

---

## 1. Top 5 fixes

Ranked by trust and retention cost against effort, with streak integrity, DND restoration and reminder reliability weighted heavily.

### #1 Offline across midnight, the app keeps living in yesterday, and today can't be read at all

**Where:**
- `src/data/repository.ts:68` `ministryToday()` reads `META_TODAY`.
- That value is only ever written by a successful pull (`src/sync/sync.ts:417`, `src/lib/profile.tsx:303`).
- Future days arrive as locked shells: purpose, prayer and passage are empty until the server's date reaches them (`supabase/migrations/20260910000100_locked_future_days.sql`).

**What happens now.** Take a member who was last online yesterday. At 6am today, still offline:

- Today's screen still shows **yesterday's** date (`index.tsx:331`) and yesterday's devotion as "Today's devotion", under a morning sky drawn from the device clock (`v3-logic.ts:30`).
- If yesterday's day was already read, the card says "Done for today" and nothing invites them to read.
- If they read it now, `completeDay` guesses `'live'`, because the date equals the stale "today" (`repository.ts:278`). The finish screen then runs the full streak celebration (`finish/[id].tsx:113`).
- On the next sync the server judges the claim by the EAT date of `client_completed_at`. That date is today, so the claim is `'backfill'`. The streak quietly drops on the next pull. Nobody says why.
- Today's real devotion is not on the phone at all, because it synced as a locked shell. The "offline-first" app cannot be used offline on the first day without a connection.

**Why it hurts.** This is exactly the moment the streak exists for: a member who shows up faithfully on a bad-network day. The app celebrates them, then later takes the streak away in silence. It's the most trust-damaging thing in the audit, and it hits the audience most likely to be offline.

**Fix (two parts, each small):**

1. **Never let "today" go stale.** Use `max(META_TODAY, eatDate(new Date()))` as today. `eatDate` already exists in `src/lib/local-ladder.ts:135`. The server still judges every claim, so a wrong phone clock can't cheat the streak. It can only show a different card. The Today header, the streak, the widget and the ladder then all agree.
2. **When today's row is missing or still locked**, show an honest card instead of yesterday's. Reading any time today still counts, because the server judges by the phone's completion time, so say so:

   > **Today's devotion hasn't reached this phone yet**
   > Connect for a moment to download it. Reading it any time today still counts toward your streak.
   > [Try again]
   >
   > *am (draft):* **የዛሬው ጥሞና ገና ወደዚህ ስልክ አልደረሰም** — ለአፍታ ከኢንተርኔት ጋር ተገናኝ። ዛሬ በማንኛውም ሰዓት ብታነበው ለተከታታይህ ይቆጠራል።

**A decision for you (medium effort, new migration).** Should the server ship *tomorrow's* full content a day early, with the app keeping it locked until the EAT date arrives on the phone? That removes the "must be online every morning" requirement. The streak stays safe because `plausible_live_claim` still judges every claim. The cost is that someone who winds their clock forward can read a day early, which doesn't affect the streak.

---

### #2 Queued work can silently stop syncing for good, while the app says "waiting for a connection"

**Where:**
- `src/sync/outbox.ts:31` sets `MAX_ATTEMPTS = 8`.
- `sync.ts:215` calls `recordFailure` on every RPC error, network timeouts included.
- `stuck()` (`outbox.ts:127`) is never called anywhere.
- `pendingCount()` (`outbox.ts:93`) still counts stuck rows.

**What happens now:**

- On flaky 3G, each timed-out flush counts as a failed attempt for every item in the batch. After 8 bad moments, those completions, reflections and prayer sessions are never sent again.
- One item the server errors on (rather than rejects) fails the whole batch, because it's one transaction. That poisons everything queued with it.
- Today keeps showing "3 saved on this phone, waiting for a connection" (`index.tsx:487`), even on perfect Wi-Fi, forever.
- The server never learns about those days. On a new phone or after a reinstall, the streak simply isn't there.
- Separately, items the server *rejects* are deleted with only a log line (`outbox.ts:111`). The local row still shows the day as read.

**Fix (small):**

- Count an attempt only for a server refusal. `isServerRefusal` in `src/lib/offline.ts` already makes exactly this distinction for the profile patch, and the outbox should use the same rule.
- After a batch fails on the server's side, retry items one at a time, so one bad row can't hold the rest hostage.
- Surface `stuck()` in Settings, and on Today in place of the "waiting" line:

  > **2 things couldn't reach the server**
  > They're still safe on this phone. [Try again]
  >
  > *am (draft):* **2 ነገሮች ወደ አገልጋዩ መድረስ አልቻሉም** — አሁንም በዚህ ስልክ ላይ ደህና ናቸው። [እንደገና ሞክር]

  "Try again" resets `attempts` to 0 and forces a sync.

---

### #3 Signing out deletes unsynced work, with no confirmation

**Where:**
- `app/settings.tsx:316` signs out on a single tap.
- `src/lib/profile.tsx:384` then runs `clearLocalData()`.
- That deletes `outbox`, `day_completions`, `reflections` and `notes` (`src/db/database.ts:136`).
- Separately, "Delete my data" offline does nothing visible: `if (error) return` at `settings.tsx:135`.

**What happens now.** A member writes three reflections on the bus, offline, then signs out to let a sibling sign in. Those reflections, and any completions that never reached the server, are gone. Nothing warns them, and nothing can undo it.

**Fix (small).** Confirm sign-out every time. Before signing out, try a forced sync. If `pendingCount() > 0` afterwards, warn plainly:

> **Sign out?**
> 3 things on this phone haven't reached the server yet. If you sign out now, they'll be lost. Connect first to keep them.
> [Stay signed in] [Sign out anyway]
>
> *am (draft):* **ልትወጣ ነው?** — በዚህ ስልክ ላይ ያሉ 3 ነገሮች ገና ወደ አገልጋዩ አልደረሱም። አሁን ከወጣህ ይጠፋሉ። እንዲቀመጡ መጀመሪያ ተገናኝ።

For "Delete my data" when the request fails, show `restoreCouldNotReach`'s pattern: "Could not reach the server. Nothing was deleted — try again when you have a connection."

---

### #4 Focus doesn't silence anything for anyone, and nothing tells the member

**Where:**
- `app/(tabs)/focus.tsx:386–397`: the "Allow silencing" card is commented out.
- `FocusState.silence` returns early without notification-policy access (`FocusState.kt:54`).

**What happens now.** Android has no way to request DND access except a system settings screen, and nothing in the app leads there. So for every member who hasn't found that screen on their own, Focus is a plain timer. The tab, the notification and the feature list all imply silence.

The DND restore machinery is careful and good: deadline, `onTaskRemoved`, `onDestroy`, an alarm backstop, a boot receiver, and a repair on launch. But several smaller gaps add up:

- **No "time's up" signal.** When the deadline passes with the phone face-down, the service removes its notification silently (`FocusService.kt:116`). A member praying with eyes closed doesn't know the session ended, or that their phone is ringing again.
- **The "repair on launch" layer only runs when the Focus tab gains focus** (`focus.tsx:105`), not on app launch as the module's own doc says (`modules/temuagn-focus/index.ts:39`). A member who never opens Focus again relies on the backstop alarm.
- **The backstop alarm is inexact.** `manager.set(ELAPSED_REALTIME_WAKEUP…)` at `FocusService.kt:136` can be deferred for a long time in Doze. The app already holds `SCHEDULE_EXACT_ALARM` (merged from `temuagn-device`), so `setExactAndAllowWhileIdle` is available when granted. Otherwise use `setAndAllowWhileIdle`.
- **The session notification is English-only.** It says "Praying", and also "Notifications are silenced · 15 min" with a static minute count (`FocusService.kt:179–182`). The chronometer counting toward a future `setWhen` without `setChronometerCountDown(true)` may display negative time. **(needs manual check)**
- **↺ (labelled "Try again") and ■ both end a running session with no confirmation** (`focus.tsx:339–355`). Nothing says what ending does.
- **On iOS it's a plain timer with no explanation.** The UI makes no false promise today, but it offers no alternative either. See the iOS plan below.

**Fix (all small):**

1. **Bring the permission card back on Android**, with this copy:
   > **Silence notifications while you pray**
   > Android asks for this once, on its own settings screen. Without it the timer still works, but your phone may ring.
   > [Open settings]
2. **Say what will happen, under the play button, before the session starts:**
   - Android, granted: "Notifications will be silenced until 6:45."
   - Not granted, or iOS: "Notifications will stay on."
3. **When the session ends, post a quiet notification** in both languages, on both platforms (iOS schedules it as a local notification at start):
   > **Your 15 minutes are complete**
   > Notifications are back on.
   >
   > *am (draft):* **15 ደቂቃዎችህ ተጠናቀዋል** — ማሳወቂያዎች ተመልሰዋል።
4. **Call `repair()` from the root layout on every foreground**, guarded by a native "is the service alive" flag (a companion-object boolean in `FocusService`). The guard is safe because the flag is false whenever the process has died.
5. **Make the backstop alarm exact when allowed, and while-idle otherwise.**
6. **Ending early asks once**, with one sentence:
   > **End now?**
   > You prayed 8 minutes. That's saved either way.
   > [Keep praying] [End]

   Relabel ↺ as "Start over" (it isn't "Try again").
7. **Localise the session notification.** Pass the strings in from JS, the same way `configureAlarm` already does.

**iOS plan (DND can't be set by apps).** iOS gives apps no API to turn on Do Not Disturb or a Focus, and the Screen Time API shields apps but doesn't silence notifications. Recommended, in order of effort:

1. **Small:** an honest one-time hint when a session starts on iOS:
   > **Want quiet?** iPhone doesn't let apps turn on Do Not Disturb. Swipe down for Control Center and tap Focus before you begin.
   > [Got it] [Don't show again]

   Plus the end-of-session notification (#3 above), so the member isn't watching the clock.
2. **Medium:** expose an App Intent, "Start a prayer session (minutes)". A member can then build a one-tap Shortcut: "Turn on Do Not Disturb for 15 min, then start Elfegn's prayer timer". Ship a pre-built Shortcut link from the hint.
3. **Optional:** read whether a Focus is on (`INFocusStatusCenter`, iOS 15+) and show "Do Not Disturb is on ✓" before starting. I haven't verified the entitlement/capability requirements. **(needs manual check against Apple docs)**
4. **Optional:** a Live Activity with the countdown on the lock screen.

---

### #5 Reminders fail silently: denied permission is invisible, and catching up on a missed day silences today's alarm

**Where:**
- `src/lib/local-notifications.ts:101` quietly clears the plan when permission isn't granted.
- Settings shows the reminders switch from stored preferences only (`settings.tsx:222`).
- Today's lantern assumes reminders work (`index.tsx:164`).
- No screen offers `Linking.openSettings()` for notifications.
- `completeDay` → `noteDevotionFinished()` stamps *today's phone date* as done for **any** completed day (`repository.ts:302`, `device-sync.ts:101`). `AlarmReceiver.kt:27` then skips today's alarm.

**What happens now:**

- A member who tapped "Don't allow" during onboarding, or later turned notifications off in system settings, sees "Reminders: On" in Settings and never gets a reminder. Nothing explains why.
- A member with the alarm on catches up on Tuesday's devotion on Wednesday morning. Wednesday's alarm never rings, even though Wednesday isn't read yet.
- Battery optimisation and OEM task killers are never mentioned, though the code's own comments say members carry those phones. The alarm uses `setAlarmClock`, which survives Doze. The ladder uses expo-notifications DATE triggers. **(needs manual check on Tecno/Infinix/Xiaomi)**

**Fix (small):**

1. **Check `getPermissionsAsync()` in Settings and on Today's foreground.** When reminders are on but the OS blocks them, show the shared permission-recovery card (see Patterns):
   > **Reminders can't reach you**
   > Notifications are turned off for Elfegn on this phone, so your daily reminder won't arrive.
   > [Turn on in settings]
   >
   > *am (draft):* **ማስታወሻዎች ሊደርሱህ አይችሉም** — በዚህ ስልክ ላይ ለእልፍኝ ማሳወቂያዎች ጠፍተዋል፣ ስለዚህ የዕለት ማስታወሻህ አይደርስም። [በቅንብሮች ውስጥ አብራ]
2. **Only call `noteDevotionFinished()` when the completed day's `scheduled_date` equals today** (EAT, after fix #1).
3. **On Android, when the alarm or reminders are on, offer battery guidance once.** Open the app's battery settings screen (`ACTION_APPLICATION_DETAILS_SETTINGS`, or the ignore-optimisations list), with this explanation. Don't use the direct-request intent, which Play restricts.
   > **Make sure your reminder rings**
   > Some phones stop apps in the background to save battery. Setting Elfegn to "Unrestricted" keeps your reminder on time.

---

## 2. Findings by layer

### Layer 1: the states that usually get skipped

| # | Where | Now | Cost to the member | Fix and copy |
|---|---|---|---|---|
| 1.1 | `finish/[id].tsx:214`, `i18n.ts:50` | Finishing a **past** day shows Elfie's "Well done! That's today's devotion finished. Elfie will be here tomorrow." The day was read late, so it doesn't count toward the streak, and nothing says so. | A silent non-increment. They think they've kept something they haven't, and find out later. | Use a separate card when `method` would be `backfill`: **"Day 12 is marked as read"** / "Days read after their date don't add to your streak — today's devotion will." [Go to today] |
| 1.2 | `finish/[id].tsx:125` | A failed finish shows the raw exception text (`e.message`, e.g. a SQLite error). | Frightening and clinical, and they don't know if the day counted. | "Couldn't save just now. Nothing you wrote is lost — try Finish again." Keep the field's text. |
| 1.3 | `ReflectionField.tsx:56` | Leaving the screen clears the 900 ms save timer **without saving**. Typing a last sentence and tapping Back (or backgrounding, then the process dies) loses it. The note screen does this correctly: it settles on unmount (`note/[id].tsx:165`). | Lost words in a reflection is a reason to stop writing reflections. | Flush on unmount and on `AppState` → `background`, as `note/[id].tsx` does. |
| 1.4 | `note/[id].tsx:130` | A note save failure sets `saved=false` and nothing else. | A member may close a note that never saved. | Show "Not saved yet — we'll keep trying" in the spot where "Saved" appears. Retry on the next change or on leaving. |
| 1.5 | `focus.tsx:403` | After a session: "Prayed · 15:00 / Undisturbed." That's a good mirror. But there's no next step. | A small dead end after a meaningful moment. | Add one quiet link: "Read today's devotion →" if not yet done, otherwise "Write a note". |
| 1.6 | `prayer.ts:33` / `focus.tsx:183` | If the process is killed mid-session, the `prayer_sessions` row stays `duration 0, completed 0` and is never ended. | A 25-minute prayer disappears from history. **(needs manual check: what `focus-history` shows)** | On launch, close any open session using the native deadline, as "interrupted". |
| 1.7 | Streak "held" copy, `i18n.ts:872` | "Use your shields before it slips away." There's no timer. The hold ends only when misses outrun the shields or the round ends, and the member is never told which. | Invented urgency, plus no idea how long they have. | "Your streak waits on hold while your shields can cover every missed day. Miss {n} more and it can't be saved." |
| 1.8 | Today, `index.tsx:487` | The only sync status anywhere is "{n} saved on this phone, waiting for a connection", and only on Today. The `offline` string (`i18n.ts:271`) is never used. | Elsewhere (Finish, Notes, Streak) the member never knows whether something has reached the server. | The unified sync line (Patterns). |
| 1.9 | `RestoreFlow.tsx` | Restoring needs a connection, and the copy explains it well (`restoreNeedsConnection`). | Good. | Keep. Reuse its wording style across the app. |
| 1.10 | Notes delete (`NotesList.tsx:207`, `UndoToast.tsx:17`) | Single and bulk delete both have an 8-second Undo, and removals sync as rows. | Good. | Keep. This is the model for reversibility elsewhere. |

### Layer 2: cross-screen consistency

| # | Inconsistency | Places | One unified pattern |
|---|---|---|---|
| 2.1 | **"Today" has three different clocks.** Streak and content use the server's EAT date (stale offline). The hero sky (`v3-logic.ts:30`) and the devotion window (`v3-logic.ts:61`) use the device clock. The widget date, alarm and alarm "done" marker use the phone's date (`device-sync.ts:19`, `DeviceStore.kt:28`). The ladder uses EAT (`local-ladder.ts:135`). | Today, Streak, widget, alarm, ladder | One `ministryNow()` helper: EAT date and EAT minute, based on fix #1. Everything that means "today" uses it. The sky alone may stay on the device clock (it's about light, not the day). |
| 2.2 | **The streak number differs by surface.** Today and Streak show progress ("4 of 7") or the held number greyed. The widget shows `streak.current` (`index.tsx:147`), which is **0** while building or held. The ladder uses `current \|\| run`. | Widget, Today, Streak, notifications | One `streakFace()` output (it already exists in `streak-view.ts`), passed to the widget as number plus label: "4 of 7", "12 · on hold", "12 day streak". |
| 2.3 | **The widget can show yesterday's devotion as today's.** `date: localDate()` is stamped fresh while `day` is the stale ministry day. | Widget | Stamp the widget with the date the devotion belongs to. Then the existing `staleLabel` works as designed. |
| 2.4 | **One mechanic, four names.** Docs say "restore"; the notification kind and server column say "repair"; the UI says "shields" and "Save it". "Held" also appears in `comingSoonBody` ("your streak is held, not broken") with a *different* meaning: paused between rounds. | `i18n.ts:16, 306, 872`, `notification-copy.ts` | User-facing copy says **shield** only. "On hold" is reserved for a missed streak shields can save. Between rounds: "Your streak is paused until the next round starts — nothing is lost." |
| 2.5 | **The at-risk notification contradicts the rules.** "Your streak ends at midnight" (`notification-copy.ts:37`) fires when `run >= 3` (`local-ladder.ts:216`). At that point there is no streak yet, or the streak would go *on hold* rather than end if shields remain. | Ladder, Streak screen | Pick the copy by stage: building gets "Day 4 of 7 is still open today — a few minutes keeps your run going"; streak with shields left gets "Today is still open. Read before midnight to keep your 12-day streak burning"; streak with no shields gets the current wording. |
| 2.6 | **Two save behaviours.** Notes settle on leave; reflections drop the pending save (1.3). The Finish page saves again on Finish; the reader's field doesn't. | `ReflectionField`, `note/[id]` | "Every text field flushes on leave and on background." One hook, `useAutosave`, used by both. |
| 2.7 | **The brand name drifts.** App name Elfegn / እልፍኝ (`app.json:3`, widget). The notification variant says "Time to abide" (`notification-copy.ts:24`), and the streak copy says "days of abiding". The Focus tab is "Focus" in English but "ጸሎት" (Prayer) in Amharic, with the kicker "ትኩረት" (Focus). The service notification says "Praying". | Notifications, Focus, Streak | Pick one name per concept. Suggested: the tab is **Prayer / ጸሎት** in both languages, and drop "abide" from user copy, since it's the codebase's name. |
| 2.8 | **The Amharic register drifts.** Most strings use the informal, masculine singular (ጸለይህ, አንብብ). Some use the formal/plural form: `finishLede` (ያሳየዎትን…ይጻፉ), `stillNotActivated`, `STREAK_COPY.am.streak.msg` (ያድርጉ). `comingSoonBody` switches between the two mid-sentence. Every masculine form also addresses young women as male. | `i18n.ts:16, 263, 596, 890` | **(needs native-speaker decision)** Choose one register for the whole app. If the audience is mixed, consider gender-neutral constructions where Amharic allows them. |
| 2.9 | **English plural bugs.** The "out" copy says "{missed} days without a devotion", which reads "1 days". `missedRun` (`streak-stage.ts:44`) walks *calendar* days and stops at an unscheduled date, so a gap day yesterday gives **"0 days without a devotion"**. **(needs a check with a real schedule that has gaps)** | `i18n.ts:876`, `streak-stage.ts` | Count scheduled days, use `missedText` (it already pluralises), and see Layer 3 for kinder copy. |
| 2.10 | **Rive is defended unevenly.** The Mascot wraps every `setEnum` in try/catch; the Flame and DayScene don't (`Flame.tsx:48`, `DayScene.tsx:47`). An older `.riv` missing a property may throw there. **(needs manual check)** | Flame, DayScene | Use the same `setEnum` helper in all three. |

### Layer 3: failure and worst-case moments

**Streak**

| Moment | What the member sees now | What they're worried about | "They caught me" |
|---|---|---|---|
| Missed a day, with shields left | Hold banner on Today: "Your 12-day streak is on hold / Save it" (`index.tsx:375`). The mascot is "waiting". Good. | "Did I lose it?" | Add one line under the banner: "Missed Tuesday · 1 shield saves it." Name the day. |
| Missed, no shields (out) | Sad mascot (`index.tsx:360`), a smoking flame, and "The flame has gone out. N days without a devotion." It shows every morning until they read. | Shame | Elfie goes to "waiting", not "sad". New copy: **"Start again today"** / "Your best is still 12 days. Day 1 of a new run is one devotion away." The sad mascot at most once, on the first morning. |
| New member who missed their first day | Stage `out`: the sad mascot and "flame gone out" for someone who never had a flame. | "I've failed already" | If `best == 0`, treat it as `none`: "Read today to begin." |
| Offline near midnight, syncs late | Correct on the server: it judges by `client_completed_at` in EAT. **But** see #1: after midnight the app shows the wrong day. | "Will this count?" | Fix #1, plus the sync line on Finish: "Saved on this phone · counts for today once it syncs." |
| Travelling (timezone change) | The streak day is EAT (correct by your rule). The at-risk copy says "midnight" (EAT). Reminder times are EAT, so a member in another zone gets reminders at odd local hours. The alarm is device-local, so alarm and notification disagree. | "Why is it reminding me at 11pm?" | Choose one: EAT everywhere, including the alarm. When the device zone isn't EAT, add once in Settings: "Days follow Addis Ababa time. Today closes at 1:00 am your time." |
| Clock changed | The server can't be fooled (`plausible_live_claim`). The device-clock surfaces (sky, window, widget, alarm) follow the wrong clock. | — | Fix 2.1 covers it. |
| Two devices | One completion per user per day (`on conflict (user_id, devotion_day_id)`). No double count. Good. | — | — |
| Restore offline | Clear message (`restoreNeedsConnection`). Good. | — | — |

**Focus / DND.** See #4. Also:

- **Permission revoked mid-session.** `restore()` clears `held` but can't set the filter (`FocusState.kt:88`). Android may or may not restore DND itself when access is revoked. **(needs manual check)** If not, the member is stuck silent with no in-app path. Fix: on foreground, if `isHeld` was true and access is now gone, show: "Elfegn can no longer turn Do Not Disturb off for you. Swipe down and turn it off from your quick settings."
- **Incoming call during a session.** `INTERRUPTION_FILTER_NONE` blocks calls, including the starred contacts and repeat callers that priority mode lets through. For a youth app, a parent's call not ringing is a real concern. Consider `INTERRUPTION_FILTER_PRIORITY`, which respects the member's own exceptions, and say so in the permission card.
- **Activity recreated while the service runs.** JS state resets, the tab shows no session, and `repair()` un-silences the phone under a live service. **(needs manual check, e.g. with "Don't keep activities")** Fix: expose `deadline()` to JS and rehydrate the running session from it.
- **Reboot mid-session.** Handled (`RestoreReceiver` on `BOOT_COMPLETED`). Good.
- **Swiped from recents.** Handled (`onTaskRemoved`). Good.

**Reminders.** See #5. Also:

- **Reboot or app update.** The alarm is handled (`BootReceiver`: `BOOT_COMPLETED`, `MY_PACKAGE_REPLACED`, `TIME_SET`, `TIMEZONE_CHANGED`). The ladder relies on expo-notifications rescheduling after reboot. **(needs manual check)**
- **Away for 14+ days.** The ladder plans 14 days (`HORIZON_DAYS`), so reminders end two weeks after the app was last opened. That's acceptable and probably kind, but deliberate? (comeback_d14 is off by default.)
- **Tapping a reminder lands on Today, not the devotion** (`_layout.tsx:158`). Fine. A tap that cold-starts the app may not reach the listener. **(needs manual check: consider `getLastNotificationResponseAsync`)**
- **The permission prompt fires on every launch while not granted** (`profile.tsx:325`), outside any explanation. iOS only ever shows it once, so later launches do nothing there. Prefer asking only from onboarding and from the recovery card.

**Offline / sync / storage**

| Moment | Now | Fix |
|---|---|---|
| First launch, no network | Sign-in and onboarding are online by nature. Today then says "Not synced yet". Copy is clear. | Keep. Add [Try again] when the connection returns, automatically (the NetInfo listener already exists in `profile.tsx`). |
| Long offline, then sync | Works, except the attempt counting in #2. | #2 |
| Storage full / corrupt DB | No root `ErrorBoundary` anywhere in `app/`. If `getDatabase()` throws, Today's `load()` rejects and `loading` stays true: an endless pull-to-refresh spinner. **(needs manual check)** | Add expo-router's `ErrorBoundary` export in `app/_layout.tsx`: "Something went wrong on this screen. Your reading and notes are safe on this phone." [Try again]. Catch in `load()`. |
| Reinstall / new phone | Everything synced comes back. Unsynced work is lost, which ties to #2 and #3. | #2, #3 |

**Notes.** Save failure: 1.4. Conflicts: last-write-wins per note, and notes still in the outbox are never overwritten. Silent, but low risk for a single-device audience. Accidental delete: undo works. Long text: the rich editor is a WebView. **(needs manual check: a 5,000-word note on a low-end phone)**

**Empty states**

- **Brand-new member.** Streak: "Read today to begin." Good. Notes: `noNotesYet`. Good. Focus history: `focusHistoryEmpty`. Good.
- **All notes deleted.** Same empty copy, with undo available. Good.
- **No content offline.** "Nothing downloaded yet". Good. "Coming soon" between rounds: fix the "held" wording (2.4).

**Rive and performance**

- Fallbacks are well handled: every component falls back to its vector build on `onError`.
- Reduced motion is respected: the Mascot switches to the still vector build; the Flame and DayScene freeze their loops; the streak moment skips confetti.
- **Battery saver isn't reduced motion.** Today runs three Rive canvases at once (full-screen DayScene, mascot, flame) even in power-save mode. Suggest freezing `animate` and flicker when the phone is in power-save mode. `expo-battery` isn't installed; a tiny native call in `temuagn-device` would do it. **(needs manual check: frame time on a low-end Android)**
- **The mascot never reflects "offline".** That's correct: offline shouldn't feel alarming.

---

## 3. Patterns to adopt app-wide

1. **One streak status sentence.** Build it from `streakFace()`, and use the same words on Today (under the card), the Streak screen, the widget and the at-risk notification. It always answers three questions: *where am I*, *what does today need*, and *when does today close*.
   - Building: "Day 4 of 7 · read today to keep going"
   - Streak: "12-day streak · today's still open"
   - Done: "12-day streak · today is done ✓"
   - Held: "12-day streak on hold · 1 shield saves Tuesday"
   - Out: "Start again today · your best is 12"

2. **One quiet sync line.** A component shown on Today, Finish, Notes and Settings:
   - "Saved on this phone · will sync when you're online" (grey)
   - "Up to date" (shown briefly after a sync, then hidden)
   - "2 things couldn't reach the server · Try again" (amber, never red)

   Never a banner, never "Error".

3. **One permission-recovery card.** `AlarmSettings.tsx` already shows the shape: what it's for, what still works without it, one button to the system screen, and a recheck on return. Use it for notifications, exact alarms, full-screen alarms, DND access and battery optimisation, with the same layout and voice.

4. **Elfie's two registers.**
   - **Celebrate** (pleased or celebrating, with confetti, haptic and the flame flare): only for a day that just counted, a milestone, or a restore.
   - **Gentle** ("waiting", calm, no smoke): for a missed day, an out streak, offline and errors.
   - **Never "sad" on Today.** If sad is kept at all, it's for one morning after a loss.
   - A day read late gets "pleased" with the late-day copy (1.1), never the streak moment.

5. **Every text field flushes on leave and on background**, through one `useAutosave` hook.

6. **One name per concept, in both languages:** shield (not restore/repair), on hold (missed and saveable only), paused (between rounds), and Prayer/ጸሎት for the Focus tab.

7. **One clock:** `ministryNow()`, which is EAT and never stale, for every "today", "tonight" and "tomorrow".

---

## 4. Break-it-on-purpose test checklist

Run on one mid-range Android (ideally Tecno, Infinix or Xiaomi) and one iPhone. Record what the member *sees*, not just what the logs say.

**Airplane mode mid-flow**
- [ ] Open a devotion online, turn on airplane mode, finish it, write a reflection. Expect the celebration, the reflection kept, and an honest sync line. Turn the network back on: the line clears and the streak is unchanged.
- [ ] Offline, write a note, then kill the app within 1 second of the last keystroke. Reopen: the note is intact.
- [ ] Offline, type in the reader's reflection field and tap Back within 1 second. Expect the text kept (fails today: 1.3).

**Clock and timezone around midnight**
- [ ] Last sync at 23:00 EAT. Airplane mode. Set the clock to 00:05 EAT. Open the app. Expect today's date and the "hasn't reached this phone yet" card (fails today: #1).
- [ ] Read a devotion at 23:58 EAT offline. Sync at 00:10. Expect it to count.
- [ ] Change the timezone to UTC−5 and check Today's date, the at-risk time, alarm time vs notification time, and the widget date.
- [ ] Wind the clock forward a day, then back. Expect no streak change after sync.

**Permissions: deny, then revoke each one**
- [ ] Notifications: deny in onboarding. Settings should say reminders can't arrive (fails today: #5). Grant from the card and come back: it clears.
- [ ] Notifications: revoke in system settings after granting. Same check.
- [ ] Exact alarms (Android 12+): revoke. The alarm card asks again, and the alarm still rings near the time.
- [ ] Full-screen alarm (Android 14): revoke. Expect a heads-up notification instead of the lock-screen page.
- [ ] DND access: never granted. Focus says "Notifications will stay on" (fails today: #4).
- [ ] DND access: revoke **during** a session. Check whether the phone is stuck silent.

**Force-kill during a focus session**
- [ ] Start 5 minutes, then swipe from recents. DND should be off within seconds.
- [ ] Start 5 minutes, then Settings → Apps → Force stop. Check DND after 5 minutes (backstop alarm) and on next launch, *without opening the Focus tab* (fails today: #4.4).
- [ ] Start 5 minutes, then reboot. DND should be off after boot.
- [ ] Start 5 minutes, put the phone face-down, and wait. A "complete" notification should arrive (fails today: #4).
- [ ] During a session, receive a call from a starred contact. Note whether it rings.
- [ ] Check Focus history afterwards for each killed session (1.6).

**Reboot with reminders set**
- [ ] Alarm on for in 10 minutes. Reboot. It rings.
- [ ] Alarm off, ladder on. Reboot. The daily reminder still arrives at the set time.
- [ ] Update the app (install a newer build over it). Both still fire.

**Battery saver and OEM killers**
- [ ] Battery saver on, Today open for 2 minutes. Note jank, heat and battery. Rive should freeze if the battery-saver fix lands.
- [ ] Battery saver plus app "Restricted", phone idle 8 hours. Does the morning reminder or alarm arrive on time?
- [ ] Do the same with the OEM's own "auto-launch" or "background" toggles off.

**Fresh install with no network**
- [ ] Install, airplane mode, open. Clear copy, nothing spins forever.
- [ ] Sign in, then lose the network during onboarding. Clear copy and a retry.
- [ ] After setup, go offline for 2 days. Each morning, check what Today shows.

**Fill notes, then delete everything**
- [ ] Create 30 notes in 3 folders. Select all, delete, then Undo. All are back.
- [ ] Delete all, wait past the toast, and reopen. The empty state is warm.
- [ ] Delete a folder that has notes in it. Confirm what happens to the notes and whether the copy says so.
- [ ] Paste a 5,000-word note. Check typing lag and save.

**Sync failure and sign-out**
- [ ] Throttle to "very slow" or flaky for 10 minutes while finishing two devotions. Afterwards, on good Wi-Fi, they sync (fails today if 8 timeouts are counted: #2).
- [ ] Offline, write a reflection, then sign out. Expect a warning (fails today: #3).
- [ ] Offline, tap "Delete my data". Expect a message (fails today: #3).

**Streak edge cases (use the Streak lab plus real devices)**
- [ ] Miss 1 day with shields. The banner names the day; restore offline shows the connection message; restore online shows the moment.
- [ ] Miss more days than you have shields left. "Start again" copy, gentle Elfie.
- [ ] Brand-new account that misses day 1. It shouldn't read as "flame gone out".
- [ ] Read yesterday's day today. The copy says it won't count, and today's alarm still rings (fails today: 1.1, #5).


---

## 5. Status after the fixes (2026-10-19)

Done, in four commits: the top five, Layer 1, Layer 2, Layer 3, plus the decisions below.
Not device-tested: every Kotlin change, the animation changes, the notification flows.
Run `pnpm db:reset && pnpm db:test` for migration `20261017000100_streak_copy_consistency.sql`
(the owner reports it has been applied).

Decisions taken with the owner:

- **Audience.** Mostly Ethiopian members in Ethiopia, so the alarm stays on the phone's clock, which is
  Addis Ababa time for them. Travelling members are a rare case and are not specially handled.
- **Do Not Disturb.** Focus now uses priority-only, so starred contacts and repeat callers ring through.
  A phone already set stricter (nothing at all, or alarms only) keeps its own setting.
- **Delete my data.** Asks the member to turn on mobile data or Wi-Fi first, since deletion has to
  reach the server.
- **Unsent changes.** After four days of unsent changes the Settings icon shows a dot, and Settings
  shows a banner with a "Sync now" button that says what to do when there is no connection.
- **Reminder horizon.** The reminder plan now reaches fifteen days, so the fourteen-day "still here
  whenever you want" rung can actually fire from the day of the last visit (it is off by default).
  After the last planned reminder the app stays quiet until it is opened again; that is deliberate.

Still open:

- Localisation of every new Amharic string, and the naming and register questions (2.7, 2.8), with a
  native speaker.
- 1.6 (a prayer session killed mid-way never reaches the history) is closed by the owner as not worth fixing: Focus history is not a major feature.
- Testing on an emulator and a local database (2026-10-19) found and fixed: Today staying on "Nothing downloaded yet" after a first sync, two stale tests, the streak engine package never committed, and an SDK 57 plugin in an SDK 54 app. All suites pass (domain 175, content 25, mobile 256, database 199). Not yet exercised on a device: the "Notifications are back" alert, the end-of-prayer notification, battery saver, the late-read card, the widget.
- Nothing else from the report. The next three days now arrive early (migrations `20261019000100_tomorrow_arrives_early.sql`, widened from one day to three by `20261020000100_days_arrive_three_early.sql`), locked on the phone until their own dates, so up to three nights offline no longer leave the morning without a devotion. It also re-sends a day that became visible by the calendar alone, which a delta pull used to miss. Members need the updated app to benefit; older builds keep showing the day locked until their next online sync.
