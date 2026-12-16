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
npm run build
npm run deploy
```

### Verify

Visit your Pages URL (e.g., `my-riffs.pages.dev`). You should see the password gate. Enter your password — if it works, you'll see the dashboard.

### Custom domain (optional)

1. Cloudflare dashboard → Pages → `my-riffs`
2. Custom domains → Add
3. Enter your domain (e.g., `riffs.yourdomain.com`)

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

## Part 2: Mobile App (Expo / Android)

### Configure environment

```bash
cd app/
cp .env.example .env
```

Edit `.env`:
```
EXPO_PUBLIC_API_URL=https://<your-project>.pages.dev
EXPO_PUBLIC_API_PASSWORD=<the AUTH_PASSWORD you set in Cloudflare>
EAS_PROJECT_ID=<the ID `eas init` printed>
```

### Run locally (dev)

```bash
cd app/
npm install
npx expo start
```

Scan the QR code with Expo Go on your Android phone, or press `a` to open in an Android emulator.

### Build APK for Android

```bash
cd app/
npm run build
```

This builds a preview APK (installable directly, no Play Store) on your Mac with
`eas build --local`, using the values in `app/.env` (`scripts/build.mjs` loads them: EAS CLI
doesn't read `.env` files itself). Only `.env` is read, never `.env.local` or other test
overrides. Install the `.apk` it writes on your phone.

To build on Expo's servers instead, create the same variables there
(`npx eas-cli env:create --environment preview`, plain text or sensitive visibility) and run
`npx eas-cli build --platform android --profile preview`.

The profiles live in `app/eas.json` (`preview` makes an APK).

---

## Deployment Order

For a fresh deploy:

```
1. S3 bucket + IAM user       (SETUP-INFRA.md)
2. Cloudflare secrets          (SETUP-INFRA.md)
3. Web app deploy              (Part 1 above)
4. Mobile app .env + build     (Part 2 above)
```

Deploy the web app first — the mobile app depends on it for all API calls.

---

## Updating After Changes

**Deploy the web app before installing a new app build.** App builds from October 2026 onward save riffs through `POST /api/riffs`, which older API deployments don't have. Riffs saved before the API is updated stay queued on the phone and upload once it is.

While an older app build is still installed, the updated API refuses any save from it that would drop existing riffs (409). The old build then keeps that riff on the phone, and the new build uploads it after you install it.

After the auth cookie change in October 2026, web browsers are asked for the password once more. The app re-authenticates automatically.

| Changed          | What to run                                      |
|------------------|--------------------------------------------------|
| Mobile app code  | `cd app && npm run build`                        |
| Web app / API    | `cd web && npm run deploy`                       |
| Pages secrets    | `npx wrangler pages secret put <NAME> --project-name my-riffs` |
