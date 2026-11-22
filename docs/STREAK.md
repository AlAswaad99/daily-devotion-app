# The streak

Every rule, every case, and a worked example for each. Nothing here is a description of what the code
*might* do: the `example` and `moment` blocks below are read and executed by the tests
(`packages/domain/test/streak-doc.test.ts` and `apps/mobile/test/streak-doc.test.ts`), so if the
rules and this page ever disagree, a test goes red.

You can also play any case yourself: the **Streak lab** (see [Trying every case](#13-trying-every-case))
takes the day patterns used here, character for character.

---

## In one minute

1. **A streak starts at seven.** Days one to six are progress ("4 of 7"), not a streak. On the seventh
   straight day the streak is lit; the eighth makes it 8, and so on.
2. **It counts scheduled devotion days**, not calendar days. A date with nothing scheduled is skipped,
   not broken. A book's summary day is a day like any other.
3. **Reading late does not count.** A day read after its own date is marked read everywhere, but the
   streak does not take it. Only a restore can.
4. **A round gives restores.** Once a member has had seven straight days in a round, that round gives
   them a pool: **15% of the round's days, rounded up** (a 53-day round gives 8). What is left when the
   round ends is gone; the next round gives a fresh pool.
5. **A restore forgives one missed day** outright, with no reading needed. The forgiven day counts as a
   day toward the streak.
6. **After a miss the streak is held**, greyed, with a Restore button, for as long as the restores left
   can cover *every* missed day between the streak and now, all inside the current round. There is no
   timer and no "let it go" button.
7. **Restoring is manual, and needs a connection** — the server counts the restores. The server's
   answer is the one that wins.
8. **Finishing a day that adds to the streak is a moment**: the number rolls up, the flame flares, Elfie
   cheers, confetti falls, the phone thuds. Bigger at 14, 30, 50 and 100; the biggest on day 7, when the
   streak is lit. No sound.

---

## How to read the examples

A day is one character, oldest first, **the last character is today**:

| | meaning |
|---|---|
| `R` | read on its own day — counts |
| `x` | restored — counts, and spent one restore |
| `.` | missed |
| `b` | read late (backfilled) — does **not** count, so it is still a missed day for the streak |
| `_` | today, not read yet (only ever the last character) |

`round` is how long the round is, in days (`53`), or a list when the days span rounds (`7+40`: a seven-day
round followed by a forty-day one). Days past the pattern are the rest of the last round, still to
come. `joined 2` means the member could only have counted from the third day on.

In `result`: `current` is the streak number (0 until seven), `run` is the straight days so far, `best`
the longest streak, `total` the round's pool, `used` and `remaining` the restores spent and left, and
`held` is `none` or `number:missed:restoredTo` — the held streak, how many days a restore forgives, and
the number the streak would become.

---

## 1. Building toward a streak

The first six straight days show progress. There is no streak number yet, only "N of 7".

**1.1 — Day four of seven.** Four days read, today among them.

```example
days    RRRR
result  current=0 run=4 best=0
```

**1.2 — Six straight days: one to go.**

```example
days    RRRRRR
result  current=0 run=6 best=0
```

**1.3 — The seventh straight day lights the streak.**

```example
days    RRRRRRR
round   53
result  current=7 run=7 best=7
```

**1.4 — It keeps counting.**

```example
days    RRRRRRRR
round   53
result  current=8 run=8 best=8
```

**1.5 — Today not read yet does not break anything.** The day has not ended.

```example
days    RRRRRRR_
round   53
result  current=7 run=7
```

```example
days    RRRRRR_
round   53
result  current=0 run=6
```

**1.6 — A miss before seven starts again from nothing.** There was no streak to hold and no restores to
spend: the round has not given any yet.

```example
days    RRRRR.RR
round   53
result  current=0 run=2 best=0 held=none unlocked=no remaining=0
```

**1.7 — The day after a miss while building.**

```example
days    RRRRR._
round   53
result  run=0 held=none
```

**1.8 — A day read late does not count.** It is marked read, but the run is only the three before it.

```example
days    RRRbRRR
round   53
result  run=3 current=0
```

---

## 2. The best streak

`best` is the longest streak the member has had. A run that never reached seven was never a streak, so it
is never a best.

**2.1 — A streak, then a collapse.** The ten stays as the best.

```example
days    RRRRRRRRRR....R
round   20
result  best=10 current=0 run=1
```

**2.2 — Six straight days are not a best.**

```example
days    RRRRRR.R
round   53
result  best=0
```

**2.3 — A restored run is one run.** The forgiven day joins the two halves.

```example
days    RRRRRRRxRRR
round   53
result  best=11 current=11
```

---

## 3. The restore pool

**The size.** 15% of *every scheduled day of the round* — summary days included, days still to come
included, days from before the member joined included — rounded up.

| round | 15% | pool |
|---|---|---|
| 1 day | 0.15 | 1 |
| 7 days | 1.05 | 2 |
| 20 days | 3 | 3 |
| 30 days | 4.5 | 5 |
| 53 days | 7.95 | 8 |
| 60 days | 9 | 9 |
| 100 days | 15 | 15 |

**The unlock.** The pool is available once the member has had seven straight days *in that round* (the
seventh falls in the round), or arrives in a new round already on a streak of seven (see
[Rounds](#6-rounds)). Before that the member sees the pool they *will* get, locked.

**3.1 — Six days: locked.** The round will give 8, but not yet.

```example
days    RRRRRR
round   53
result  unlocked=no total=8 remaining=0
```

**3.2 — Seven days: unlocked.**

```example
days    RRRRRRR
round   53
result  unlocked=yes total=8 used=0 remaining=8
```

**3.3 — The whole round counts, not just the days so far.** A member who joined on day four of a
100-day round still gets 15.

```example
days    RRRRRRR
round   100
joined  3
result  total=15
```

**3.4 — Days read late do not unlock it.**

```example
days    RRRRbRRR
round   53
result  unlocked=no
```

**3.5 — Spending shows.**

```example
days    RRRRRRRRRRxR
round   53
result  used=1 remaining=7 total=8
```

---

## 4. After a miss: the streak is held

A miss before seven just resets progress. A miss **after** a streak exists does not take the streak
away — it *holds* it. The Streak screen shows the old number greyed, how many days were missed, and a
Restore button; reading today meanwhile builds a new run.

The hold exists exactly when this is true: walking back from today, over the days read since, then over
the missed days, until reaching a run that was itself a streak (seven or more) — every missed day on the
way is in the current round, and there are at least that many restores left. The cost is the number of
missed days.

**4.1 — One missed day, today read.**

```example
days    RRRRRRRRRR.R
round   53
result  current=0 run=1 held=10:1:12 remaining=8
```

**4.2 — The morning after: yesterday missed, today not read yet.** The hold is already there.

```example
days    RRRRRRRRRR._
round   53
result  current=0 run=0 held=10:1:11 remaining=8
```

**4.3 — Two missed days cost two restores.**

```example
days    RRRRRRRRRR.._
round   53
result  held=10:2:12
```

**4.4 — A day read late is still a missed day.** The hold's day list includes it; restoring turns it
into a restored day.

```example
days    RRRRRRRRRRbR
round   53
result  current=0 held=10:1:12
```

**4.5 — Meanwhile a new run builds, and the old streak is still on offer.** With eight days since, the
new run is itself a streak (8) and the old one can still be restored, to 19.

```example
days    RRRRRRRRRR.RRRRRRRR
round   53
result  current=8 run=8 held=10:1:19
```

**4.6 — The whole gap, or nothing.** A 20-day round gives 3 restores. Three missed days are covered
exactly…

```example
days    RRRRRRR..._
round   20
result  held=7:3:10 remaining=3
```

…and four are one too many: the restores cannot cover the gap, so the streak cannot be saved and is
simply over. (No partial restore, no matter how many are left.)

```example
days    RRRRRRR...._
round   20
result  held=none current=0 remaining=3
```

**4.7 — Running out.** All three restores are spent; the next miss cannot be held.

```example
days    RRRRRRRxRxRx._
round   20
result  used=3 remaining=0 held=none
```

**4.8 — The hold only lasts while it can be paid for.** Each further missed day adds to the cost; the
streak lapses on the first day the cost passes what is left.

```example
days    RRRRRRR..._
round   20
result  held=7:3:10
```

```example
days    RRRRRRR...._
round   20
result  held=none
```

**4.9 — A miss in the very first days has nothing to hold.**

```example
days    .RRR
round   53
result  held=none
```

---

## 5. Restoring

The Restore button forgives **every missed day in the hold at once** and spends one restore for each. It
joins the old run, the forgiven days and everything read since into one run.

**5.1 — Restoring one missed day.** Ten, a forgiven day, and yesterday's read: a streak of twelve.

```example
days    RRRRRRRRRRxR
round   53
result  current=12 run=12 held=none used=1 remaining=7
```

**5.2 — Restoring two.**

```example
days    RRRRRRRRRRxx_
round   53
result  current=12 held=none used=2 remaining=6
```

**5.3 — Several gaps in one chain.** Missed a day, read two, missed another, read one. One button
forgives both missed days — two restores — and the streak is the whole fifteen.

```example
days    RRRRRRRRRR.RR.R
round   53
result  held=10:2:15
```

With only one restore left it cannot be done: the whole chain, or nothing.

```example
days    RRRRRRRxRxRR.RR.R
round   20
result  held=none remaining=1
```

**5.4 — A newer streak takes the offer.** The ten-day streak is no longer the one in reach: a newer
seven-day streak was missed more recently, and that is what a restore saves.

```example
days    RRRRRRRRRR.RRRRRRR.R
round   53
result  held=7:1:9
```

**5.5 — And once that is restored, the older one is offered again.**

```example
days    RRRRRRRRRR.RRRRRRRxR
round   53
result  current=9 held=10:1:20
```

**What happens when the button is pressed.** The server (never the phone) works out what is restorable,
records each forgiven day as a restored completion and an event in the ledger, and returns the new
state. The phone then writes the same days down locally and plays the "Streak restored" moment. If the
phone is offline the button is disabled and says why; if the server finds nothing to restore (another
device did it first, or a day passed and the cost is now too high) it refuses and nothing is spent.
A double tap, or two devices at once, cannot spend twice: the second finds nothing to restore.

---

## 6. Rounds

Restores belong to a round. A **new round gives a new pool**; unspent restores do not carry over, and
spent ones do not count against the new round.

**6.1 — Arriving on a streak: the pool is there on day one.** Seven straight days reach the end of a
seven-day round; the 40-day round that follows gives 6 immediately, whether or not day one is read.

```example
days    RRRRRRR_
round   7+40
result  current=7 unlocked=yes total=6 remaining=6
```

**6.2 — Even if day one is missed.** The streak is held, and restorable.

```example
days    RRRRRRR._
round   7+40
result  held=7:1:8 unlocked=yes remaining=6
```

**6.3 — No streak at the boundary, no pool.** Six days is not seven, and a streak broken the day before
the round began is not "running".

```example
days    RRRRRR_
round   6+40
result  unlocked=no
```

```example
days    RRRRRRR.R_
round   8+40
result  unlocked=no
```

**6.4 — A fresh start.** Round one spent all three of its restores; round two begins with a full pool.

```example
days    RRRRRRRxRxRxRRRRRRRRRRRRRRR_
round   20+40
result  used=0 remaining=6 unlocked=yes
```

**6.5 — A miss in an earlier round cannot be restored.** The member built seven straight days inside the
new round after the miss, so the new round has its restores — but they only reach inside it.

```example
days    RRRRRRRRRR.RRRRRRRR
round   11+40
result  unlocked=yes held=none
```

**6.6 — A gap across the boundary cannot be restored** either: part of it is in the old round.

```example
days    RRRRRRRRR..RRRRRRRRR
round   10+40
result  held=none
```

**6.7 — The first day of a new round can be restored.**

```example
days    RRRRRRRR.RR
round   8+40
result  held=8:1:11
```

---

## 7. Other situations

**Dates with nothing scheduled.** A gap between books, a week with no round published: no scheduled
day, so nothing to read and nothing to miss. The streak counts the next scheduled day as the next day.

**Days before the member joined.** Readable, but outside all streak math — neither read nor missed. A
member who joined mid-round starts from their own first day, but the round's pool is still the whole
round's.

```example
days    RRRRRRR
round   53
joined  2
result  run=5 current=0 missed=0
```

**Summary days.** A book's closing day is a scheduled day. It counts in the streak, it counts in the
round's length, and it can be missed or restored like any other.

**Today.** Until a day ends it can still be read: an unread today never breaks a streak, and never
counts as missed. The "day" is the ministry's (Addis Ababa), not the phone's.

**Prayer, reflections, notes.** None of them count toward the streak. Only finishing the devotion does.

**Existing members.** The new rules apply to everyone at once. The server recomputes each streak from
completions: runs shorter than seven show as "building", streaks of seven or more keep their number,
the old monthly repair credits are gone, and a run that used an old repair keeps those days as restored
(counted against the round's pool if they fall in the current round).

---

## 8. What the member sees

The Streak screen has five **stages**. Each decides the flame, the big number and the two lines of
words under it.

| stage | when | flame | big number | words |
|---|---|---|---|---|
| none | nothing read, and at most a day or two missed | fading | 0 | "Read today to begin." |
| building | 1–6 straight days | fading | the run, with seven pips | "4 of 7 days. Keep going." / "Read 3 more days in a row to light your streak." |
| streak | 7 or more | burning | the streak | "12 days of abiding. Keep the fire burning." |
| held | a streak that can still be restored | fading | the held number, greyed | "Your 10-day streak is on hold." / "You missed 1 day. Restore it before it slips away." |
| out | a streak (or progress) lost, nothing to restore; or three or more scheduled days in a row unread, even if there never was a streak | out, smoking; Elfie is quiet and sad, and does not hop | 0 | "Start again today." (a member with no streak behind them is not quoted a best of 0) |

**In the app, restores are called streak shields** (Amharic: ጋሻዎች). The code and this page keep the
word "restore" for the mechanism; what a member reads is "shields".

A **held** streak shows an on-hold card in the streak screen, and a banner on Today ("Your 10-day streak
is on hold · Save it"). The card has the button ("Use 2 shields to save it"), what is left afterwards
("3 left afterwards · becomes a 12-day streak") and, offline, why it cannot be used. Pressing it **asks
first** — "Save your 10-day streak? This uses 2 of your 5 shields to cover the 2 days you missed" — and
only then spends them.

A **shields card** is shown from the first day of a round: a row of shield icons (gold = left, cracked
outline = spent, dim with a keyhole = not earned yet), "5 of 8 left", and one line ("Each shield covers
one missed day."). The 15%-of-the-round maths is behind an **(i)** button, in a short sheet: the round's
days and shields, how they are earned, what one covers, what a hold is, and that unused shields do not
carry over.

---

## 9. The moment after Finish

Finishing a devotion that adds to the streak (or to the days being built) opens a full-screen moment
instead of the plain "Well done". A day that adds nothing — read late, or already counted — keeps the
plain one.

| kind | when | rolls | scale |
|---|---|---|---|
| `building` | days 1–6 | the seven pips fill; the newest pops | 0 (a light tick) |
| `unlocked` | the streak is lit (day 7), including a streak lit again after a break | 6 → 7 | 3 (the biggest) |
| `streak` | any day on a running streak | 12 → 13 | 1 |
| `milestone` | 14, 30, 50, 100 | 13 → 14 | 2 at 14, 3 from 30 |
| `restored` | after pressing Restore | 10 → 12 | 2 |

**Scale** is how big everything is: confetti pieces (16, 32, 48), the haptic run that follows the
confetti down (3, 6, 9 ticks after a thud and a "success"), and the spark ring's reach. The number rolls
up from the old to the new, the flame swells and settles, Elfie cheers (hops at scale 2 and up), and the
copy changes: "Day 13!", "Streak unlocked!" (which also says how many restores the round gives, the first
time), "14 days!", "Streak restored".

With **reduce motion** on, nothing moves: the final state is simply there, with one light haptic.
**No sound**, ever.

```moment
start   RRR_
round   53
do      read
shows   building 3>4 scale=0
```

```moment
start   RRRRRR_
round   53
do      read
shows   unlocked 6>7 scale=3
```

```moment
start   RRRRRRRRRRRR_
round   53
do      read
shows   streak 12>13 scale=1
```

```moment
start   RRRRRRRRRRRRR_
round   53
do      read
shows   milestone 13>14 scale=2
```

```moment
start   RRRRRRRRRRRRRRRRRRRRRRRRRRRRR_
round   60
do      read
shows   milestone 29>30 scale=3
```

```moment
start   RRRRRRRRRRRRRRRRRRRRRRRRRRRRRRRRRRRRRRRRRRRRRRRRR_
round   60
do      read
shows   milestone 49>50 scale=3
```

A day that adds nothing is no moment: reading again, or a day passing.

```moment
start   RRRRRRRRRRRRR
round   53
do      read
shows   nothing
```

```moment
start   RRRRRRRRRRRR_
round   53
do      next
shows   nothing
```

Restoring is its own moment:

```moment
start   RRRRRRRRRR._
round   53
do      restore
shows   restored 10>11 scale=2
```

---

## 10. Notifications

The phone plans these itself (see `docs/NOTIFICATIONS.md`); the streak rules decide two of them.

- **`streak_at_risk`** — 21:00, today unread, and there is something to lose: a running streak, or three
  or more days toward one.
- **`repair_available`** ("Your streak is on hold") — 19:00 each evening while a streak is held and
  restorable. It stops the day the cost passes what is left.
- **`streak_lost`** — the morning a streak *lapses*: yesterday was missed, as of yesterday morning the
  streak was running or could still be restored, and today it can be neither. Once. A streak merely on
  hold is not "lost".
- **`milestone`** — 20:00 on the day a streak reaches 7, 14, 30, 50 or 100.

---

## 11. Server, offline and sync

- The phone computes the streak itself (`computeStreak`, in `packages/domain`) so the number is right
  offline and the tick is instant. The server computes it again from the same completions
  (`recompute_streak`, in `supabase/migrations/20261016000100_streak_restores.sql`) and its answer wins.
  A parity test runs both over the same scenarios and fails if they ever disagree.
- Finishing a day works offline and is queued. **Restoring needs a connection.**
- The server decides how a completion counts: a day finished on its own date is `live`, any earlier day is
  `backfill`; the phone's guess is overwritten at the next sync. A device with a wrong clock cannot
  manufacture a streak.
- `streak_state` is a cache of the server's answer and can be dropped and rebuilt. `repair_credits` keeps
  its old name but now means "restores left in the current round".

---

## 12. Decisions, and why

| decision | why |
|---|---|
| The streak starts at 7, not 1 | A streak of one is not a streak; seven is a week, a habit's first real edge. |
| Restores unlock after seven straight days in a round | They are a safety net for something worth protecting. |
| 15% of the round, rounded up, summary days included | Scales with how long the round asks of the member; "days of the round" means every scheduled day. |
| A restore forgives the day outright (no reading) | The point is mercy for a missed day, not another chore. |
| The streak is held, not broken, while restores can cover it | Losing a streak to one bad day, with a way back sitting unused, would be the cruelest outcome. |
| The whole gap or nothing | A partial restore would leave a streak with a hole in it. |
| No "let it go" button, no timeout | The hold ends when it can no longer be paid for; nothing else needs deciding. |
| Restores belong to the round and do not carry over | A fresh round is a fresh start; hoarding would make misses free. |
| A streak running into a new round gets the pool on day one | The member did nothing wrong by arriving at a boundary. |
| Restoring is online-only | The restores are the server's to count; a restore only the phone believed in would be taken back. |
| The moment is bigger at 14, 30, 50, 100 and biggest at 7 | The reward grows with the effort, and the day the streak is lit is the one to remember. |
| No sound | The app is used in rooms where a sound would be an intrusion. |

---

## 13. Trying every case

A build made with `pnpm build:apk --dev-tools` carries the developer tools: tap the version number in
Settings seven times, then tap it again to open them. The **Streak lab** runs the real rules and draws the
real Streak screen and the real moment over days that exist only inside it — nothing is read from, or
written to, the account.

- **Start from a case** — a dozen presets, one for each situation above (day 1, building, the day before
  the streak lights, a running streak, a miss while building, held with one or two days missed, a new run
  beside a held one, two gaps, a gap too big for the pool, no restores left, a streak arriving in a new
  round, and the 14, 30 and 100-day milestones).
- **Read today / Next day / Read + next / Restore / Undo** — play it forward. *Next day* lets a day pass
  (unread today becomes a miss).
- **Tap any day** on the strip (3, 7 or 30 days) to change what happened on it (read, missed, read late,
  restored).
- **Round length**, and **New round tomorrow**, to see pools and boundaries.
- **Pretend** you are offline (the Restore button disables), turn the celebration off, or switch to Amharic.
- **Preview a celebration** without playing to it: day 3 of 7, streak unlocked, a plain day, 14, 50, 100,
  restored.
- **What the rules say** shows the stage, the number, the pool and the hold as the rules compute them.

Any pattern from this page can be typed into the lab by choosing the closest case and tapping days into
shape; the patterns on this page are the same ones its presets are made of.

The same tools hold the app's **logs** (everything the app has logged since it opened, including errors
nothing else caught) and a **diagnostics** page to copy into a bug report. A normal build contains none
of it: the code is not in the app, so the hidden tap opens nothing.

---

## 14. Where it lives

| | |
|---|---|
| The rules | `packages/domain/src/streak.ts` — `computeStreak`, `restorePoolSize`, constants |
| The same rules, on the server | `recompute_streak`, `restore_streak` in `supabase/migrations/20261016000100_streak_restores.sql` |
| Tests | `packages/domain/test/streak.test.ts`, `streak-doc.test.ts` (this page), `streak-parity.test.ts` (needs the local database) · `supabase/tests/streak_rpcs.test.sql` · `apps/mobile/test/streak-lab.test.ts`, `streak-doc.test.ts` |
| What the screens say | `apps/mobile/src/lib/streak-view.ts` (`streakFace`, `streakMoment`), `streak-stage.ts` |
| The Streak screen | `apps/mobile/app/streak.tsx`, `src/components/StreakBody.tsx` |
| The moment | `apps/mobile/src/components/StreakMomentView.tsx`, `src/lib/haptics.ts` |
| Notifications | `apps/mobile/src/lib/local-ladder.ts` |
| Developer tools | `apps/mobile/src/dev/` (Streak lab: `StreakLab.tsx`, `streak-lab-model.ts`) |
