# Infrastructure Setup

Everything you need to provision before running or deploying your own copy of Riff Journal. Do these once.

Throughout, replace `my-riff-journal` with your bucket's name (bucket names are global, so pick
your own), `riffs` with your AWS CLI profile name, and `ap-south-1` with your region.

---

## 1. AWS Account & CLI

You need an AWS account with the CLI configured locally.

```bash
# Install AWS CLI (macOS)
brew install awscli

# Configure with an IAM user's credentials (not your root account's keys)
aws configure --profile riffs
# → AWS Access Key ID: <your-key>
# → AWS Secret Access Key: <your-secret>
# → Default region: ap-south-1
# → Default output format: json
```

Verify it works:
```bash
aws sts get-caller-identity --profile riffs
```

---

## 2. S3 Bucket

Create the bucket that stores all riff audio files and metadata.

```bash
aws s3 mb s3://my-riff-journal --region ap-south-1 --profile riffs
```

No special configuration needed — default settings are fine. The bucket is private, accessed only through the Cloudflare Pages Functions API (which holds the AWS credentials).

---

## 3. IAM User for the API

The Cloudflare Pages Functions talk to S3 using IAM credentials stored as secrets. Create a dedicated IAM user with minimal permissions.

### Create the policy

Save this as `riff-journal-policy.json`:
```json
{
  "Version": "2012-10-17",
  "Statement": [
    {
      "Effect": "Allow",
      "Action": [
        "s3:GetObject",
        "s3:PutObject",
        "s3:ListBucket"
      ],
      "Resource": [
        "arn:aws:s3:::my-riff-journal",
        "arn:aws:s3:::my-riff-journal/*"
      ]
    }
  ]
}
```

### Create the user

```bash
# Create user
aws iam create-user --user-name riff-journal-app --profile riffs

# Attach policy
aws iam put-user-policy \
  --user-name riff-journal-app \
  --policy-name RiffJournalS3Access \
  --policy-document file://riff-journal-policy.json --profile riffs

# Create access keys (save the output!)
aws iam create-access-key --user-name riff-journal-app --profile riffs
```

Save the `AccessKeyId` and `SecretAccessKey` — you'll need them for the Cloudflare Pages secrets.

**Note:** The mobile app does NOT need AWS credentials. It talks to S3 through the API.

---

## 4. Cloudflare Account

Required for the web app and API.

```bash
# Install Wrangler CLI
npm install -g wrangler

# Login
wrangler login
```

### Create the Pages project

Its name is also your journal's address, `<name>.pages.dev`, so pick your own (`my-riffs` below is
only an example). Keep it in `web/.env` (gitignored), where `npm run deploy` reads it:

```bash
npx wrangler pages project create my-riffs --production-branch main
echo "PAGES_PROJECT=my-riffs" > web/.env
```

### Set Pages secrets

These are stored encrypted in Cloudflare, never in code:

```bash
# The shared password for both the web app and mobile app
npx wrangler pages secret put AUTH_PASSWORD --project-name my-riffs

# AWS credentials (only the API needs these, not the mobile app)
npx wrangler pages secret put AWS_ACCESS_KEY_ID --project-name my-riffs
npx wrangler pages secret put AWS_SECRET_ACCESS_KEY --project-name my-riffs

# Your bucket and its region (kept out of wrangler.toml, so the repo holds no personal values)
npx wrangler pages secret put S3_BUCKET_NAME --project-name my-riffs
npx wrangler pages secret put AWS_REGION --project-name my-riffs

# Optional: the journal's timezone, an IANA name such as Europe/London (default Asia/Kolkata).
# Days, streaks and reminders run midnight to midnight in it, on the phone and on the web.
npx wrangler pages secret put TIMEZONE --project-name my-riffs
```

---

## 5. Android build tools and your signing key (only to build the APK yourself)

Installing the published APK needs none of this: open the app and enter your Pages address and
password. To build your own APK you need JDK 17+ and the Android SDK (Android Studio installs
both; set `ANDROID_HOME`), plus a signing key that stays outside the repo:

```bash
mkdir -p ~/.config/riff-journal && chmod 700 ~/.config/riff-journal
keytool -genkeypair -v -storetype PKCS12 -keyalg RSA -keysize 4096 -validity 10000 \
  -keystore ~/.config/riff-journal/release.jks -alias riff-journal
```

Then create `~/.config/riff-journal/keystore.properties` (mode 600) with the full path:

```
storeFile=/Users/<you>/.config/riff-journal/release.jks
storePassword=<the password you chose>
keyAlias=riff-journal
keyPassword=<the same password: PKCS12 uses one>
```

Back both files up somewhere private: an APK signed with a different key can't update an installed
one. (`RIFF_SIGNING=/path/to/keystore.properties` points the build at another location.)

For the weekly digest script, put `S3_BUCKET=my-riff-journal` and `AWS_PROFILE=riffs` in a
`stitch-weekly.env` next to `stitch-weekly.sh` (gitignored).

---

## Summary Checklist

| #  | What                     | Where         | Time  |
|----|--------------------------|---------------|-------|
| 1  | AWS CLI configured       | Terminal      | 2 min |
| 2  | S3 bucket created        | AWS           | 1 min |
| 3  | IAM user + keys created  | AWS           | 3 min |
| 4  | Cloudflare + secrets     | Cloudflare    | 5 min |
| 5  | Build tools + signing key (optional) | Local machine | 10 min |

Total: ~13 minutes for a fresh setup.
