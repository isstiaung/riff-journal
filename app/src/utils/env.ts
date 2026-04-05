// Environment variables loaded from .env
// In production, these come from EAS secrets or app config
export const AWS_ACCESS_KEY_ID = process.env.EXPO_PUBLIC_AWS_ACCESS_KEY_ID ?? '';
export const AWS_SECRET_ACCESS_KEY = process.env.EXPO_PUBLIC_AWS_SECRET_ACCESS_KEY ?? '';
export const AWS_REGION = process.env.EXPO_PUBLIC_AWS_REGION ?? 'ap-south-1';
export const S3_BUCKET_NAME = process.env.EXPO_PUBLIC_S3_BUCKET_NAME ?? 'riff-journal';
export const SES_SENDER_EMAIL = process.env.EXPO_PUBLIC_SES_SENDER_EMAIL ?? '';
export const SES_RECIPIENT_EMAIL = process.env.EXPO_PUBLIC_SES_RECIPIENT_EMAIL ?? '';
