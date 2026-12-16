// The journal this phone talks to: its API address and password. Entered once on the phone and
// kept in the Android Keystore (expo-secure-store), so the APK itself holds nothing private and
// one public release works for everyone. Development builds fall back to app/.env.
import * as SecureStore from 'expo-secure-store';
import { DEV_API_PASSWORD, DEV_API_URL } from '../utils/env';

export interface Connection {
  url: string;
  password: string;
}

const URL_KEY = 'journalUrl';
const PASSWORD_KEY = 'journalPassword';

let current: Connection | null = null;
const listeners = new Set<() => void>();

export function getConnection(): Connection | null {
  return current;
}

/** Called after connecting or disconnecting. Returns the unsubscribe function. */
export function onConnectionChange(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

function notify() {
  listeners.forEach((l) => l());
}

/** Reads the saved connection at launch. */
export async function loadConnection(): Promise<Connection | null> {
  try {
    const [url, password] = await Promise.all([SecureStore.getItemAsync(URL_KEY), SecureStore.getItemAsync(PASSWORD_KEY)]);
    if (url && password) {
      current = { url, password };
      return current;
    }
  } catch (err) {
    console.warn('[connection] could not read the saved journal:', err);
  }
  current = __DEV__ && DEV_API_URL && DEV_API_PASSWORD ? { url: DEV_API_URL, password: DEV_API_PASSWORD } : null;
  return current;
}

export async function saveConnection(connection: Connection): Promise<void> {
  await SecureStore.setItemAsync(URL_KEY, connection.url);
  await SecureStore.setItemAsync(PASSWORD_KEY, connection.password);
  current = connection;
  notify();
}

export async function clearConnection(): Promise<void> {
  await Promise.all([SecureStore.deleteItemAsync(URL_KEY), SecureStore.deleteItemAsync(PASSWORD_KEY)]);
  current = null;
  notify();
}
