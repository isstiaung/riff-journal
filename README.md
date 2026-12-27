# Riff Journal

Record thirty seconds of guitar a day, keep a streak going, and hear how far you've come.

Riff Journal is an Android app and a small web listener for getting back into playing. Every day
it tells you what to practise, counts you in, records a take of up to 30 seconds, and puts today's
playing next to what you played a month ago so you can hear the difference.

https://github.com/user-attachments/assets/050021fb-87f4-4e04-9d09-c7e28fa1b3da

The app in 36 seconds, without sound: a five-day streak, today's practice picked at 74 bpm, a four-click
count-in, a 30-second take, and two takes a month apart side by side.

- **A path from beginner to intermediate**: four levels and 36 exercises, from open chords to barre
  chords, blues and fingerpicking. Each day is about ten minutes: a warm-up, a main exercise and
  something fun. A missed day never skips one.
- **Play along**: chord and fretboard diagrams, a count-in and click, and cues for what to play now
  and what comes next.
- **Tempo that follows you**: a clean take moves an exercise up a little, and clean takes at full tempo
  open the next level.
- **Streaks without guilt**: a daily streak, plus a weekly goal that forgives a missed day.
- **Then and now**: your newest take beside the one from about 30 days earlier. Play both in a row.
- **Practice calendar**, totals, and a reminder that only comes on days you haven't played yet.
- **Works offline**: takes are saved on the phone first and upload when you're back online.
- **Web listener**: the same journal in a browser, read-only, on any device.

## How it works

```
Android app  ──→  your Cloudflare Pages site (static listener + API)  ──→  your private S3 bucket
Browser      ──→  (same API)
```

Your recordings never touch anyone else's server. Each person runs their own copy: an S3 bucket
holds the audio and one `metadata.json`, and a Cloudflare Pages project holds the web listener and
the API, which signs requests to S3 with keys only it knows. The app and the browser sign in to
that API with one password you choose. The app has no AWS code or keys.

## Install the app

Download **[riff-journal.apk](https://github.com/isstiaung/riff-journal/releases/latest/download/riff-journal.apk)**
from the latest release and open it on your phone (Android asks you to allow installs from your
browser or file manager). On first launch, enter your journal's address and password. They're
checked, then kept in the phone's keystore. The APK itself contains no address or password, so
the same release works for everyone.

You need a journal to connect to first: see the next section.

**Check your download.** Every release is signed with the same key. Its certificate's SHA-256 is:

```
96:4E:53:3D:60:A6:62:AB:9C:1E:36:D4:AD:8B:9D:77:19:E6:E1:B9:95:98:B4:A7:82:F4:4A:26:6F:51:E2:05
```

`apksigner verify --print-certs riff-journal.apk` should print the same value, and each release's
notes give the APK's own SHA-256.

## Set up your own journal

About fifteen minutes, on free tiers:

1. **AWS**: a private S3 bucket and an IAM user that can only read and write it
   ([SETUP-INFRA.md](SETUP-INFRA.md), steps 1 to 3).
2. **Cloudflare Pages**: create the project and set its secrets: the password, the IAM user's keys,
   the bucket and its region, and optionally `TIMEZONE`
   ([SETUP-INFRA.md](SETUP-INFRA.md), step 4).
3. **Deploy** the web listener and API: `cd web && npm install && npm run deploy`
   (it deploys to the project named in `web/.env`, `PAGES_PROJECT=...`)
   ([DEPLOY.md](DEPLOY.md), part 1).
4. **Install the app** and connect it to `https://<your-project>.pages.dev` with your password.

**Timezone.** A day runs midnight to midnight in your journal's timezone, the `TIMEZONE` secret
(an IANA name such as `Europe/London`; the default is `Asia/Kolkata`). The app and the web listener
both take it from the API, so streaks, the calendar and reminders agree everywhere, even while you
travel. Set it before you start recording.

The password is the only lock on your journal, and anyone who has it can listen to and add riffs.
Use one you don't use anywhere else.

## Build your own APK

You need JDK 17+, the Android SDK, and your own signing key in `~/.config/riff-journal/`
([SETUP-INFRA.md](SETUP-INFRA.md), step 5). Then:

```bash
cd app
npm install
npm run build        # → app/dist/riff-journal.apk and its .sha256
```

It builds on your machine with Gradle; no Expo account or online build service is involved. An
APK you sign with your own key can't update one signed with the release key above (or the other
way round), so uninstall one before installing the other.

## Development

```bash
node tests/run.mjs                                  # unit tests (state machines, streaks, timezones, …)
cd app && npx tsc --noEmit -p .                     # typecheck the app
cd web && npm run build && node dev/server.mjs      # web listener on :8790 with sample data
```

`web/dev/server.mjs` doubles as a writable fake API, so the app can be tried on an emulator
without a real bucket (`app/.env.example` shows how to point a debug build at it).
[CLAUDE.md](CLAUDE.md) describes the architecture, the data format, the state machines and the
design rules in detail. It's the brief this project was built from with Claude Code, and it's
kept up to date.

Bug reports and pull requests are welcome: see [CONTRIBUTING.md](CONTRIBUTING.md).

## License

[MIT](LICENSE)
