#!/bin/bash
set -e

# Weekly riff digest stitcher
# Downloads this week's riffs from S3, concatenates them with 1s silence gaps
#
# Usage:
#   ./stitch-weekly.sh                  # uses default profile and bucket
#   ./stitch-weekly.sh --days 14        # last 14 days instead of 7
#   ./stitch-weekly.sh --profile myprof # use a specific AWS profile

AWS_PROFILE="${AWS_PROFILE:-riffs}"
S3_BUCKET="my-riff-journal"
DAYS=7
OUTPUT_DIR="./digests"

# Parse args
while [[ $# -gt 0 ]]; do
  case $1 in
    --profile) AWS_PROFILE="$2"; shift 2 ;;
    --days) DAYS="$2"; shift 2 ;;
    --bucket) S3_BUCKET="$2"; shift 2 ;;
    *) echo "Unknown arg: $1"; exit 1 ;;
  esac
done

TMPDIR=$(mktemp -d)
trap "rm -rf $TMPDIR" EXIT

echo "==> Fetching metadata from s3://$S3_BUCKET/metadata.json"
aws s3 cp "s3://$S3_BUCKET/metadata.json" "$TMPDIR/metadata.json" --profile "$AWS_PROFILE" 2>/dev/null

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
  aws s3 cp "s3://$S3_BUCKET/$s3key" "$RIFF_DIR/$filename" --profile "$AWS_PROFILE" 2>/dev/null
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
  aws s3 cp "$OUTPUT_FILE" "s3://$S3_BUCKET/$DIGEST_KEY" --profile "$AWS_PROFILE"

  # Update metadata with digest entry
  node -e "
    const fs = require('fs');
    const meta = require('$TMPDIR/metadata.json');
    if (!meta.digests) meta.digests = [];
    meta.digests.push({
      weekOf: '$TODAY',
      s3Key: '$DIGEST_KEY',
      riffCount: $COUNT,
      totalDurationSeconds: $DURATION,
      createdAt: new Date().toISOString()
    });
    fs.writeFileSync('$TMPDIR/metadata.json', JSON.stringify(meta, null, 2));
  "
  aws s3 cp "$TMPDIR/metadata.json" "s3://$S3_BUCKET/metadata.json" --profile "$AWS_PROFILE"
  echo "==> Uploaded to s3://$S3_BUCKET/$DIGEST_KEY and updated metadata"
fi
