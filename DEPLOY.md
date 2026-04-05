# Deployment Guide

How to build and deploy each part of Riff Journal. Make sure you've completed [SETUP-INFRA.md](./SETUP-INFRA.md) first.

---

## Part 1: Mobile App (Expo / Android)

### Configure environment

```bash
cd app/

# Copy the example and fill in your values
cp .env.example .env
```

Edit `.env`:
```
EXPO_PUBLIC_AWS_ACCESS_KEY_ID=<from IAM user setup>
EXPO_PUBLIC_AWS_SECRET_ACCESS_KEY=<from IAM user setup>
EXPO_PUBLIC_AWS_REGION=ap-south-1
EXPO_PUBLIC_S3_BUCKET_NAME=my-riff-journal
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

# First time: configure EAS
eas build:configure

# Build a preview APK (installable directly, no Play Store)
eas build --platform android --profile preview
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

## Part 2: Web App (Cloudflare Pages)

The web app includes both the static site and the API (via Pages Functions). One deploy does everything.

### Install dependencies

```bash
cd web/
npm install
```

### Build

```bash
npm run build
```

This creates a `dist/` folder with the static site. The `functions/` directory (API endpoints) is deployed alongside automatically by Cloudflare.

### Deploy

```bash
npm run deploy
```

Or manually:
```bash
npx wrangler pages deploy dist/ --project-name my-riffs
```

### Set secrets (first time or when they change)

```bash
npx wrangler pages secret put AUTH_PASSWORD --project-name my-riffs
npx wrangler pages secret put AWS_ACCESS_KEY_ID --project-name my-riffs
npx wrangler pages secret put AWS_SECRET_ACCESS_KEY --project-name my-riffs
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

## Deployment Order

For a fresh deploy:

```
1. S3 bucket + IAM user       (SETUP-INFRA.md)
2. Cloudflare secrets          (SETUP-INFRA.md)
3. Web app deploy              (Part 2 above)
4. Mobile app .env + build     (Part 1 above)
```

Deploy the web app first so you can verify the auth flow in a browser before installing the mobile app.

---

## Updating After Changes

| Changed          | What to run                                      |
|------------------|--------------------------------------------------|
| Mobile app code  | `cd app && eas build --platform android --profile preview` |
| Web app / API    | `cd web && npm run deploy`                       |
| Pages secrets    | `npx wrangler pages secret put <NAME> --project-name my-riffs` |
