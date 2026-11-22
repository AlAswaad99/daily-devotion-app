# Admin simplification plan

Agreed 2026-11-22 after a review of the admin dashboard and three rounds of questions.
Goal: church helpers who are not technical can run the admin without help, and the
owner never needs a repair button.

## Why

The current admin exposes how the database is built rather than the jobs people do:

- **Scheduling lives in four places that don't talk to each other.** The round's
  "First day" in Library is stored but dates nothing. Real dates come from each book's
  "Schedule days" (which defaults to *today* and can stop halfway on a clash), or
  from Import. The Schedule page is look-only.
- **Statuses on three levels** (round, book, day) × four values (draft, in review,
  published, archived) that can disagree — hence "Sync days".
- **Repeating a round is impossible safely.** A day has one date; re-dating an old
  round erases its history and shows everyone as already done.
- **Join codes are vestigial.** The app already mails a fresh code to anyone signing
  up, so "Generate codes" / "Send code" / "Reset Telegram" are manual backups of an
  automatic step.
- **Leaders need an email account** to sign in to the admin, while everyone joined
  the app by phone.
- 8 pages in 3 abstract groups; Overview and Analytics duplicate each other; jargon
  everywhere (rungs, caps, revive in place, `{tokens}`, ASCII separators).

## Decisions

