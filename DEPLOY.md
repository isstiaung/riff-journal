# Deployment Guide

How to build and deploy each part of Riff Journal. Make sure you've completed [SETUP-INFRA.md](./SETUP-INFRA.md) first.

---

## Part 1: Web App (Cloudflare Pages) — deploy this first

The web app includes the static site, the API endpoints (Pages Functions), and serves as the backend for both the web UI and the mobile app. Deploy this before the mobile app.

### Install dependencies

```bash
cd web/
npm install
```

### Name your project (once)

Your Cloudflare Pages project's name is also its address, `<name>.pages.dev`. Pick your own
(`my-riffs` below is only an example), create it, and tell `npm run deploy` about it in `web/.env`,
which is gitignored so the name stays out of the repo:

```bash
npx wrangler pages project create my-riffs --production-branch main
echo "PAGES_PROJECT=my-riffs" > .env
```

### Set secrets (first time or when they change)

```bash
npx wrangler pages secret put AUTH_PASSWORD --project-name my-riffs
npx wrangler pages secret put AWS_ACCESS_KEY_ID --project-name my-riffs
npx wrangler pages secret put AWS_SECRET_ACCESS_KEY --project-name my-riffs
npx wrangler pages secret put AWS_REGION --project-name my-riffs
npx wrangler pages secret put S3_BUCKET_NAME --project-name my-riffs
npx wrangler pages secret put TIMEZONE --project-name my-riffs   # optional, default Asia/Kolkata
```

`TIMEZONE` decides when a day starts and ends for streaks, the calendar and reminders, on the
phone and on the web. Set it once, before you start recording: changing it later moves riffs
recorded near midnight to the neighbouring day.

### Build & Deploy

```bash
npm run deploy      # builds, then deploys to PAGES_PROJECT from web/.env
```

`npm run deploy` only runs from `main` as it is on `origin`: on another branch, with uncommitted
changes, or before your pull request is merged, it stops and says why.

### Verify

Visit your Pages URL (e.g., `my-riffs.pages.dev`). You should see the password gate. Enter your password — if it works, you'll see the dashboard.

### Custom domain (optional)

1. Cloudflare dashboard → Pages → your project
2. Custom domains → Add
3. Enter your domain (e.g., `riffs.yourdomain.com`)
4. Optional: send everyone to that domain only. Its `<project>.pages.dev` address and every preview
   deployment's address then answer with a permanent redirect (308) to it:

   ```bash
   npx wrangler pages secret put CANONICAL_HOST --project-name my-riffs   # e.g. riffs.yourdomain.com
   npm run deploy
   ```

### Local development

```bash
cd web/
npm run dev
```

This starts a local Wrangler Pages dev server with the static site and Functions running together.

To test without touching the real bucket, point the Functions at an S3-compatible mock (path-style) with the optional `S3_ENDPOINT` variable:

```bash
npx wrangler pages dev dist --port 8788 \
  --binding AUTH_PASSWORD=testpass AWS_ACCESS_KEY_ID=x AWS_SECRET_ACCESS_KEY=y \
  S3_ENDPOINT=http://127.0.0.1:9000 S3_BUCKET_NAME=test-bucket
```

Never set `S3_ENDPOINT` in production.

---

## Part 2: Mobile App (Android)

### Install and connect

Install the APK (from the GitHub release, or one you built), open it, and enter your Pages
address (`https://<your-project>.pages.dev`) and the `AUTH_PASSWORD` you set. They're checked
against the API and kept on the phone in the Android Keystore; the APK itself holds no address or
password, so one release works for everyone. Settings → Journal → Change journal switches to
another one.

### Run locally (dev)

```bash
cd app/
cp .env.example .env    # optional: a journal to connect to automatically in development
npm install
npx expo run:android    # debug build on a connected device or emulator
```

### Build the release APK

```bash
cd app/
npm run build           # → app/dist/riff-journal.apk and riff-journal.apk.sha256
```

`scripts/build.mjs` runs `expo prebuild` and Gradle on your machine (no Expo account or online
build service). It signs with the key from SETUP-INFRA.md step 5 (without it the APK is unsigned
and won't install), blanks any journal address and password, refuses to finish if one turns up in
the bundle, and prints the APK's SHA-256, version and signing certificate.

### Releasing (GitHub)

1. Raise `version` and `android.versionCode` in `app/app.json` (versionCode must go up, or the
   update won't install over the old one).
2. On `main`, after the pull request with the version change is merged: `npm run build` (it refuses
   anywhere else; `npm run build:test` builds `dist/riff-journal-test.apk` from any branch, to try a
   change before merging). Then install `dist/riff-journal.apk` on an emulator: it should open on the
   Connect screen, connect, and show no "Data" switch.
3. `gh release create v<version> dist/riff-journal.apk --title "<version>" --notes-file notes.md`,
   with the APK's SHA-256 and the certificate fingerprint in the notes. The asset name stays
   `riff-journal.apk`, so `https://github.com/<owner>/riff-journal/releases/latest/download/riff-journal.apk`
   always serves the newest release.

---

## Deployment Order

For a fresh deploy:

```
1. S3 bucket + IAM user       (SETUP-INFRA.md)
2. Cloudflare secrets          (SETUP-INFRA.md)
3. Web app deploy              (Part 1 above)
4. Install the app and connect (Part 2 above)
```

Deploy the web app first — the mobile app depends on it for all API calls.

---

## Updating After Changes

**Deploy the web app before installing a new app build.** App builds from October 2026 onward save riffs through `POST /api/riffs`, which older API deployments don't have. Riffs saved before the API is updated stay queued on the phone and upload once it is.

While an older app build is still installed, the updated API refuses any save from it that would drop existing riffs (409). The old build then keeps that riff on the phone, and the new build uploads it after you install it.

After the auth cookie change in October 2026, web browsers are asked for the password once more. The app re-authenticates automatically.

| Changed          | What to run                                      |
|------------------|--------------------------------------------------|
| Mobile app code  | `cd app && npm run build`, then release (Part 2) |
| Web app / API    | `cd web && npm run deploy`                       |
| Pages secrets    | `npx wrangler pages secret put <NAME> --project-name <your-project>` |
