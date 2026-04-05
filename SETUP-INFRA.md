# Infrastructure Setup

Everything you need to provision before running or deploying Riff Journal. Do these once.

---

## 1. AWS Account & CLI

You need an AWS account with the CLI configured locally.

```bash
# Install AWS CLI (macOS)
brew install awscli

# Configure with your credentials
aws configure
# → AWS Access Key ID: <your-key>
# → AWS Secret Access Key: <your-secret>
# → Default region: ap-south-1
# → Default output format: json
```

Verify it works:
```bash
aws sts get-caller-identity
```

---

## 2. S3 Bucket

Create the bucket that stores all riff audio files and metadata.

```bash
aws s3 mb s3://riff-journal --region ap-south-1
```

No special configuration needed — default settings are fine. The bucket is private, accessed only by the app (via credentials) and the Worker (via presigned URLs).

---

## 3. SES (Simple Email Service)

Required for the weekly digest email. Both sender and recipient need to be verified (since you're the only user, it's the same email).

```bash
# Verify your email address
aws ses verify-email-identity --email-address you@example.com --region ap-south-1
```

You'll get a verification email — click the link. That's it. Sandbox mode is sufficient for single-user use, no need to request production access.

---

## 4. IAM User for the Mobile App

The Expo app talks directly to S3 using credentials stored in `.env`. Create a dedicated IAM user with minimal permissions.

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
        "arn:aws:s3:::riff-journal",
        "arn:aws:s3:::riff-journal/*"
      ]
    }
  ]
}
```

### Create the user

```bash
# Create user
aws iam create-user --user-name riff-journal-app

# Attach policy
aws iam put-user-policy \
  --user-name riff-journal-app \
  --policy-name RiffJournalS3Access \
  --policy-document file://riff-journal-policy.json

# Create access keys (save the output!)
aws iam create-access-key --user-name riff-journal-app
```

Save the `AccessKeyId` and `SecretAccessKey` — you'll need them for the app's `.env` and the Cloudflare Worker secrets.

---

## 5. Docker

Required for building the Lambda digest function.

```bash
# Install Docker (macOS)
brew install --cask docker

# Verify
docker --version
```

Make sure Docker Desktop is running before deploying the Lambda.

---

## 6. AWS SAM CLI

Required for deploying the Lambda function.

```bash
# Install SAM CLI (macOS)
brew install aws-sam-cli

# Verify
sam --version
```

---

## 7. ECR Repository

The Lambda Docker image is stored in ECR. The deploy script creates this automatically, but you can also do it manually:

```bash
aws ecr create-repository \
  --repository-name riff-journal-digest \
  --region ap-south-1
```

---

## 8. Cloudflare Account

Required for the web app and API Worker.

1. Sign up at [cloudflare.com](https://cloudflare.com) (free plan works)
2. Install Wrangler CLI:
   ```bash
   npm install -g wrangler
   ```
3. Login:
   ```bash
   wrangler login
   ```

### Set Worker secrets

These are stored encrypted in Cloudflare, never in code:

```bash
cd worker/

# The password visitors enter to access the web app
wrangler secret put AUTH_PASSWORD
# → Enter the password you want

# Same AWS credentials from step 4
wrangler secret put AWS_ACCESS_KEY_ID
wrangler secret put AWS_SECRET_ACCESS_KEY
```

---

## 9. Expo & EAS (for Android builds)

Required for building the APK.

```bash
# Install EAS CLI
npm install -g eas-cli

# Login to your Expo account (create one at expo.dev if needed)
eas login
```

---

## Summary Checklist

| #  | What                     | Where              | Time  |
|----|--------------------------|--------------------| ------|
| 1  | AWS CLI configured       | Terminal           | 2 min |
| 2  | S3 bucket created        | AWS                | 1 min |
| 3  | SES email verified       | AWS + your inbox   | 2 min |
| 4  | IAM user + keys created  | AWS                | 3 min |
| 5  | Docker installed         | Local machine      | 5 min |
| 6  | SAM CLI installed        | Local machine      | 2 min |
| 7  | ECR repository           | AWS (auto-created) | 0 min |
| 8  | Cloudflare + secrets     | Cloudflare         | 5 min |
| 9  | Expo/EAS CLI             | Local machine      | 2 min |

Total: ~20 minutes for a fresh setup.
