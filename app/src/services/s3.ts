import {
  S3Client,
  PutObjectCommand,
  GetObjectCommand,
} from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';
import { File } from 'expo-file-system';
import {
  AWS_ACCESS_KEY_ID,
  AWS_SECRET_ACCESS_KEY,
  AWS_REGION,
  S3_BUCKET_NAME,
} from '../utils/env';

let s3Client: S3Client | null = null;

function getClient(): S3Client {
  if (!s3Client) {
    s3Client = new S3Client({
      region: AWS_REGION,
      credentials: {
        accessKeyId: AWS_ACCESS_KEY_ID,
        secretAccessKey: AWS_SECRET_ACCESS_KEY,
      },
    });
  }
  return s3Client;
}

export async function uploadFile(
  localUri: string,
  s3Key: string,
  contentType: string = 'audio/mp4'
): Promise<void> {
  const file = new File(localUri);
  const arrayBuffer = await file.arrayBuffer();
  const buffer = new Uint8Array(arrayBuffer);

  await getClient().send(
    new PutObjectCommand({
      Bucket: S3_BUCKET_NAME,
      Key: s3Key,
      Body: buffer,
      ContentType: contentType,
    })
  );
}

export async function uploadJson(
  s3Key: string,
  data: unknown
): Promise<void> {
  const body = JSON.stringify(data, null, 2);
  await getClient().send(
    new PutObjectCommand({
      Bucket: S3_BUCKET_NAME,
      Key: s3Key,
      Body: body,
      ContentType: 'application/json',
    })
  );
}

export async function downloadJson<T>(s3Key: string): Promise<T | null> {
  try {
    const response = await getClient().send(
      new GetObjectCommand({
        Bucket: S3_BUCKET_NAME,
        Key: s3Key,
      })
    );
    const bodyString = await response.Body?.transformToString();
    if (!bodyString) return null;
    return JSON.parse(bodyString) as T;
  } catch (error: any) {
    if (error.name === 'NoSuchKey' || error.$metadata?.httpStatusCode === 404) {
      return null;
    }
    throw error;
  }
}

export async function getPresignedUrl(s3Key: string): Promise<string> {
  const command = new GetObjectCommand({
    Bucket: S3_BUCKET_NAME,
    Key: s3Key,
  });
  return getSignedUrl(getClient(), command, { expiresIn: 3600 });
}

export async function checkConnection(): Promise<boolean> {
  try {
    await getClient().send(
      new GetObjectCommand({
        Bucket: S3_BUCKET_NAME,
        Key: 'connection-test',
      })
    );
    return true;
  } catch (error: any) {
    if (error.name === 'NoSuchKey' || error.$metadata?.httpStatusCode === 404) {
      return true; // Bucket accessible, key just doesn't exist
    }
    return false;
  }
}
