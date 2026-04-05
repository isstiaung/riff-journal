# Riff Journal

A dead-simple mobile app for recording 30-second guitar riffs daily, tracking practice streaks, and hearing your own progression over time.

## Overview

Riff Journal is a single-user Expo (React Native) Android app paired with a read-only web app for listening. The core loop is: open app → tap record → play guitar for up to 30 seconds → tag it → done. The app tracks streaks, stores riffs on S3, and sends a weekly audio digest stitching that week's clips into one file. The web app (Cloudflare Pages) lets you browse and play all riffs and digests from any device, protected by a simple password.

## Tech Stack

- **Frontend:** Expo (React Native) targeting Android
- **Audio Recording:** `expo-av` (Audio.Recording API)
- **Storage:** AWS S3 (audio blobs stored as `.m4a` or `.webm` files)
- **Metadata:** JSON file on S3 (`riffs-metadata.json`) — no database needed for single-user MVP
- **Auth:** None. Single-user app. S3 access via hardcoded AWS credentials stored in environment variables (`.env`, never committed)
- **Weekly Digest:** AWS Lambda function triggered by EventBridge cron rule, uses `ffmpeg` Lambda layer to concatenate audio files, sends email via AWS SES
- **Notifications:** Expo Notifications for daily practice reminder

## S3 Structure

```
riff-journal/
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
- Current streak counter displayed prominently (e.g., "🔥 5 days")
- Longest streak shown smaller below
- Today's status: "✓ Recorded today" or "No riff yet today"
- Bottom nav: Home | Timeline | Settings

### 2. Recording Screen
- Triggered by tapping Record
- Shows a **30-second countdown timer** (circular progress ring)
- Waveform visualizer showing audio input in real-time
- Auto-stops at 30 seconds, or user can tap Stop early
- After stopping:
  - Playback button to review
  - **Tag selector**: chips for common tags — `chords`, `scales`, `song`, `fingerpicking`, `strumming`, `noodling`, `riff`, `exercise`. User can type a custom tag
  - **Optional note field**: one-line text input (e.g., "Trying Hotel California intro")
  - **Save** button → uploads to S3, updates metadata, returns to Home
  - **Discard** button → deletes recording, returns to Home
- Minimum recording length: 5 seconds (reject anything shorter)

### 3. Timeline Screen
- Reverse-chronological list of all riffs
- Each entry shows: date, duration, tags (as chips), note (if any), play button
- Inline audio player — tap to play, tap again to stop
- Filter by tag (dropdown or chip selector at top)
- Group by week with a subtle divider showing "Week of April 1, 2026"
- Each week group shows a "Play week digest" button if digest exists

### 4. Settings Screen
- **Daily reminder time** — time picker, default 9:00 PM IST
- **Email for weekly digest** — text input
- **Export all data** — downloads `metadata.json`
- **S3 connection status** — green/red indicator showing if uploads are working
- **About** — version number, "Built with Claude Code"

## Recording Behavior

- Audio format: AAC (`.m4a`) via `expo-av` — good compression, universal playback
- Sample rate: 44100 Hz
- Channels: mono (guitar recording, stereo unnecessary)
- Max duration: 30 seconds (hard stop)
- Min duration: 5 seconds (prompt user to try again if shorter)
- Upload happens immediately after save — show a small upload indicator
- If offline, queue the upload and retry when connectivity returns (store file locally in Expo FileSystem until uploaded)

## Streak Logic

- A "day" is defined as midnight to midnight in IST (Asia/Kolkata)
- Recording one or more riffs in a day counts as that day being active
- Streak increments if today is active AND yesterday was active (or streak was 0 and today is first day)
- Streak resets to 1 if there's a gap of 1+ days
- Longest streak is the all-time max, persisted in metadata

## Weekly Digest (AWS Lambda)

### Lambda: `riff-journal-weekly-digest`
- **Trigger:** EventBridge cron — every Sunday at 10:00 AM IST (`cron(30 4 ? * SUN *)` UTC)
- **Runtime:** Node.js 20.x or Python 3.12
- **Layer:** ffmpeg Lambda layer (public ARN or custom build)
- **Logic:**
  1. Read `metadata.json` from S3
  2. Filter riffs from the past 7 days
  3. Download those audio files from S3 to `/tmp`
  4. Use ffmpeg to concatenate all clips into one file with 1-second silence gaps between clips
  5. Add a brief text-to-speech intro to each clip with the date (optional, skip for MVP)
  6. Upload concatenated file to `digests/week-YYYY-MM-DD.m4a`
  7. Send email via SES with subject "Your Week in Riffs — [date range]" containing:
     - Number of riffs recorded
     - Total minutes practiced
     - Current streak
     - S3 presigned URL to the digest audio (valid 7 days)
  8. Update `metadata.json` with digest reference

### SES Setup
- Verify a single sender email (your email)
- Verify recipient email (also your email — same one is fine)
- Sandbox mode is sufficient for single-user, no need to request production access

## Offline Behavior

- App should work without connectivity for recording
- Riffs recorded offline are saved to device storage via `expo-file-system`
- Metadata changes are queued locally
- On next app open with connectivity, sync uploads and metadata
- Use a simple `pendingUploads` array in AsyncStorage to track unsynced riffs

## Environment Variables

```
AWS_ACCESS_KEY_ID=xxx
AWS_SECRET_ACCESS_KEY=xxx
AWS_REGION=ap-south-1
S3_BUCKET_NAME=riff-journal
SES_SENDER_EMAIL=you@example.com
SES_RECIPIENT_EMAIL=you@example.com
```

## Dependencies

```json
{
  "expo": "~52.x",
  "expo-av": "latest",
  "expo-file-system": "latest",
  "expo-notifications": "latest",
  "@aws-sdk/client-s3": "latest",
  "@aws-sdk/s3-request-presigner": "latest",
  "uuid": "latest",
  "date-fns": "latest",
  "date-fns-tz": "latest"
}
```

## Build & Run

```bash
# Install dependencies
npm install

