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
EXPO_PUBLIC_S3_BUCKET_NAME=riff-journal
EXPO_PUBLIC_SES_SENDER_EMAIL=you@example.com
EXPO_PUBLIC_SES_RECIPIENT_EMAIL=you@example.com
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

- `preview` → generates an `.apk` you can sideload
- `production` → generates an `.aab` for Play Store (if you ever want that)

---

## Part 2: Weekly Digest Lambda

### Build and deploy (one command)

```bash
cd lambda/

# Set your SES emails
export SES_SENDER_EMAIL=you@example.com
export SES_RECIPIENT_EMAIL=you@example.com

# Run the deploy script
./deploy.sh
```

This script:
1. Creates the ECR repository (if it doesn't exist)
2. Logs in to ECR
3. Builds the Docker image (Node.js 20 + ffmpeg)
4. Pushes the image to ECR
5. Deploys the Lambda via SAM with the EventBridge cron trigger

### What gets deployed

- **Lambda function:** `riff-journal-digest-WeeklyDigestFunction`
- **Schedule:** Every Sunday at 10:00 AM IST (`cron(30 4 ? * SUN *)` UTC)
- **Docker image:** `riff-journal-digest:latest` in ECR

### Test manually

```bash
aws lambda invoke \
  --function-name riff-journal-digest-WeeklyDigestFunction \
  --payload '{}' \
  /dev/stdout
```

### Update the Lambda

After changing `handler.js`:

```bash
cd lambda/
./deploy.sh
```

Same script — it rebuilds the image, pushes, and SAM updates the function.

### Monitor

```bash
# View recent logs
aws logs tail /aws/lambda/riff-journal-digest-WeeklyDigestFunction --follow

# Check next scheduled run
aws events list-rules --name-prefix riff-journal
```

---

## Part 3: Cloudflare Worker (API Proxy)

### Deploy

```bash
cd worker/
npm install

# Set secrets (one-time, or when they change)
wrangler secret put AUTH_PASSWORD
wrangler secret put AWS_ACCESS_KEY_ID
wrangler secret put AWS_SECRET_ACCESS_KEY

# Deploy
wrangler deploy
```

This deploys to `riff-journal-api.<your-subdomain>.workers.dev`.

### Verify

```bash
# Should return 401 (not authenticated)
curl https://riff-journal-api.<your-subdomain>.workers.dev/api/metadata

# Authenticate
curl -X POST https://riff-journal-api.<your-subdomain>.workers.dev/api/auth \
  -H 'Content-Type: application/json' \
  -d '{"password":"your-password"}'
# → Should return {"ok":true} with a Set-Cookie header
```

### Custom domain (optional)

In the Cloudflare dashboard:
1. Go to Workers & Pages → `riff-journal-api`
2. Settings → Triggers → Custom Domains
3. Add your domain (e.g., `api.riffs.yourdomain.com`)

---

## Part 4: Web App (Cloudflare Pages)

### Build

```bash
cd web/
npm run build
```

This creates a `dist/` folder with the static site.

### Deploy

```bash
cd web/

# First time: creates the Pages project
npx wrangler pages deploy dist/ --project-name my-riffs

# Subsequent deploys
npx wrangler pages deploy dist/
```

### Connect the Worker to Pages

The web app makes API calls to `/api/*`, which need to be routed to your Worker. Two options:

**Option A: Custom domain with routing (recommended)**

1. Add a custom domain to your Pages project (e.g., `riffs.yourdomain.com`)
2. Add the same custom domain to your Worker for the `/api/*` route
3. In Cloudflare dashboard → your domain → Workers Routes:
   ```
   riffs.yourdomain.com/api/*  →  riff-journal-api
   ```

**Option B: Pages Functions proxy**

Create `web/functions/api/[[path]].ts`:
```typescript
export const onRequest: PagesFunction = async (context) => {
  const url = new URL(context.request.url);
  url.hostname = 'riff-journal-api.<your-subdomain>.workers.dev';
  return fetch(new Request(url.toString(), context.request));
};
```

Then redeploy:
```bash
npx wrangler pages deploy dist/
```

### Custom domain

1. Cloudflare dashboard → Pages → `my-riffs`
2. Custom domains → Add
3. Enter your domain (e.g., `riffs.yourdomain.com`)

---

## Deployment Order

For a fresh deploy, follow this order:

```
1. S3 bucket + SES verification     (SETUP-INFRA.md)
2. Cloudflare Worker secrets         (SETUP-INFRA.md)
3. Worker deploy                     (Part 3 above)
4. Web app deploy                    (Part 4 above)
5. Lambda deploy                     (Part 2 above)
6. Mobile app .env + build           (Part 1 above)
```

The Worker and web app should go up first so you can verify the auth flow in a browser before installing the mobile app.

---

## Updating After Changes

| Changed              | What to run                              |
|----------------------|------------------------------------------|
| Mobile app code      | `cd app && eas build --platform android --profile preview` |
| Lambda code          | `cd lambda && ./deploy.sh`               |
| Worker code          | `cd worker && wrangler deploy`           |
| Web app code         | `cd web && npm run build && npx wrangler pages deploy dist/` |
| Worker secrets       | `cd worker && wrangler secret put <NAME>` |
| Lambda env vars      | Redeploy with `./deploy.sh`             |
