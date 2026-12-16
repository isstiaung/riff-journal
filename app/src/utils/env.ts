// Development only: a journal to connect to without typing it in, from app/.env. Release builds
// (npm run build) blank these, so the APK holds no address or password; the person enters theirs
// on the phone (services/connection.ts).
export const DEV_API_URL = (process.env.EXPO_PUBLIC_API_URL ?? '').replace(/\/+$/, '');
export const DEV_API_PASSWORD = process.env.EXPO_PUBLIC_API_PASSWORD ?? '';
