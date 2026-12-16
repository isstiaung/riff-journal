#!/bin/bash
set -e

# Weekly riff digest stitcher
# Downloads this week's riffs from S3, concatenates them with 1s silence gaps
#
# Usage:
#   ./stitch-weekly.sh                  # bucket and profile from stitch-weekly.env or the shell
#   ./stitch-weekly.sh --days 14        # last 14 days instead of 7
#   ./stitch-weekly.sh --profile myprof # use a specific AWS profile
#   ./stitch-weekly.sh --bucket my-riffs
#
# Your settings: S3_BUCKET (required) and AWS_PROFILE (optional, else the AWS CLI's default),
# from the shell or from stitch-weekly.env next to this script (gitignored), for example:
#   S3_BUCKET=my-riff-journal
#   AWS_PROFILE=riffs

HERE="$(cd "$(dirname "$0")" && pwd)"
if [[ -f "$HERE/stitch-weekly.env" ]]; then
  set -a; source "$HERE/stitch-weekly.env"; set +a
fi
S3_BUCKET="${S3_BUCKET:-}"
DAYS=7
OUTPUT_DIR="./digests"

# Parse args
while [[ $# -gt 0 ]]; do
  case $1 in
    --profile) export AWS_PROFILE="$2"; shift 2 ;;
    --days) DAYS="$2"; shift 2 ;;
    --bucket) S3_BUCKET="$2"; shift 2 ;;
    *) echo "Unknown arg: $1"; exit 1 ;;
  esac
done

if [[ -z "$S3_BUCKET" ]]; then
  echo "Set S3_BUCKET (in stitch-weekly.env or the shell) or pass --bucket <name>"; exit 1
fi
# The AWS CLI reads AWS_PROFILE itself.

TMPDIR=$(mktemp -d)
trap "rm -rf $TMPDIR" EXIT

echo "==> Fetching metadata from s3://$S3_BUCKET/metadata.json"
aws s3 cp "s3://$S3_BUCKET/metadata.json" "$TMPDIR/metadata.json" 2>/dev/null

# Get riff filenames from the last N days
CUTOFF=$(date -v-${DAYS}d +%Y-%m-%dT00:00:00 2>/dev/null || date -d "$DAYS days ago" +%Y-%m-%dT00:00:00)
echo "==> Finding riffs since $CUTOFF ($DAYS days)"