### Who sees what
| | Leader | Owner |
|---|---|---|
| Home, Schedule, Studies, People, Announcements | ✓ | ✓ |
| Insights (today's Analytics) | | ✓ |
| Settings (automatic messages, greetings, roles, reading-time overrides) | | ✓ |

- Danny is **Owner**; today's admins become **Leaders**. Several Owners are allowed
  (pick a second as backup). Only an Owner changes roles, from a person's page, with
  a confirmation. No role dropdown in lists.
- **Leaders sign in with phone + Telegram code**, like the app. Email login stays
  as an Owner fallback.
- Admin text stays English; Amharic UI later. Dates read `Hidar 13, 2019 · Nov 22`.
- Everyday tasks (invite check, schedule check, announcement) work on a phone.

### Rounds and schedule
- People think in **rounds**. Phase is a label; codes, book order numbers and day
  numbers are filled in automatically and never typed.
- A round is named from its books: **"Round 4 — Ruth, Psalms"**. Colour picker kept.
- A round has three states members never have to understand:
  **Being prepared** → **Scheduled** (in the queue) → **Finished** (automatic after
  its last day). No "in review", no "Sync days", no manual archive.
- **One queue.** Schedule lists rounds in running order; each round's books and days
  get consecutive dates automatically, starting the day after the previous round.
  Optional "leave N days gap" per round (default 0).
- **Add to schedule = go live.** One action, after a check ("3 days missing Amharic").
  Content stays editable until each day's date arrives.
- **Past days never move.** Pausing, inserting a break, reordering or deleting an
  unstarted round shifts only today-onward days; later rounds close up the gap.
- **Run again** on any finished round makes a fresh copy ("2nd run") at the end of
  the queue. History of the first run is untouched; everyone can read it again.
- Rounds still being prepared can be **deleted**.
- Leaders get a **Telegram message when 7 and 3 days of schedule remain**.

### Studies (content)
- Studies: rounds → books → days, for editing text only.
- Creating content: **Import wizard** (upload → "12 days fine, 2 references need
  fixing" → Add to schedule) or a small **New round** form (name → books → number of
  days each, creates blank days). "Revive in place" disappears.
- Day editor: Topic / Purpose / Prayer side by side in English and Amharic; scripture
  fields show "✓ Romans 8:1–4" or "⚠ Couldn't read 'Rom 8;1'"; Previous / Next day.
  Reading-time override is Owner-only.

### People
- **Joining is automatic.** Every leader gets a Telegram message when someone joins;
  People shows "New this week" with **Remove**. Leaders can remove members.
- Join codes disappear from every screen (the mechanism keeps working underneath).
- Member list: name, **Reading regularly / Slipping / Stopped**, last read
  ("2 days ago"), language. Tap → their page: joined, usual time, recent days, and
  (Owner) role.

### Home, announcements, settings
- **Home:** Today ("Day 3 of Ruth — 18 of 43 have read it"), Needs attention
  ("Schedule runs out in 5 days", "4 days missing Amharic", "3 new people this
  week"), three numbers, the next 7 days. Charts and recent changes go to Insights.
- **Announcements (Leader):** message in both languages → who (everyone / stopped
  reading / one person) → now or later → Send. Sent list shows "Delivered to 41 of 43".
- **Settings → Automatic messages (Owner):** one page for the notification ladder and
  greetings; each message says when it's sent in plain words, with on/off and editable
  wording. Caps, delivery log, tokens go under a collapsed "Details".

## Stages

Each stage is usable on its own and tested against the local database before helpers
see it.

1. **Rounds & schedule** — queue, round states, Add to schedule, Run again, import
   wizard, New round form, day editor, schedule-running-out messages. Removes Sync
   days, book-level scheduling, archive/restore.
2. **People** — automatic joining + leader Telegram messages, Leader/Owner roles,
   phone sign-in to the admin, member list and pages, Remove.
3. **Home, menu, messages** — new Home, new menu, Announcements, Settings, Insights.

## Moving existing data (before stage 1 ships)

Shown to Danny as a list and approved before it runs:

- Draft and in-review rounds → Being prepared.
- Published rounds with dates → the queue, or Finished if their dates are past.
- Archived rounds → Finished.
- Draft days inside published books are fixed once (the real cause of "Sync days").

## Engineering notes

- **Dates become derived.** A database function recomputes `scheduled_date` for every
  not-yet-frozen day of queued rounds (queue order → book sequence → day number, plus
  gap days). A day is frozen once its date is within the early-arrival window
  (`ministry_today() + 3`) or anyone has completed it. Every queue change calls it in
  one transaction, so there is no half-scheduled state.
- **Going live is one transaction** that sets round, books and days live together;
  imports into a live round go through the same function. Per-day status stops being
  something an admin sees.
- **Run again** is a deep-copy function (round, books, days, summary questions) with
  generated codes.
- **Roles:** extend `user_role` with `leader` and `owner`; `auth_is_admin()` (used by
  61 policies) returns true for both; Owner-only actions check `owner` explicitly.
- **Leader messages** (new member, schedule running out) reuse the Telegram bot and
  the existing five-minute `send-notifications` cron.
- **Admin sign-in** moves to phone OTP through the existing Telegram Send-SMS hook;
  only `leader`/`owner` profiles get past `RequireAdmin`.

## Status

**Stage 1 — written, not yet applied or released.** Typechecks, lints and builds; the new database
code has not been run against any database yet (no Docker, and the CLI login here cannot reach the
hosted project).

- Migration: `supabase/migrations/20261122000100_round_queue.sql` (additive; moves no data).
- Test: `supabase/tests/round_queue.test.sql` (run with `supabase test db` once a database is available).
- Data move, to be previewed and approved first: `supabase/data-moves/20261122_round_queue_backfill.sql`.
  Deviation from the plan: archived rounds are left archived rather than made Finished, because
  finishing them would make their days readable by members again. Needs a decision.
- Admin: Studies (was Library), Schedule queue, import wizard, book page, day editor.
- **Order matters:** the admin code reads the new columns, so apply the migration *before* running or
  deploying this admin build against the hosted database.
- Not done from stage 1: the Telegram message to leaders when 7 and 3 days of schedule remain. It needs
  the same "message every leader" mechanism as stage 2's new-member message, so it is built there.
- Not done: dragging books to reorder them inside a round.

**Stage 1 — applied and tested live (2026-11-22).** Create a round, add to schedule, take out, run again
and delete all work against the hosted project. Found and fixed along the way: long round names, raw
"(Archived)" text, two rounds both called "Round 1", and oversized radio buttons. Not tested live:
reordering two queued rounds, copying a round that has days, the import wizard.

**Stage 2 — people. Written, not yet applied.** Typechecks and builds; the database parts are untested.

- `20261122000150_lock_queue_internals.sql` — **apply first.** Stage 1's internal helpers
  (`reschedule_queue` and friends) were callable by anyone holding the app's public key, because
  `revoke ... from public` is not enough on Supabase. Bounded harm, but it should not be public.
- `20261122000200_owner_role.sql` — adds `owner`; `auth_is_admin()` now includes owners; only an owner
  changes roles once one exists. The stored value for a Leader stays `admin`. Then run
  `supabase/data-moves/20261122_make_owner.sql` by hand to appoint the first Owner.
- `20261122000300_leader_alerts.sql` + `supabase/functions/send-leader-alerts` — Telegram messages to
  leaders when someone joins and when 7 and 3 days of schedule remain. **Needs the new function deployed**
  (`supabase functions deploy send-leader-alerts`) and the `telegram-nudge` function redeployed (it now
  accepts owners). Uses the existing `TELEGRAM_BOT_TOKEN` secret and the existing vault entries.
- Admin: new Members list (reading status, filters), member page (recent days, role control for owners),
  phone + Telegram-code sign-in for leaders (email kept as a fallback). Optional
  `NEXT_PUBLIC_TELEGRAM_BOT_USERNAME` lets the sign-in page link to the bot.
- Tests: `supabase/tests/owner_and_alerts.test.sql`.
- Remove / Restore a member: `20261122000400_remove_member.sql` (see below). The Onboarding page is left in
  the menu for now; it is folded into People in stage 3.

### Remove a member (decided: keep their history)

Danny chose to mark members removed and keep everything they read. Instead of teaching ~30 functions to
skip "removed" people, `20261122000400_remove_member.sql` **moves** a removed member's profile into a
holding church and ministry that nothing else uses. Everything scoped by ministry or church (content
access, broadcasts, counts, the notification planner) stops seeing them with no other change. Their
completions, streak and writing are untouched, so **Restore** puts them back exactly. Their push tokens are
deleted, and the sign-up function refuses them, so an old code cannot walk them back in. Leaders and owners
cannot be removed (make them a member first).

Caveats: a removed member's phone still holds whatever it last synced and will show an empty app until they
are restored; a notification already scheduled on the phone itself is not recalled. Removed members drop out
of the member-based counts. Test: `supabase/tests/remove_member.test.sql`.

**Stage 2 — applied (2026-11-22).** Migrations 0150, 0200, 0300 and 0400 are on the hosted project. Still to
do by hand: run `supabase/data-moves/20261122_make_owner.sql`, deploy `send-leader-alerts` and redeploy
`telegram-nudge`. Not yet tested live: Remove/Restore (it deletes the member's push tokens, so it was not run
against a real tester account), the owner-only role control, phone sign-in, the alert messages.

**Stage 3 — home, menu, messages. Built and checked live (2026-11-22); no database changes.**

- Menu: Home, Schedule, Studies, People, Announcements for every leader; Insights and Settings under an
  "Owner" heading. Until a ministry has an owner, a leader sees the owner pages too (same bootstrap rule as
  the database), so nobody is locked out before the first owner is appointed.
- Home (`/`): today's devotion and how many have read it, a "Needs you" list (schedule running out, days
  missing text, new people, people who stopped reading, verses to fix) each with the button that fixes it,
  three numbers, and the next 7 days.
- Announcements (`/announcements`): message in both languages → who (everyone / not reading regularly / one
  person) → now or later → send. "Waiting to go out" and "Sent" ("Reached 41 of 43", Try again).
- Settings (`/settings`, owners): Automatic messages (plain names and "when", on/off, change wording; caps and
  mute counts under Details) and Greetings. "Who is a leader" points to a person's page.
- Insights (`/insights`, owners): the former Analytics page, unchanged inside.
- People: the old Onboarding page is folded in as a collapsed "Still signing up" list in plain words. Join
  codes, "Send code", "Reset Telegram" and the code generator are gone from every screen.
- Old addresses redirect: /analytics, /notifications, /greetings, /onboarding.

Left for later: Insights still uses the old analytics wording; reordering books by dragging; Amharic version
of the admin.

**Remove / Restore — tested live (2026-11-22)** on the "Test Member" account: removing took the member count
from 12 to 11 and listed them under "Removed members"; restoring put them back with the count at 12. The
account also showed as Owner by then, so the make-owner step had been run. Removing deletes the member's push
tokens by design; they re-register the next time that person opens the app.

## Test report — all three stages (2026-11-22, hosted project)

Run against the live hosted project through an owner's signed-in session, with throwaway rounds and the
"Test Member" account. Before and after, the real days and rounds were compared and are identical.

**Passed:** create / schedule / take out / delete a round; reorder two queued rounds (screen and database);
a hand-edited date inside the queue is refused; adding and deleting a day in a live round re-lays the dates;
a gap and a "not before" date hold; Run again on a real 77-day round (references, closing questions and the
untouched original all correct); import wizard (check, correct, import, add to schedule); 31 permission
checks (internal functions refuse anonymous and signed-in callers); Owner role rules (nobody changes or
removes themselves, leaders cannot be removed); remove and restore a member; phone sign-in page up to the
"Open Telegram first" step; Home, People, Announcements (schedule, cancel, send to one person),
Automatic messages switch, Settings, Greetings, Insights, old-address redirects; the member app's
`pull_content` still returns every field the phone reads; sign-up still works for existing members.

**Found and fixed:** "Run again" copied retired books (migration 0500); schedule buttons re-enabled before the
screen refreshed; Announcements defaulted "One person" to a real member and had a grammar slip.

**Not tested:** a real phone sign-in (needs a real number); the Telegram alerts firing and the cron jobs
existing; a Leader (non-owner) account's view; a removed member's own sign-up refusal; the three database
test files; the mobile app itself; "a started round cannot be pulled back".
