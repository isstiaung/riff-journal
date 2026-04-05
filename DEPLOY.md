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
```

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

---

## Part 2: Mobile App (Expo / Android)

### Configure environment

```bash
cd app/
cp .env.example .env
```

Edit `.env`:
```
EXPO_PUBLIC_API_URL=https://my-riffs.pages.dev
EXPO_PUBLIC_API_PASSWORD=<the AUTH_PASSWORD you set in Cloudflare>
```

### Run locally (dev)

```bash
cd app/
npm install
npx expo start
```

Scan the QR code with Expo Go on your Android phone, or press `a` to open in an Android emulator.

### Set EAS secrets (required before building)

EAS builds don't read your local `.env` file. Set the env vars as EAS secrets so they're available during the build:

```bash
npx eas-cli secret:create --name EXPO_PUBLIC_API_URL --value "https://my-riffs.pages.dev" --scope project
npx eas-cli secret:create --name EXPO_PUBLIC_API_PASSWORD --value "<your AUTH_PASSWORD>" --scope project
```

### Build APK for Android

```bash
cd app/

# First time: configure EAS
npx eas-cli build:configure

# Build a preview APK (installable directly, no Play Store)
npx eas-cli build --platform android --profile preview
```

This runs in the cloud on Expo's build servers. When done, you'll get a download link for the `.apk`. Install it on your phone.

### EAS build profiles

Add this to `app/eas.json` if it doesn't exist:
```json
{
  "build": {
    "preview": {
      "distribution": "internal",
      "android": {
        "buildType": "apk"
      }
    },
    "production": {
      "android": {
        "buildType": "app-bundle"
      }
    }
  }
}
```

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

| Changed          | What to run                                      |
|------------------|--------------------------------------------------|
| Mobile app code  | `cd app && eas build --platform android --profile preview` |
| Web app / API    | `cd web && npm run deploy`                       |
| Pages secrets    | `npx wrangler pages secret put <NAME> --project-name my-riffs` |
