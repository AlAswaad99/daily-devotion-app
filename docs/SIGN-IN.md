# Sign-in when offline, and the "connect for a moment" screen

The app is meant to be used for days with no connection (see [OFFLINE.md](OFFLINE.md) for how the data
is handled). This page is how the **sign-in** fits that, and what the app does when something is left
that only a connection can fix.

## The sign-in on a phone with no connection

Supabase keeps the session on the phone. Its **access token** lives for `jwt_expiry` (see below); a
longer-lived **refresh token** renews it, which needs a connection.

Asked for an expired session with no connection, `supabase.auth.getSession()` answers *no session* — it
retries the renewal for about 25 seconds, then gives up — although the session is still stored.
Taken at its word that signed out everyone whose phone was offline the next morning, and the Bible
then opened at Genesis 1 (no session, so no profile, so no reading language, so no saved place).

`src/lib/restore-session.ts` tells the two apart:

| what the library says | what the app does |
|---|---|
| a session | uses it |
| no session, because the server could not be reached (or did not answer in 6 s; 0.8 s when the phone says it is offline) | uses the **stored** session, marked `unverified`; the library renews it when there is a signal |
| no session, because the server said no, or nothing is stored | signed out / lapsed (below) |

`INITIAL_SESSION` from the library is ignored: it can arrive after the restore and say "none" again.
The tests are in `test/restore-session.test.ts`, against a real supabase-js client.

### Token lifetime

`supabase/config.toml` sets `jwt_expiry = 604800` (a week, the most Supabase allows). That file is
**local development only**. The hosted project has its own setting, in the dashboard (Auth settings,
JWT expiry), and has to be changed there. Do not `supabase config push` the file: it would replace the
hosted site URL and hooks with the local values, and the hosted project refuses it anyway (402: the
plan cannot configure the password-verification and MFA hooks that the push also sends). To change only
the lifetime without the dashboard, send just that field to the Management API:

```bash
curl -X PATCH "https://api.supabase.com/v1/projects/<project-ref>/config/auth" \n  -H "Authorization: Bearer $SUPABASE_ACCESS_TOKEN" -H "Content-Type: application/json" \n  -d '{"jwt_exp":604800}'
```

A longer token means less renewing, and also that a revoked account's token works for longer. With the
restore above the app does not *need* a long token to work offline.

## When the server ends the sign-in

If the server refuses the session (4xx: the account was removed, or access revoked) the app does **not**
drop to the welcome screen. `src/lib/lapsed-session.ts`:

- remembers who the member was (`abide.session.lapsed`), and keeps `session` as a token-less stand-in;
- keeps everything on the phone readable and writable;
- **sends nothing** (`src/sync/send-gate.ts`): a request made without a sign-in is refused, and the sync
  would count the refusal against the queued changes until it gave up on them;
- asks the member to sign in again (below). Signing in as the same person carries on; as someone else,
  the first person's local data is cleared as before.

## The "connect for a moment" screen

`src/components/ConnectPrompt.tsx`, rules in `src/lib/connect-need.ts`. A full screen with Elfie, shown
**once, when the app opens**, after the app has already tried to fix things itself (the first sync has
finished), and only if one of these is left:

| situation | threshold |
|---|---|
| the stored sign-in could not be renewed | access token past its end by 4 days or more (same as the line below) |
| changes made on the phone not yet sent | oldest waiting 4 days or more (the same rule as the Settings banner) |
| the study never downloaded | no devotion days on the phone |
| the server ended the sign-in | always (asks to sign in again) |

It has "Sync now" (checks for a connection, renews the sign-in, sends what is waiting, downloads what is
missing, and says plainly what happened) and "Not now". It is never a gate: dismissing it leaves
the whole app usable, and it does not come back until the app is next opened.