RIFF_FILES=$(node -e "
  const meta = require('$TMPDIR/metadata.json');
  const cutoff = new Date('$CUTOFF');
  const riffs = meta.riffs.filter(r => new Date(r.recordedAt) >= cutoff);
  riffs.sort((a, b) => new Date(a.recordedAt) - new Date(b.recordedAt));
  riffs.forEach(r => console.log(r.filename + '|' + r.s3Key + '|' + r.recordedAt));
")

if [ -z "$RIFF_FILES" ]; then
  echo "No riffs found in the last $DAYS days."
  exit 0
fi

COUNT=$(echo "$RIFF_FILES" | wc -l | tr -d ' ')
echo "==> Found $COUNT riffs"

# Download each riff
RIFF_DIR="$TMPDIR/riffs"
mkdir -p "$RIFF_DIR"

echo "$RIFF_FILES" | while IFS='|' read -r filename s3key recorded; do
  echo "    Downloading: $filename ($recorded)"
  aws s3 cp "s3://$S3_BUCKET/$s3key" "$RIFF_DIR/$filename" 2>/dev/null
done

# Generate 1 second of silence
SILENCE="$TMPDIR/silence.m4a"
ffmpeg -y -f lavfi -i anullsrc=r=44100:cl=mono -t 1 -c:a aac "$SILENCE" 2>/dev/null

# Build concat list
CONCAT_FILE="$TMPDIR/concat.txt"
FIRST=true
for f in $(ls "$RIFF_DIR"/*.m4a | sort); do
  if [ "$FIRST" = true ]; then
    FIRST=false
  else
    echo "file '$SILENCE'" >> "$CONCAT_FILE"
  fi
  echo "file '$f'" >> "$CONCAT_FILE"
done

# Stitch
TODAY=$(date +%Y-%m-%d)
mkdir -p "$OUTPUT_DIR"
OUTPUT_FILE="$OUTPUT_DIR/week-$TODAY.m4a"

echo "==> Stitching $COUNT riffs..."
ffmpeg -y -f concat -safe 0 -i "$CONCAT_FILE" -c:a aac -b:a 128k "$OUTPUT_FILE" 2>/dev/null

DURATION=$(ffprobe -v quiet -show_entries format=duration -of csv=p=0 "$OUTPUT_FILE" | cut -d. -f1)
echo "==> Done! Created $OUTPUT_FILE (${DURATION}s, $COUNT riffs)"

# Optionally upload to S3
read -p "Upload digest to S3? [y/N] " -n 1 -r
echo
if [[ $REPLY =~ ^[Yy]$ ]]; then
  DIGEST_KEY="digests/week-$TODAY.m4a"
  aws s3 cp "$OUTPUT_FILE" "s3://$S3_BUCKET/$DIGEST_KEY"

  # Add the digest entry to the *current* metadata.json, not the copy downloaded at the start.
  # The conditional write (--if-match) fails if anything changed since we read it, e.g. a riff
  # saved from the phone while this script was waiting, and we retry on the fresh copy.
  LATEST="$TMPDIR/latest-metadata.json"
  UPDATED=false
  for attempt in 1 2 3 4 5; do
    ETAG=$(aws s3api get-object --bucket "$S3_BUCKET" --key metadata.json "$LATEST" \
      --query ETag --output text)

    META_FILE="$LATEST" DIGEST_KEY="$DIGEST_KEY" WEEK_OF="$TODAY" RIFF_COUNT="$COUNT" DURATION="$DURATION" node -e '
      const fs = require("fs");
      const env = process.env;
      const meta = JSON.parse(fs.readFileSync(env.META_FILE, "utf8"));
      // Re-running on the same day replaces that day'"'"'s entry instead of duplicating it.
      meta.digests = (meta.digests || []).filter((d) => d.s3Key !== env.DIGEST_KEY);
      meta.digests.push({
        weekOf: env.WEEK_OF,
        s3Key: env.DIGEST_KEY,
        riffCount: Number(env.RIFF_COUNT),
        totalDurationSeconds: Number(env.DURATION),
        createdAt: new Date().toISOString(),
      });
      fs.writeFileSync(env.META_FILE, JSON.stringify(meta, null, 2));
    '

    if aws s3api put-object --bucket "$S3_BUCKET" --key metadata.json --body "$LATEST" \
      --content-type application/json --if-match "$ETAG" \
      > /dev/null 2> "$TMPDIR/put-error.txt"; then
      UPDATED=true
      break
    fi
    if grep -q "PreconditionFailed\|ConditionalRequestConflict" "$TMPDIR/put-error.txt"; then
      echo "    metadata.json changed while updating, retrying ($attempt/5)..."
      continue
    fi
    cat "$TMPDIR/put-error.txt"
    if grep -q "Unknown options.*--if-match" "$TMPDIR/put-error.txt"; then
      echo "!! Your AWS CLI is too old for conditional writes (--if-match). Update it (brew upgrade awscli) and re-run."
    fi
    echo "!! The digest audio is uploaded, but metadata.json was not updated. Re-run the script to add the entry."
    exit 1
  done

  if [ "$UPDATED" != true ]; then
    echo "!! Uploaded the digest audio, but metadata.json kept changing. Re-run the script to add the entry."
    exit 1
  fi
  echo "==> Uploaded to s3://$S3_BUCKET/$DIGEST_KEY and updated metadata"
fi
