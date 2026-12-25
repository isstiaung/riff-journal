# Riff Journal

A dead-simple mobile app for recording 30-second guitar riffs daily, tracking practice streaks, and hearing your own progression over time.

## Overview

Riff Journal is a single-user Expo (React Native) Android app paired with a read-only web app for listening. The core loop is: open app → tap record → play guitar for up to 30 seconds → tag it → done. The app tracks streaks. Audio files and metadata are stored on S3, accessed through a Cloudflare Pages API proxy (the app never talks to AWS directly).

## Tech Stack

- **Frontend:** Expo (React Native) targeting Android
- **Audio Recording:** `expo-audio` (`useAudioRecorder` / `createAudioPlayer`; replaced the deprecated `expo-av`)
- **Storage:** AWS S3 (audio blobs stored as `.m4a` files), accessed only through the API
- **Metadata:** JSON file on S3 (`metadata.json`) — no database needed for single-user MVP
- **API Proxy:** Cloudflare Pages Functions — handles auth, S3 uploads, metadata read/write, presigned URL generation. Both the mobile app and web app talk to this API.
- **Auth:** Single shared password. The API validates it and returns a cookie. The mobile app sends the password on each session.
- **Web App:** Cloudflare Pages (static site + Pages Functions for API)
- **Notifications:** Expo Notifications for daily practice reminder (requires dev build, not available in Expo Go)

## Architecture

```
Mobile App (Expo)  ──→  Cloudflare Pages Functions  ──→  AWS S3
Web App (browser)  ──→  (same API endpoints)         ──→  (same bucket)
```

The app has **zero AWS dependencies** — no AWS SDK, no credentials in the app. All S3 operations go through the Pages Functions API which holds the AWS credentials as secrets.

## S3 Structure

```
<your-bucket>/              # S3_BUCKET_NAME on the API
├── riffs/
│   ├── 2026-04-05_1712345678.m4a
│   ├── 2026-04-06_1712345679.m4a
│   └── ...
├── digests/
│   ├── week-2026-04-07.m4a
│   └── ...
└── metadata.json
```

## Metadata Schema (`metadata.json`)

```json
{
  "riffs": [
    {
      "id": "uuid-v4",
      "filename": "2026-04-05_1712345678.m4a",
      "s3Key": "riffs/2026-04-05_1712345678.m4a",
      "recordedAt": "2026-04-05T21:30:00+05:30",
      "durationSeconds": 28,
      "tags": ["chords", "fingerpicking"],
      "note": "Working on Em to C transition",
      "bpm": 68,
      "promptId": "g-c-changes",
      "clean": true
    }
  ],
  "streaks": {
    "currentStreak": 5,
    "longestStreak": 12,
    "lastRecordedDate": "2026-04-05"
  }
}
```

`bpm` (20–300, metronome tempo), `promptId` (practice-plan exercise) and `clean` (your own verdict on
a practice take) are optional; riffs recorded
without the practice plan don't have them. **Deploy the API before shipping an app that sends them**:
an older `POST /api/riffs` keeps only the fields it knows and silently drops these.

## Practice plan ("back to guitar")

A beginner-to-intermediate path, built for getting back into playing: Home always says what to play today.
- `shared/practicePlan.ts`: 4 levels, 36 exercises. Each practice day has three **steps** (warm-up 2 min,
  main 5, fun 3). Within a level the least recently practised exercise comes next, and finished main
  exercises wait for the unfinished ones, so a missed day never skips one. Only earlier days decide
  today's steps, so practising never reshuffles them. "Something else" swaps one step.
- `shared/shapes.ts`: chord shapes and scale boxes for the diagrams. `tests/curriculum.test.ts` checks
  every shape by pitch (right notes, root in the bass, playable fingers) and every exercise's cues.
- **Cues**: an exercise's `steps` (a chord or notes for N clicks) loop; `cueAt` says what to play now and
  next. `CueStage` / `ExerciseShapes` draw them with `ChordDiagram` and `Fretboard`.
