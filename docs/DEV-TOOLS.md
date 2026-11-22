# Developer tools

A build made with the developer-tools flag carries a hidden hub. A normal build contains none of it:
the code is not hidden, it is not in the bundle.

```
pnpm build:apk --dev-tools      # a release APK with the tools (…-devtools.apk)
```

Open the hub from **Settings → tap the version number seven times**. It holds

| | |
|---|---|
| **Simulate** | Puts the app into situations that are slow or awkward to reach for real. |
| **Streak lab** | Every streak case in a sandbox: skip days, restore, play the celebrations. |
| **Logs** | Everything the app has done since it opened, with times. |
| **Share logs** | Sends the whole log as a text file (see below). |
| **Copy diagnostics** | The facts about the phone, plus the last 80 log lines, on the clipboard. |

## Simulate

Each switch changes what the app is *told*, not what it does, so the screen you then open is the real
one in the real state. Nothing is changed on the server or in the phone's data. Everything resets when
the app is closed, and an amber badge at the top of every screen (tap it to come back) says while
anything is on.

- **Connection** acts on the one `fetch` every Supabase call goes through (`src/dev/simulation.ts`):
  *no connection* (airplane mode: the phone knows, and requests fail at once), *connected but nothing
  answers* (Wi-Fi with no internet; requests wait about nine seconds, then fail), *slow server* (the
  same wait, then the request goes through) and *server errors* (a 503).
- **Stored sign-in** is laid over what the session provider reports: *not renewed for N days* (four or
  more asks to connect) and *ended by the server* ("Sign in again", nothing is sent).
- **Waiting on the server** is laid over what the profile reports: *changes unsent for N days* (the
  Settings banner, and at four days the Connect screen) and *study never downloaded*.
- **Signing in** and **joining** make the server answer as it would for a phone that is not linked to
  Telegram, a code that expired, a join code that is unknown, expired or used up, or an account that no
  longer exists.
- **Show now** sets the situation up and opens the real screen: the startup Connect screen in each of
  its forms, the Settings banner, the sign-in and welcome screens, the join-code step.

The production code reads none of this directly. It asks `src/lib/simulated.ts`, which in a build
without the tools is the plain, unsimulated answer and brings no code with it.

## Logs

The recorder starts with the app. Lines logged by the first modules to load, before any screen exists,
are held and handed over, so the log begins at the beginning.

Every line is `time (UTC, to the millisecond)  +mm:ss.mmm since the run started  LEVEL  [scope]  message`,
with any detail indented under it. What is recorded:

- `net` every request to the server: method, path, status and how long. Never a query, a header or a
  body.
- `sync`, `session`, `profile`, `connect`, `repository`, … what the app itself decides, with its reasons.
- `route` each screen the member goes to. `app` the app going to the background and coming back.
  `network` what the phone reports about its connection, at the start and whenever it changes.
- `console` warnings and errors that libraries print, and `promise` promises that failed with nothing
  waiting on them. `crash` anything that escapes every screen, with its stack.

Anything a member wrote, and anything secret, is scrubbed by key before it is recorded (`src/lib/log.ts`).

### Sharing

**Share logs** writes a text file and opens the phone's share sheet (Telegram, email, Drive…). The file
starts with the app, the phone, what was being simulated and the hub's facts, and then holds every line
of the run from the first.

The log is also written to a file on the phone as it goes — this run's and the one before's. So after a
crash or a force-close, open the app again and choose **Share logs (the run before)**: that is the run
that went wrong. Only those two runs are kept, and a run's file stops growing at 4 MB.

On the web there are no files: the log goes to the clipboard.
