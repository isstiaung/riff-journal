// Which journal the app talks to: an API address and its password, entered on the phone on first
// launch (the public APK has none built in) and changeable from Settings. Pure, so it's tested.
//
//   loading ──LOADED(url)──▶ connected
//      │                       │ DISCONNECT
//      └──LOADED(null)──▶ setup ◀┘     setup: SUBMIT → checking → SUCCEEDED → connected
//                                                         └→ FAILED(problem) → setup with the problem

export type ConnectProblem = 'invalid-address' | 'unreachable' | 'wrong-password' | 'not-a-journal';

export type ConnectState =
  | { kind: 'loading' }
  | { kind: 'setup'; checking: boolean; problem: ConnectProblem | null }
  | { kind: 'connected'; url: string };

export type ConnectEvent =
  | { type: 'LOADED'; url: string | null }
  | { type: 'SUBMIT' }
  | { type: 'FAILED'; problem: ConnectProblem }
  | { type: 'SUCCEEDED'; url: string }
  /** The person changed a field: the old problem no longer applies. */
  | { type: 'EDIT' }
  | { type: 'DISCONNECT' };

export const initialConnectState: ConnectState = { kind: 'loading' };

const SETUP: ConnectState = { kind: 'setup', checking: false, problem: null };

export function connectReducer(state: ConnectState, event: ConnectEvent): ConnectState {
  switch (event.type) {
    case 'LOADED':
      if (state.kind !== 'loading') return state;
      return event.url ? { kind: 'connected', url: event.url } : SETUP;
    case 'SUBMIT':
      if (state.kind !== 'setup' || state.checking) return state;
      return { kind: 'setup', checking: true, problem: null };
    case 'FAILED':
      if (state.kind !== 'setup' || !state.checking) return state;
      return { kind: 'setup', checking: false, problem: event.problem };
    case 'SUCCEEDED':
      if (state.kind !== 'setup' || !state.checking) return state;
      return { kind: 'connected', url: event.url };
    case 'EDIT':
      if (state.kind !== 'setup' || state.checking || state.problem === null) return state;
      return SETUP;
    case 'DISCONNECT':
      return state.kind === 'connected' ? SETUP : state;
  }
}

export function describeConnectProblem(problem: ConnectProblem): string {
  switch (problem) {
    case 'invalid-address':
      return 'Enter the full address, like https://my-riffs.pages.dev';
    case 'unreachable':
      return "Couldn't reach that address. Check it, and that you're online.";
    case 'wrong-password':
      return "That password didn't work.";
    case 'not-a-journal':
      return "That address answered, but it isn't a Riff Journal.";
  }
}

const LOCAL_HOST = /^(localhost|127\.0\.0\.1|10\.0\.2\.2)(:\d+)?$/i;

/**
 * Tidies what was typed into an API base URL: adds https:// when there's no scheme, drops
 * trailing slashes. Returns null for anything that isn't a plain web address. Plain http is only
 * accepted for local test servers, because the password travels with every sign-in.
 */
export function normalizeJournalAddress(input: string): string | null {
  let value = input.trim();
  if (!value) return null;
  if (!/^[a-z][a-z0-9+.-]*:\/\//i.test(value)) value = `https://${value}`;
  const match = /^(https?):\/\/([^\s/?#@]+)(\/[^\s?#]*)?$/i.exec(value);
  if (!match) return null;
  const [, scheme, host, path = ''] = match;
  if (!/^[a-z0-9.-]+(:\d+)?$/i.test(host) || (!host.includes('.') && !LOCAL_HOST.test(host))) return null;
  if (scheme.toLowerCase() === 'http' && !LOCAL_HOST.test(host)) return null;
  return `${scheme.toLowerCase()}://${host.toLowerCase()}${path.replace(/\/+$/, '')}`;
}

/** "https://my-riffs.pages.dev" → "my-riffs.pages.dev", for showing which journal this is. */
export function journalHost(url: string): string {
  return url.replace(/^https?:\/\//i, '');
}