- **Play along** (Record screen, `practising` state): click and cues with the microphone off, no time
  limit, screen kept awake. 30 seconds or more ticks the step for today (`services/practiceLog.ts`,
  phone only). **Record a take** is the 30-second recording; the streak counts takes only.
- **Tempo and levels**: after a take you say Clean or Not yet (`clean` on the riff). Clean raises the next
  tempo by 4 up to the exercise's `target`; otherwise the same tempo again. All but one of a level's main
  exercises clean at target opens the next level the following day. Settings → Practice can pick a level
  (`levelChoice`: kept until that level is finished after picking it).
- The practice screen opens ready (diagrams, tempo stepper), then a one-bar **count-in**
  (`app/src/hooks/useMetronome.ts`, click assets in `app/assets/`), with the click kept on during a take
  unless turned off in Settings.
- After every save Home shows one line worth saying (`app/src/utils/celebration.ts`): first riff, level
  finished, streak milestones, personal best, weekly goal reached, comeback, and the tempo vs last time.
- Weekly goal (default 4 days, Settings → Practice): a forgiving target next to the strict streak.
- The next reminder names the day's main exercise ("Today: G ↔ C changes. …").
- Ids are stored on riffs: keep them stable. Removed exercises still show their tempo, without a name.

## App Screens

### 1. Home Screen
- Current streak (flame + big number, best streak beside it)
- **This week**: Monday-first dots for the journal's week (today ringed, recorded days ticked) and the weekly goal (`shared/calendar.ts` `weekProgress`)
- **Today's practice**: level and progress, the three steps (tap to jump, ticked when done), and the current exercise written out with its tempo ("68 bpm, up from 64") and "Something else"
- Stats row: best streak, total riffs, total time played
- **Practice calendar**: GitHub-style grid of journal days (`shared/calendar.ts`), as many weeks as fit the screen
- **Then and now**: your newest riff next to the one closest to 30 days earlier (at least 7 days apart, `shared/compare.ts`); tap either side, or "Play then → now" to hear both in a row. Before that exists, a hint card
- Pinned at the bottom: **Practice** (main, amber) and a smaller **Record** for anything else (haptic on touch-down), with a fixed-height upload-status line under them
- After a save, a banner over the top of Home for 5 s (absolutely positioned, so nothing moves)
- Bottom nav: Home | Timeline | Settings

### 2. Recording Screen
- **One tap**: Record on Home opens this screen already recording (no second "ready" tap)
- **From Today's practice**: opens ready, showing the exercise, its diagrams and a tempo stepper (± 2 bpm). **Play along** loops the cues without recording; **Record a take** → 4-click count-in → recording with the same cues. Free-time exercises have no click and offer **Done** instead. Review asks "Was that clean?"; the exercise's tag is pre-selected
- Shows a **30-second countdown** (circular progress ring) and a live waveform
- Auto-stops at 30 seconds, or user can tap Stop early
- Too short (< 5 s), mic permission denied or mic busy → an inline message and "Try again" (no alert)
- After stopping:
  - Playback button to review
  - **Tags · optional**: chips for common tags — `chords`, `scales`, `song`, `fingerpicking`, `strumming`, `noodling`, `riff`, `exercise`, plus a custom tag field
  - **Note · optional**: one-line text input
  - **Save riff** (main action, pinned at the bottom) → queued on the phone, uploads in the background, returns to Home
  - **Discard** (or ✕ / Android back) → asks "Discard this take?" first

### 3. Timeline Screen
- Reverse-chronological list of all riffs
- Each entry shows: date, duration, tags (as chips), note (if any), play button
- Inline audio player — tap to play, tap again to stop
- Filter by tag (dropdown or chip selector at top)
- Group by week with a subtle divider showing "Week of April 1, 2026"

