# Offline first: what the app does, and the rule for new features

**The rule.** A change the member makes is applied on the phone first — to the screen and to the
local copy — and the server hears about it afterwards. Nothing the member taps waits for the
network, and nothing they did offline is lost. Reads come from the phone; the server is asked in
the background, with a timeout, and a slow or silent server can neither delay a screen nor undo an
edit.

## How each kind of data is handled

| Data | Local | Reaches the server by | Conflicts |
|---|---|---|---|
| Completions, reflections, favourites, prayer sessions | SQLite | the **outbox** → `sync_outbox` | server rules (a completion is counted once; reflections last-write-wins) |
| Highlights, bookmarks | SQLite | the outbox → `sync_reader_data`; pulled with `pull_reader_data` | last write wins; a removal is a row with its own timestamp |
| Notes (devotion, verse, custom) and their folders | SQLite (`notes`, `note_folders`) | the outbox → `sync_notes_data`; pulled with `pull_notes_data` | last write wins per note on the time of the change; a removal is a row (so Undo works across phones); a note still in the outbox is never overwritten by a pull; the web build writes straight through the same functions |
| Profile settings (name, app and scripture language, devotion time) | the cached profile + a **pending patch** (`profile.pending`) | `profiles` update, in the background | last change wins; the pending patch is laid over whatever the server says |
| Notification switches | `notif.prefs` + `notif.prefs.pending` | `notification_prefs` upsert, in the background | last change wins |
| Theme, colour theme, reader text size, custom prayer times | AsyncStorage / meta | not synced (a preference about this phone) | — |

Online by nature, and said so on screen: **restoring a streak** (the round's restores are counted on the server),
sign-in, joining with a code, onboarding's profile creation, and deleting your data.

## The pending patch

For a small record that is edited in place (the profile, the switches) a queue of operations is more
than is needed. Instead the fields that changed here and have not been acknowledged are kept as a
**patch** (`src/lib/offline.ts`):

- it is laid over every answer the server gives (`withPending`), so a stale read cannot undo an edit;
- it is trimmed only by what was actually delivered (`settle`), so an edit made while a request was
  in flight is not cleared by that request's answer;
- it is dropped only when the server **refuses** it (`isServerRefusal`: SQLSTATE class 22, 23, 42),
  never because the network was down — a dead connection, a timeout or an expired session keeps it;
- it is sent on every foreground sync, when the connection returns, and right after the edit.

## Never block a screen on the server

- `refresh()` in `profile.tsx` reads the cache and returns; the server's copy is fetched afterwards
  by `reconcile`, at most every 20 s. The one exception is a fresh install with nothing cached.
- Every background request to Supabase carries `timeoutSignal(REQUEST_TIMEOUT_MS)`, so a bad
  connection fails in ten seconds instead of hanging.
- Screens call `updateProfile(...)`, not `supabase.from('profiles').update(...)`.

## The web build is different

The web build keeps no local database: its repository reads the server on load and writes through
it (`repository.web.ts`, `webStore.ts`). It is online-only by design. It shares the profile
provider, so settings are still applied instantly, but a completion made on the web needs a
connection, and the web reader keeps highlights and bookmarks in the browser only.

## The sign-in

How the stored sign-in is kept when the phone cannot renew it, what happens when the server ends it, and the
one-time "connect for a moment" screen at startup are in [SIGN-IN.md](SIGN-IN.md).