# Start Expo dev server
npx expo start

# Build Android APK
eas build --platform android --profile preview

# Deploy Lambda (use SAM or CDK or manual zip upload)
```

## Web App (Listener View)

A read-only web app for browsing and playing all riffs and weekly digests from any device. Hosted on Cloudflare Pages at a subdomain (e.g., `riffs.example.com` or any custom domain).

### Tech Stack (Web)

- **Framework:** Astro or plain static site with vanilla JS (keep it minimal — this is a read-only player, not a SPA)
- **Hosting:** Cloudflare Pages
- **Auth:** Cloudflare Workers middleware — single shared password. On first visit, user sees a password input. Correct password sets a cookie (`riff-auth`, httpOnly, 30-day expiry). All subsequent requests check for this cookie. No user accounts, no OAuth, just one password.
- **Data source:** Reads `metadata.json` directly from S3 via a Cloudflare Worker proxy (avoids exposing S3 credentials to the browser). Audio files served via S3 presigned URLs generated by the Worker.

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
- List of all weekly digests generated by the Lambda
- Each entry: week date range, number of riffs included, total duration, play button
- Download link for each digest

### Cloudflare Worker: `riff-journal-api`

A single Worker that handles:

```
GET /api/metadata      → Fetches metadata.json from S3, returns JSON
GET /api/riff/:key     → Generates S3 presigned URL for a riff audio file, returns { url }
GET /api/digest/:key   → Generates S3 presigned URL for a digest audio file, returns { url }
POST /api/auth         → Validates password, sets auth cookie
```

Worker environment variables:
```
AUTH_PASSWORD=your-secret-password
AWS_ACCESS_KEY_ID=xxx
AWS_SECRET_ACCESS_KEY=xxx
AWS_REGION=ap-south-1
S3_BUCKET_NAME=riff-journal
```

### Build & Deploy (Web)

```bash
# From web/ directory
npm install
npm run build
npx wrangler pages deploy dist/

# Deploy the API Worker
cd worker/
npx wrangler deploy
```

### Web Project Structure

```
riff-journal/
├── app/                    # Expo Android app
│   ├── src/
│   ├── app.json
│   └── package.json
├── web/                    # Cloudflare Pages static site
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
│   │       └── api.js
│   └── package.json
├── worker/                 # Cloudflare Worker (API proxy + auth)
│   ├── src/
│   │   └── index.ts
│   └── wrangler.toml
├── lambda/                 # AWS Lambda weekly digest
│   ├── handler.js
│   └── template.yaml
└── CLAUDE.md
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