### 4. Settings Screen
- **Daily reminder (smart)** — time picker, default 9:00 PM on the journal's clock (Settings names the zone only when the phone is in a different one). Only fires on days you haven't recorded yet, and names the streak at stake ("Your 6-day streak ends at midnight"). Implemented as two months (60 days) of one-off notifications, so reminders continue even if the app isn't opened for weeks, planned by `app/src/utils/reminderPlan.ts` and rebuilt on launch, foreground, every save and every settings change
- **Practice** — level (1–4), weekly goal (1–7 days) and "Click while recording"
- **Export all data** — downloads `metadata.json`
- **Journal** — which journal is connected, a reachable/unreachable indicator, and Change journal
- **About** — version number (from app.json), "Built with Claude Code"

## Recording Behavior

- Audio format: AAC (`.m4a`) via `expo-audio` — good compression, universal playback
- Sample rate: 44100 Hz
- Channels: mono (guitar recording, stereo unnecessary)
- Max duration: 30 seconds (hard stop)
- Min duration: 5 seconds (prompt user to try again if shorter)
- Upload happens immediately after save via API — show a small upload indicator
- If offline, queue the upload and retry when connectivity returns (store file locally in Expo FileSystem until uploaded)

## Streak Logic

- A "day" is defined as midnight to midnight in the **journal's timezone**: one IANA zone per copy, the API's `TIMEZONE` setting (default `Asia/Kolkata`). `GET /api/metadata` and `POST /api/riffs` return it as `timeZone` (never stored in `metadata.json`); the app caches it with the journal and the web listener adopts it, so app, API and web agree on "today" even while travelling. `shared/timezone.ts` does the conversions with `Intl` only (daylight saving and odd offsets included; checked on Hermes, Workers and Node)
- Recording one or more riffs in a day counts as that day being active
- Streak increments if today is active AND yesterday was active (or streak was 0 and today is first day)
- Streak resets to 1 if there's a gap of 1+ days
- Longest streak is the all-time max, persisted in metadata
- Streaks are computed from the riffs' journal days whenever they are shown (API `GET /api/metadata` and the app), so a missed day shows immediately. The logic lives once, in `shared/streaks.ts`, imported by both the app (via `app/metro.config.js` watchFolders) and the API

## State Machines (app and web)

Every piece of UI with more than two states has one explicit, typed state machine instead of
flags and refs. They are pure (no React Native imports), so they are unit-tested and easy to read.

| Machine | File | States |
| --- | --- | --- |
| Record screen | `app/src/state/recordMachine.ts` | starting → (countIn →) recording → stopping → review → saving; practising (play along, no microphone); idle (ready, or with a notice after a failed or too-short take) |
| Riff playback (Timeline, Then vs now) | `app/src/state/playbackMachine.ts` | idle / loading / playing / failed, with a play queue and a `seq` that makes stale async results no-ops |
| Upload status line | `app/src/state/uploadStatus.ts` | synced / offline / uploading / waiting / rejected (derived, never stored) |
| Reminder + API status (Settings) | `app/src/state/reminderStatus.ts` | off / checking / on / blocked / unavailable; checking / connected / unreachable |
| Journal connection (root layout, Connect screen) | `app/src/state/connectMachine.ts` | loading → setup (idle / checking / problem) → connected; DISCONNECT from Settings |
| Web auth | `web/src/js/auth.js` (`body[data-auth]`) | checking → ready / locked / error; CSS shows the right screen |
| Web playback | `web/src/js/player.js` (`button[data-state]`) | idle / loading / playing / failed |

Rules: add a state or event to the reducer (and its test) before touching a screen. Reducers return
the *same object* for events that don't apply; `useMachine` (`app/src/state/useMachine.ts`) reports
that as `false`, which is how handlers guard against double taps (`if (!send({ type: 'STOP' })) return;`).
The upload queue's persisted entries (`audioUploaded`, `lastError`) are deliberately unchanged.

Screens get data through hooks: `useJournal()` (cached copy on the first frame, then the API, redraw on
queue changes) and `useRiffPlayer()` (one player, lazy URL fetch, stops on blur).

