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
my-riff-journal/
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
      "note": "Working on Em to C transition"
    }
  ],
  "streaks": {
    "currentStreak": 5,
    "longestStreak": 12,
    "lastRecordedDate": "2026-04-05"
  }
}
```

## App Screens

### 1. Home Screen
- Large circular **Record** button (center, dominant)
- Current streak counter displayed prominently
- Longest streak shown smaller below
- Today's status: "Recorded today" or "No riff yet today"
- Bottom nav: Home | Timeline | Settings

### 2. Recording Screen
- Triggered by tapping Record
- Shows a **30-second countdown timer** (circular progress ring)
- Waveform visualizer showing audio input in real-time
- Auto-stops at 30 seconds, or user can tap Stop early
- After stopping:
  - Playback button to review
  - **Tag selector**: chips for common tags — `chords`, `scales`, `song`, `fingerpicking`, `strumming`, `noodling`, `riff`, `exercise`. User can type a custom tag
  - **Optional note field**: one-line text input
  - **Save** button → uploads via API, updates metadata, returns to Home
  - **Discard** button → deletes recording, returns to Home
- Minimum recording length: 5 seconds (reject anything shorter)

### 3. Timeline Screen
- Reverse-chronological list of all riffs
- Each entry shows: date, duration, tags (as chips), note (if any), play button
- Inline audio player — tap to play, tap again to stop
- Filter by tag (dropdown or chip selector at top)
- Group by week with a subtle divider showing "Week of April 1, 2026"

### 4. Settings Screen
- **Daily reminder time** — time picker, default 9:00 PM IST
- **Export all data** — downloads `metadata.json`
- **API connection status** — green/red indicator showing if the API is reachable
- **About** — version number, "Built with Claude Code"

## Recording Behavior

- Audio format: AAC (`.m4a`) via `expo-audio` — good compression, universal playback
- Sample rate: 44100 Hz
- Channels: mono (guitar recording, stereo unnecessary)
- Max duration: 30 seconds (hard stop)
- Min duration: 5 seconds (prompt user to try again if shorter)
- Upload happens immediately after save via API — show a small upload indicator
- If offline, queue the upload and retry when connectivity returns (store file locally in Expo FileSystem until uploaded)

## Streak Logic

- A "day" is defined as midnight to midnight in IST (Asia/Kolkata)
- Recording one or more riffs in a day counts as that day being active
- Streak increments if today is active AND yesterday was active (or streak was 0 and today is first day)
- Streak resets to 1 if there's a gap of 1+ days
- Longest streak is the all-time max, persisted in metadata
- Streaks are computed from the riffs' IST dates whenever they are shown (API `GET /api/metadata` and the app), so a missed day shows immediately. The logic lives once, in `shared/streaks.ts`, imported by both the app (via `app/metro.config.js` watchFolders) and the API

## Offline Behavior

- App should work without connectivity for recording
- Every saved riff is first copied to device storage via `expo-file-system` and added to the `pendingUploads` array in AsyncStorage
- Sync uploads the audio, then registers the riff with `POST /api/riffs`, which merges it into the latest `metadata.json` on the server. The app never writes `metadata.json` wholesale
- Saving returns to Home as soon as the riff is safe on the phone; the upload runs in the background and Home shows its progress
- Sync runs after each save, on app launch, when the app returns to the foreground, when Home is focused, and when the network comes back (NetInfo)
- If the server rejects a riff (not just a network problem), it stays on the phone and Home shows the reason. Tags and notes are trimmed to the API limits before upload
- When offline, screens show the last metadata cached from the API plus any riffs still waiting to upload

## Environment Variables (App)

```
EXPO_PUBLIC_API_URL=https://my-riffs.pages.dev
EXPO_PUBLIC_API_PASSWORD=your-secret-password
```

## Dependencies (App)

```json
{
  "expo": "~54.x",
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

## Build & Run (App)

```bash
cd app/
npm install
npx expo start

# Build Android APK
eas build --platform android --profile preview
```

## Web App (Listener View)

A read-only web app for browsing and playing all riffs from any device. Hosted on Cloudflare Pages with Pages Functions for the API layer.

### Tech Stack (Web)

- **Framework:** Plain static site with vanilla JS
- **Hosting:** Cloudflare Pages (static files + Pages Functions)
- **Auth:** Pages Functions — single shared password. On first visit, user sees a password input. Correct password sets a cookie (`riff-auth`, httpOnly, 30-day expiry) holding an HMAC token derived from the password, never the password itself. All subsequent requests check for this cookie.
- **Data source:** Pages Functions read `metadata.json` from S3 via `aws4fetch`. Audio files served via S3 presigned URLs generated by the functions.

### Web App Pages

#### `/` — Dashboard
- Current streak, longest streak, total riffs recorded, total minutes
- This week's riffs listed with inline play buttons
- "Play this week's digest" button (if available)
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
POST /api/riffs        → Appends one riff to metadata.json (server-side merge, S3 conditional write, idempotent by id)
POST /api/upload       → Accepts multipart audio file, uploads to S3 (riffs/ prefix)
GET  /api/riff/:key    → Generates S3 presigned URL for a riff audio file
GET  /api/digest/:key  → Generates S3 presigned URL for a digest audio file
```

Pages Functions secrets (set via `npx wrangler pages secret put`):
```
AUTH_PASSWORD=your-secret-password
AWS_ACCESS_KEY_ID=xxx
AWS_SECRET_ACCESS_KEY=xxx
```

### Build & Deploy (Web)

```bash
cd web/
npm install
npm run build
npm run deploy
```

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
│   │   │   └── theme.ts
│   │   ├── components/
│   │   │   └── ProgressRing.tsx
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
│   │       ├── riffLimits.ts
│   │       └── streaks.ts      # re-exports shared/streaks.ts
│   ├── app.json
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
│   ├── functions/              # Cloudflare Pages Functions (API)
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
│   └── streaks.ts              # Streak rules used by both the app and the API
├── CLAUDE.md
├── DEPLOY.md
└── SETUP-INFRA.md
```

## Out of Scope for MVP

- iOS support (Android only for now)
- Social sharing
- Tuner / metronome
- Audio effects or editing
- Waveform analysis / pitch detection
- Migration to DynamoDB (only if metadata.json exceeds practical size)
- Web app recording (recording only happens on the Android app)

## Design Notes

- Both Android app and web app share the same dark theme — dark background, muted accent color (amber or warm orange works well for a music app)
- The Record button should feel like pressing a physical button — haptic feedback on tap
- Streak counter should be the first thing you see on both app and web — dopamine hit on open
- Timeline should load fast — lazy load audio playback, don't preload all files
- Typography: clean sans-serif, large numbers for streak, small text for metadata
- Web app should be mobile-responsive — you'll probably check it on your phone browser too
- Audio player on web: use native `<audio>` element styled minimally, no heavy libraries
