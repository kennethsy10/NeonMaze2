// ─────────────────────────────────────────────────────────────
// NEON MAZE — client-side account registry ("Neon-Net").
// Accounts persist in localStorage; sessions persist per "remember me"
// (localStorage) or tab-only (sessionStorage). Per-account progress
// rides along inside each account record.
// ─────────────────────────────────────────────────────────────
import { DEFAULT_SAVE, sanitizeSave, type SaveData } from './save';
import type { HeroId } from './data';

export interface Account {
  id: string;
  callsign: string;
  email: string;
  passHash: string;
  salt: string;
  createdAt: number;
  save: SaveData;
}

const ACCOUNTS_KEY = 'neon-maze-accounts-v1';
const SESSION_KEY = 'neon-maze-session-v1';      // persistent (remember me)
const SESSION_TAB_KEY = 'neon-maze-session-tab'; // tab-only

/* ── password hashing (client-side demo grade — djb2 + salt) ── */
const hashPass = (salt: string, pass: string): string => {
  const input = `${salt}::${pass}::neon-maze`;
  let h1 = 0xdeadbeef, h2 = 0x41c6ce57;
  for (let i = 0; i < input.length; i++) {
    const ch = input.charCodeAt(i);
    h1 = Math.imul(h1 ^ ch, 2654435761);
    h2 = Math.imul(h2 ^ ch, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return (h2 >>> 0).toString(16).padStart(8, '0') + (h1 >>> 0).toString(16).padStart(8, '0');
};
const randomSalt = () => (Date.now().toString(36) + Math.random().toString(36).slice(2) + Math.random().toString(36).slice(2)).slice(0, 18);
const makeId = () => 'run_' + Math.random().toString(36).slice(2, 10) + Date.now().toString(36);

/* ── storage helpers ── */
export function loadAccounts(): Account[] {
  try {
    const raw = localStorage.getItem(ACCOUNTS_KEY);
    if (!raw) return [];
    const arr = JSON.parse(raw) as Partial<Account>[];
    if (!Array.isArray(arr)) return [];
    return arr
      .filter(a => a && typeof a.callsign === 'string' && typeof a.passHash === 'string')
      .map(a => ({
        id: a.id ?? makeId(),
        callsign: a.callsign!,
        email: a.email ?? '',
        passHash: a.passHash!,
        salt: a.salt ?? 'neon',
        createdAt: a.createdAt ?? Date.now(),
        save: sanitizeSave(a.save),
      }));
  } catch {
    return [];
  }
}
export function persistAccounts(accounts: Account[]) {
  try {
    localStorage.setItem(ACCOUNTS_KEY, JSON.stringify(accounts));
    return true;
  } catch {
    return false;
  }
}
export function persistAccountSave(accountId: string, save: SaveData, fallback: Account[]) {
  // Re-read the registry so another account's score is never overwritten by a stale tab.
  const stored = loadAccounts();
  const registry = stored.some(a => a.id === accountId) ? stored : fallback;
  const accounts = registry.map(a => a.id === accountId ? { ...a, save } : a);
  return { accounts, ok: accounts.some(a => a.id === accountId) && persistAccounts(accounts) };
}

/* ── registration ── */
export type AuthResult = { ok: true; account: Account } | { ok: false; error: string; field?: 'callsign' | 'email' | 'password' };

export const CALLSIGN_RE = /^[A-Za-z0-9_\-]{3,16}$/;
export const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

export function registerAccount(callsignRaw: string, emailRaw: string, password: string, starter: HeroId = DEFAULT_SAVE.heroId): AuthResult {
  const callsign = callsignRaw.trim();
  const email = emailRaw.trim().toLowerCase();
  if (!CALLSIGN_RE.test(callsign)) return { ok: false, error: 'Callsign must be 3–16 chars: letters, numbers, dash or underscore.', field: 'callsign' };
  if (!EMAIL_RE.test(email)) return { ok: false, error: 'Enter a valid email address (runner@domain.tld).', field: 'email' };
  if (password.length < 6) return { ok: false, error: 'Passphrase must be at least 6 characters.', field: 'password' };

  const accounts = loadAccounts();
  const dupeCall = accounts.find(a => a.callsign.toLowerCase() === callsign.toLowerCase());
  if (dupeCall) return { ok: false, error: 'Callsign already registered in the Neon-Net.', field: 'callsign' };
  const dupeEmail = accounts.find(a => a.email.toLowerCase() === email);
  if (dupeEmail) return { ok: false, error: 'Email already linked to a Runner ID.', field: 'email' };

  const salt = randomSalt();
  const account: Account = {
    id: makeId(),
    callsign,
    email,
    salt,
    passHash: hashPass(salt, password),
    createdAt: Date.now(),
    save: sanitizeSave({ ...DEFAULT_SAVE, heroId: DEFAULT_SAVE.ownedHeroes.includes(starter) ? starter : DEFAULT_SAVE.heroId, savedAt: Date.now() }),
  };
  if (!persistAccounts([...accounts, account])) {
    return { ok: false, error: 'Browser storage is unavailable. Enable site storage to save your Runner ID.' };
  }
  return { ok: true, account };
}

/* ── login ── */
export function loginAccount(identifierRaw: string, password: string): AuthResult {
  const identifier = identifierRaw.trim().toLowerCase();
  if (!identifier || !password) return { ok: false, error: 'Enter your credentials, Runner.' };
  const account = loadAccounts().find(a =>
    a.callsign.toLowerCase() === identifier || a.email.toLowerCase() === identifier,
  );
  if (!account) return { ok: false, error: 'No Runner ID matches that identifier.' };
  if (hashPass(account.salt, password) !== account.passHash) {
    return { ok: false, error: 'Passphrase rejected — access denied by Neon-Net.' };
  }
  return { ok: true, account };
}

/* ── session ── */
export function getSessionAccountId(): string | null {
  try {
    return localStorage.getItem(SESSION_KEY) ?? sessionStorage.getItem(SESSION_TAB_KEY);
  } catch {
    return null;
  }
}
export function setSession(accountId: string, remember: boolean) {
  try {
    if (remember) {
      localStorage.setItem(SESSION_KEY, accountId);
      sessionStorage.removeItem(SESSION_TAB_KEY);
    } else {
      sessionStorage.setItem(SESSION_TAB_KEY, accountId);
      localStorage.removeItem(SESSION_KEY);
    }
  } catch {
    /* storage unavailable */
  }
}
export function clearSession() {
  try {
    localStorage.removeItem(SESSION_KEY);
    sessionStorage.removeItem(SESSION_TAB_KEY);
  } catch {
    /* ignore */
  }
}