## Testing

```bash
node tests/run.mjs                      # unit tests: state machines, streak and timezone helpers (including DST zones), calendar, then-vs-now, reminder plan
cd app && npx tsc --noEmit -p .         # typecheck the app
cd web && npm run build && node dev/server.mjs           # web listener on :8790 with fixture data (dev only); TIMEZONE=Europe/London to try another journal zone
cd web && npm run build && node dev/layout-shift.mjs <label>   # layout-shift videos + report in web/out/
```

Testing the app on an emulator or phone without touching the real bucket: run `node web/dev/server.mjs`
(it doubles as a writable in-memory fake API), `adb reverse tcp:8790 tcp:8790` and `tcp:8081 tcp:8081`,
put `EXPO_PUBLIC_API_URL=http://localhost:8790` in a temporary `app/.env.development.local`, start Metro
with `npx expo start --clear`, and delete that file afterwards. Setting the variable in the shell is NOT
enough: in dev builds Expo's env module lets `.env` win over the shell, so the app would talk to production.

Worst-case data (break-ui): `shared/fixtures.ts` has demo / worst / empty / one / huge datasets shaped
like `GET /api/metadata`. The web dev server serves them with a "Demo / Worst case / …" switch; debug
builds of the app show a "Data: Live" pill at the top right that swaps the journal at
`services/journal.ts`. Keep the worst case passing when changing any screen.

## Offline Behavior

- App should work without connectivity for recording
- Every saved riff is first copied to device storage via `expo-file-system` and added to the `pendingUploads` array in AsyncStorage
- Sync uploads the audio, then registers the riff with `POST /api/riffs`, which merges it into the latest `metadata.json` on the server. The app never writes `metadata.json` wholesale
- Saving returns to Home as soon as the riff is safe on the phone; the upload runs in the background and Home shows its progress
- Sync runs after each save, on app launch, when the app returns to the foreground, when Home is focused, and when the network comes back (NetInfo)
- If the server rejects a riff (not just a network problem), it stays on the phone and Home shows the reason. Tags and notes are trimmed to the API limits before upload
- When offline, screens show the last metadata cached from the API plus any riffs still waiting to upload

## Journal connection (App)

The APK holds **no** API address or password: on first launch the **Connect screen**
(`app/src/components/ConnectScreen.tsx`) asks for them, checks them (`testJournal` in `services/api.ts`:
sign in, then read the journal) and keeps them in the Android Keystore via `expo-secure-store`
(`services/connection.ts`). One public release therefore works for everyone. Settings → Journal shows
which one is connected and has **Change journal** (clears it and the cached copy; queued riffs stay and
upload to the next journal). The root layout runs `state/connectMachine.ts` and only mounts the tabs,
sync and reminders once connected.

`app/.env` (gitignored; template `app/.env.example`) is for development only: a debug build connects to
`EXPO_PUBLIC_API_URL` / `EXPO_PUBLIC_API_PASSWORD` without typing. `npm run build` blanks both, ignores
every `.env` file (`EXPO_NO_DOTENV`), and fails if any address or password from `app/.env*` appears in
the bundle. `ANDROID_PACKAGE` (optional) is the only per-copy value `app/app.config.js` takes.

## Dependencies (App)

```json
{
  "expo": "~58.x",
  "expo-audio": "latest",
  "react-native-svg": "latest",
  "@react-native-community/netinfo": "latest",
  "@react-native-community/datetimepicker": "latest",
  "expo-file-system": "latest",
  "expo-notifications": "latest",
  "expo-haptics": "latest",
  "expo-router": "latest",
  "uuid": "latest",
  "date-fns": "latest",
  "date-fns-tz": "latest"
}
```

No AWS SDK in the app. All S3 operations go through the API.

