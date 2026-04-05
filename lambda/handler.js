const {
  S3Client,
  GetObjectCommand,
  PutObjectCommand,
  ListObjectsV2Command,
} = require('@aws-sdk/client-s3');
const { getSignedUrl } = require('@aws-sdk/s3-request-presigner');
const { SESClient, SendEmailCommand } = require('@aws-sdk/client-ses');
const { execSync } = require('child_process');
const fs = require('fs');
const path = require('path');

const s3 = new S3Client({ region: process.env.AWS_REGION || 'ap-south-1' });
const ses = new SESClient({ region: process.env.AWS_REGION || 'ap-south-1' });

const BUCKET = process.env.S3_BUCKET_NAME || 'riff-journal';
const SENDER = process.env.SES_SENDER_EMAIL;
const RECIPIENT = process.env.SES_RECIPIENT_EMAIL;

exports.handler = async (event) => {
  console.log('Starting weekly digest generation...');

  // 1. Fetch metadata
  const metadataRes = await s3.send(
    new GetObjectCommand({ Bucket: BUCKET, Key: 'metadata.json' })
  );
  const metadataStr = await metadataRes.Body.transformToString();
  const metadata = JSON.parse(metadataStr);

  // 2. Filter riffs from past 7 days
  const now = new Date();
  const weekAgo = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000);
  const weekRiffs = metadata.riffs.filter(
    (r) => new Date(r.recordedAt) >= weekAgo
  );

  if (weekRiffs.length === 0) {
    console.log('No riffs this week, skipping digest.');
    return { statusCode: 200, body: 'No riffs this week' };
  }

  console.log(`Found ${weekRiffs.length} riffs from this week`);

  // 3. Download audio files to /tmp
  const tmpDir = '/tmp/riffs';
  if (!fs.existsSync(tmpDir)) fs.mkdirSync(tmpDir, { recursive: true });

  const filePaths = [];
  for (const riff of weekRiffs) {
    const localPath = path.join(tmpDir, riff.filename);
    const res = await s3.send(
      new GetObjectCommand({ Bucket: BUCKET, Key: riff.s3Key })
    );
    const chunks = [];
    for await (const chunk of res.Body) {
      chunks.push(chunk);
    }
    fs.writeFileSync(localPath, Buffer.concat(chunks));
    filePaths.push(localPath);
    console.log(`Downloaded: ${riff.filename}`);
  }

  // 4. Create ffmpeg concat file
  const concatFile = '/tmp/concat.txt';
  const silenceFile = '/tmp/silence.m4a';

  // Generate 1 second of silence
  execSync(
    `ffmpeg -y -f lavfi -i anullsrc=r=44100:cl=mono -t 1 -c:a aac ${silenceFile}`
  );

  const concatLines = [];
  for (let i = 0; i < filePaths.length; i++) {
    concatLines.push(`file '${filePaths[i]}'`);
    if (i < filePaths.length - 1) {
      concatLines.push(`file '${silenceFile}'`);
    }
  }
  fs.writeFileSync(concatFile, concatLines.join('\n'));

  // 5. Concatenate with ffmpeg
  const outputFile = '/tmp/digest.m4a';
  execSync(
    `ffmpeg -y -f concat -safe 0 -i ${concatFile} -c:a aac -b:a 128k ${outputFile}`
  );

  // 6. Upload digest to S3
  const weekDate = now.toISOString().split('T')[0];
  const digestKey = `digests/week-${weekDate}.m4a`;
  const digestBuffer = fs.readFileSync(outputFile);

  await s3.send(
    new PutObjectCommand({
      Bucket: BUCKET,
      Key: digestKey,
      Body: digestBuffer,
      ContentType: 'audio/mp4',
    })
  );

  console.log(`Uploaded digest: ${digestKey}`);

  // 7. Generate presigned URL for email
  const presignedUrl = await getSignedUrl(
    s3,
    new GetObjectCommand({ Bucket: BUCKET, Key: digestKey }),
    { expiresIn: 7 * 24 * 60 * 60 } // 7 days
  );

  // Calculate stats
  const totalSeconds = weekRiffs.reduce((sum, r) => sum + r.durationSeconds, 0);
  const totalMinutes = (totalSeconds / 60).toFixed(1);
  const weekStart = weekAgo.toISOString().split('T')[0];
  const weekEnd = weekDate;

  // 8. Send email via SES
  if (SENDER && RECIPIENT) {
    await ses.send(
      new SendEmailCommand({
        Source: SENDER,
        Destination: { ToAddresses: [RECIPIENT] },
        Message: {
          Subject: {
            Data: `Your Week in Riffs — ${weekStart} to ${weekEnd}`,
          },
          Body: {
            Html: {
              Data: `
                <h2>🎸 Your Week in Riffs</h2>
                <p><strong>${weekStart}</strong> to <strong>${weekEnd}</strong></p>
                <hr />
                <ul>
                  <li><strong>${weekRiffs.length}</strong> riffs recorded</li>
                  <li><strong>${totalMinutes}</strong> minutes practiced</li>
                  <li>Current streak: <strong>${metadata.streaks.currentStreak}</strong> days</li>
                </ul>
                <p><a href="${presignedUrl}">🎧 Listen to this week's digest</a></p>
                <p><em>Link expires in 7 days.</em></p>
              `,
            },
          },
        },
      })
    );
    console.log('Email sent!');
  }

  // 9. Update metadata with digest reference
  if (!metadata.digests) metadata.digests = [];
  metadata.digests.push({
    weekOf: weekDate,
    s3Key: digestKey,
    riffCount: weekRiffs.length,
    totalDurationSeconds: totalSeconds,
    createdAt: now.toISOString(),
  });

  await s3.send(
    new PutObjectCommand({
      Bucket: BUCKET,
      Key: 'metadata.json',
      Body: JSON.stringify(metadata, null, 2),
      ContentType: 'application/json',
    })
  );

  // Cleanup
  fs.rmSync(tmpDir, { recursive: true, force: true });
  fs.unlinkSync(concatFile);
  fs.unlinkSync(silenceFile);
  fs.unlinkSync(outputFile);

  return {
    statusCode: 200,
    body: JSON.stringify({
      message: 'Digest created',
      riffCount: weekRiffs.length,
      digestKey,
    }),
  };
};