Expo SDK 58 (React Native 0.88, React 19.3, TypeScript 6). Networking uses Expo's `fetch`, the global
since SDK 56: uploads attach an `expo-file-system` `File`, and requests use `credentials: 'omit'` because
`services/api.ts` keeps and sends the session cookie itself. Upgrade one SDK at a time with
`npx expo install expo@^N --fix`, then a clean `npm install` and `npx expo-doctor`.

`overrides` in `app/package.json` pins two packages past advisories their parents haven't caught up with:
`css-select` under `react-native-svg` (only `react-native-svg/css` uses it, and the app doesn't import that)
and `minimatch` under `@expo/fingerprint` (a build tool). Drop each once the parent asks for the fixed version itself.

## Build & Run (App)

```bash
cd app/
npm install
npx expo run:android     # debug build (connects to app/.env's journal if set)

# Release APK, built locally with Gradle (no Expo account or online build service)
npm run build            # → app/dist/riff-journal.apk (+ .sha256); main as on origin only
npm run build:test       # → app/dist/riff-journal-test.apk from any branch, to try before merging
```

`android/` is generated (`expo prebuild`, gitignored). Release signing comes from
`app/plugins/withReleaseSigning.js`, which reads `~/.config/riff-journal/keystore.properties` (or
`RIFF_SIGNING`); without it the release is unsigned, never debug-signed. Raise `version` and
`android.versionCode` in `app.json` for every release. Releases go to GitHub with the fixed asset name
`riff-journal.apk` (DEPLOY.md, "Releasing").

## Web App (Listener View)

A read-only web app for browsing and playing all riffs from any device. Hosted on Cloudflare Pages with Pages Functions for the API layer.

### Tech Stack (Web)

- **Framework:** Plain static site with vanilla JS
- **Hosting:** Cloudflare Pages (static files + Pages Functions)
- **Auth:** Pages Functions — single shared password. On first visit, user sees a password input. Correct password sets a cookie (`riff-auth`, httpOnly, 30-day expiry) holding an HMAC token derived from the password, never the password itself. All subsequent requests check for this cookie.
- **Data source:** Pages Functions read `metadata.json` from S3 via `aws4fetch`. Audio files served via S3 presigned URLs generated by the functions.

### Web App Pages

#### `/` — Dashboard
- Current streak, today's status, best streak, total riffs, total time played
- Practice calendar (16 weeks) and the Then vs now card (same logic as the app, bundled from `shared/`)
- This week's riffs listed with inline play buttons
- "This week's digest" button (if available), below the list so it never pushes content
- Simple, dark-themed, single column layout

#### `/timeline` — All Riffs
- Reverse-chronological list of every riff, grouped by week
- Each entry: date, duration, tags, note, inline audio player
- Filter by tag (dropdown at top)
- Lazy-load audio — don't fetch files until play is tapped

#### `/digests` — Weekly Compilations
- List of all weekly digests
- Each entry: week date range, number of riffs included, total duration, play button
- Download link for each digest

### API Endpoints (Pages Functions)

```
POST /api/auth         → Validates password, sets auth cookie
GET  /api/metadata     → Fetches metadata.json from S3, returns JSON (version in X-Metadata-ETag header)
PUT  /api/metadata     → Replaces metadata.json (older app builds and manual fixes; honours If-Match; refuses to drop existing riffs unless ?allowRemovals=true)
POST /api/riffs        → Appends one riff to metadata.json (server-side merge, S3 conditional write, idempotent by id; optional bpm, promptId and clean)
POST /api/upload       → Accepts multipart audio file, uploads to S3 (riffs/ prefix)
GET  /api/riff/:key    → Generates S3 presigned URL for a riff audio file
GET  /api/digest/:key  → Generates S3 presigned URL for a digest audio file
```

Pages Functions secrets (set via `npx wrangler pages secret put`):
```
AUTH_PASSWORD=your-secret-password
AWS_ACCESS_KEY_ID=xxx
AWS_SECRET_ACCESS_KEY=xxx
AWS_REGION=ap-south-1
S3_BUCKET_NAME=your-bucket
TIMEZONE=Asia/Kolkata        # optional; the journal's IANA timezone
CANONICAL_HOST=riffs.example.com   # optional; every other hostname (pages.dev, previews) redirects here (functions/_middleware.ts)
```
Search engines are asked to stay out: `functions/_middleware.ts` adds `X-Robots-Tag: noindex` to every
response and each page has a robots `noindex` tag. A journal is private, and a robots.txt `Disallow` would
stop the pages being fetched, so the `noindex` would never be seen.

`wrangler.toml` holds no personal values: bucket and region are secrets too, so they survive deploys
without being committed. A missing bucket or an unknown `TIMEZONE` makes the API answer with an error
that names the setting.

### Build & Deploy (Web)

```bash
cd web/
npm install
npm run deploy      # build + deploy to PAGES_PROJECT from web/.env (gitignored; the name is the address)
```

`main` only changes through a pull request that passes both checks (`.github/workflows/pull-request.yml`):
"Tests, types and web build", and "Android build", an unsigned `npm run build:test` that runs when `app/`,
`shared/`, `tools/` or the workflow changed. Deploys and releases are done by hand, and `npm run deploy` and
`npm run build` refuse to run unless the folder is a clean checkout of `origin/main`
(`tools/release-guard.mjs`).

## Project Structure

```
riff-journal/
├── app/                        # Expo Android app
│   ├── app/                    # expo-router screens
│   │   ├── _layout.tsx
│   │   ├── record.tsx
│   │   └── tabs/
│   │       ├── _layout.tsx
│   │       ├── index.tsx
│   │       ├── timeline.tsx
│   │       └── settings.tsx
│   ├── src/
│   │   ├── constants/
│   │   │   ├── config.ts
│   │   │   └── theme.ts        # colours, spacing, type, Motion tokens
│   │   ├── components/
│   │   │   ├── Button.tsx      # press feedback, ripple, fixed-size loading state
│   │   │   ├── PracticeCalendar.tsx
│   │   │   ├── ProgressRing.tsx
│   │   │   └── ThenVsNow.tsx
│   │   ├── dev/                # __DEV__ only: fixture data switch (break-ui)
│   │   ├── hooks/
│   │   │   ├── useJournal.ts
│   │   │   └── useRiffPlayer.ts
│   │   ├── state/              # pure state machines + useMachine (see "State Machines")
│   │   ├── services/
│   │   │   ├── api.ts          # All API calls (replaces direct S3)
│   │   │   ├── audio.ts        # expo-audio recording options and audio modes
│   │   │   ├── journal.ts      # Server metadata + upload queue merged for the screens
│   │   │   ├── metadata.ts
│   │   │   ├── notifications.ts
│   │   │   └── offlineQueue.ts
│   │   └── utils/
│   │       ├── dates.ts
│   │       ├── env.ts
│   │       ├── files.ts
│   │       ├── format.ts       # counts, durations, plurals
│   │       ├── reminderPlan.ts # smart reminder plan (pure)
│   │       ├── riffLimits.ts
│   │       └── streaks.ts      # re-exports shared/streaks.ts
│   ├── app.json                # version + android.versionCode: raise both for every release
│   ├── app.config.js           # ANDROID_PACKAGE override
│   ├── plugins/withReleaseSigning.js   # release signing from ~/.config/riff-journal/keystore.properties
│   ├── scripts/build.mjs       # npm run build: prebuild + Gradle → dist/riff-journal.apk
│   ├── metro.config.js         # watches ../shared
│   └── package.json
├── web/                        # Cloudflare Pages (static + API)
│   ├── src/
│   │   ├── pages/
│   │   │   ├── index.html
│   │   │   ├── timeline.html
│   │   │   └── digests.html
│   │   ├── css/
│   │   │   └── style.css
│   │   └── js/
│   │       ├── auth.js
│   │       ├── player.js
│   │       ├── util.js
│   │       └── api.js
│   ├── dev/                    # dev only, never deployed: fixture server, layout-shift harness
│   ├── functions/              # Cloudflare Pages Functions (API)
│   │   ├── _middleware.ts      # optional redirect to CANONICAL_HOST (logic in _canonical.ts), then noindex
│   │   └── api/
│   │       ├── _shared.ts
│   │       ├── auth.ts
│   │       ├── metadata.ts
│   │       ├── riffs.ts
│   │       ├── upload.ts
│   │       ├── riff/[key].ts
│   │       └── digest/[key].ts
│   ├── wrangler.toml
│   └── package.json
├── shared/
│   ├── timezone.ts             # The journal's timezone: day and wall-clock conversions (Intl only)
│   ├── streaks.ts              # Streak rules + journal-day helpers used by the app and the API
│   ├── calendar.ts             # Practice calendar (app Home + web dashboard)
│   ├── compare.ts              # Then vs now pairing (app Home + web dashboard)
│   ├── practicePlan.ts         # Levels, exercises and cues, today's session, tempo suggestions
│   ├── shapes.ts               # Chord shapes and scale boxes for the diagrams
│   └── fixtures.ts             # Dev-only datasets (web dev server, app dev switch)
├── tests/                      # node tests/run.mjs
├── tools/release-guard.mjs     # deploy and release only from main as it is on origin
├── CLAUDE.md
├── DEPLOY.md
└── SETUP-INFRA.md
```

## Out of Scope for MVP

- iOS support (Android only for now)
- Social sharing
- Tuner (needs pitch detection). A count-in metronome is in, as part of the practice plan
- Audio effects or editing
- Waveform analysis / pitch detection
- Migration to DynamoDB (only if metadata.json exceeds practical size)
- Web app recording (recording only happens on the Android app)

## Design Notes

**App visual system (Dec 2026 redesign)**: "rosewood and pearl". Warm dark fretboard brown (`#17120F`), pearl
text (`#F2EADC`), amber (`#E8912D`) only for the one thing to do. Two faces embedded at build time (app.json,
expo-font plugin): **Big Shoulders Display** for numbers and titles (condensed, readable at 120pt across a room)
and **Atkinson Hyperlegible Next** for everything you read. Use `Type`/`Fonts` from `theme.ts`, never
`fontWeight` (on Android a custom family is chosen per weight). Hairline dividers instead of cards, sentence
case, no all-caps labels, no "·"-joined meta strings, Ionicons as the only icon set. Home has one main action
(Practice) pinned with a smaller Record beside it; the practice screen is read from a metre away (huge tempo,
four inlay dots for the beat, full-width Start/Stop). The web listener uses the same system: fonts self-hosted from `@fontsource` (copied in `build.js`), preloaded with `font-display: optional` so text never swaps and moves.


- Both Android app and web app share the same dark theme — dark background, muted accent color (amber or warm orange works well for a music app)
- The Record button should feel like pressing a physical button — haptic feedback on tap
- Streak counter should be the first thing you see on both app and web — dopamine hit on open
- Timeline should load fast — lazy load audio playback, don't preload all files
- Typography: clean sans-serif, large numbers for streak, small text for metadata
- Web app should be mobile-responsive — you'll probably check it on your phone browser too
- Audio player on web: use native `<audio>` element styled minimally, no heavy libraries
- Text on the amber accent is near-black (`onAccent` / `--on-accent`): white on amber is 2.5:1
- Motion: press feedback is scale 0.97 (Record button 0.95) on touch-down, 120 ms in / 180 ms out, strong ease-out `cubic-bezier(0.23, 1, 0.32, 1)` (`Motion` in `theme.ts`, `--ease-out` in CSS); none when the OS asks for reduced motion. Android buttons also ripple
- Layout never moves on its own: reserve space for anything that appears later (upload line, notices, then-vs-now slot), tabular figures for changing numbers, buttons keep their size while loading or playing
- Hover styles on web only inside `@media (hover: hover) and (pointer: fine)`
