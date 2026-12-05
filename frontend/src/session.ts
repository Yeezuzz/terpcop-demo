import { useSyncExternalStore } from 'react';
import { isLiveDemo } from './api/mode';
import type { Profile, UserId } from './types';

// Demo accounts. The acting user lives in sessionStorage, so each browser tab
// can act as a different person while sharing the same mock data.
export const PROFILES: Profile[] = [
  { id: 'user-sam', name: 'Sam', roleLabel: 'Seller' },
  { id: 'user-alex', name: 'Alex', roleLabel: 'Buyer A' },
  { id: 'user-blake', name: 'Blake', roleLabel: 'Buyer B' },
];

const STORAGE_KEY = 'terpcop-acting-user';
const CHANGE_EVENT = 'terpcop-user-change';
const DEFAULT_USER_ID: UserId = 'user-alex';

const UNKNOWN_PROFILE: Profile = { id: 'unknown', name: 'Unknown user', roleLabel: '' };
const LIVE_KEY = 'terpcop-live-session';

interface LiveSession {
  accessToken: string;
  expiresAt: number;
  profile: Profile;
}

function getLiveSession(): LiveSession | null {
  try {
    const current = JSON.parse(window.sessionStorage.getItem(LIVE_KEY) ?? 'null') as LiveSession | null;
    return current && current.expiresAt > Date.now() && current.accessToken && current.profile?.id
      ? current : null;
  } catch {
    return null;
  }
}

export function getAccessToken(): string | null {
  return isLiveDemo ? getLiveSession()?.accessToken ?? null : null;
}

export async function signInDemo(email: string, password: string): Promise<void> {
  const key = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY;
  const configuredUrl = import.meta.env.VITE_SUPABASE_URL;
  if (!key || !configuredUrl) throw new Error('Configure the local Supabase URL and public key.');
  const url = new URL(configuredUrl);
  if (url.protocol !== 'http:' || !['localhost', '127.0.0.1', '[::1]'].includes(url.hostname)) {
    throw new Error('Live demo sign-in requires a loopback Supabase URL.');
  }
  const response = await fetch(new URL('/auth/v1/token?grant_type=password', url), {
    method: 'POST',
    headers: { apikey: key, 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, password }),
  });
  if (!response.ok) throw new Error(response.status < 500 ? 'Sign-in failed. Check your local demo credentials.' : 'Local Supabase Auth is unavailable.');
  const auth: { access_token: string; expires_in: number } = await response.json();
  const profileResponse = await fetch('/api/me', {
    headers: { Authorization: `Bearer ${auth.access_token}` },
  });
  if (!profileResponse.ok) {
    if (profileResponse.status === 403) throw new Error('This account has no linked marketplace profile.');
    throw new Error('Could not load your marketplace profile.');
  }
  const profile: { id: number; username: string } = await profileResponse.json();
  const next: LiveSession = {
    accessToken: auth.access_token,
    expiresAt: Date.now() + auth.expires_in * 1000,
    profile: { id: String(profile.id), name: profile.username, roleLabel: 'Live demo' },
  };
  window.sessionStorage.setItem(LIVE_KEY, JSON.stringify(next));
  window.dispatchEvent(new Event(CHANGE_EVENT));
}

export function signOutDemo(): void {
  window.sessionStorage.removeItem(LIVE_KEY);
  window.dispatchEvent(new Event(CHANGE_EVENT));
}

export function getProfile(id: UserId): Profile {
  if (isLiveDemo) {
    const current = getLiveSession()?.profile;
    return current?.id === id ? current : { id, name: 'Campus member', roleLabel: '' };
  }
  return PROFILES.find((profile) => profile.id === id) ?? { ...UNKNOWN_PROFILE, id };
}

export function getCurrentUserId(): UserId {
  if (isLiveDemo) return getLiveSession()?.profile.id ?? 'signed-out';
  try {
    const stored = window.sessionStorage.getItem(STORAGE_KEY);
    if (stored && PROFILES.some((profile) => profile.id === stored)) return stored;
  } catch {
    // sessionStorage can be unavailable (privacy modes); fall back to default.
  }
  return DEFAULT_USER_ID;
}

export function setCurrentUser(id: UserId): void {
  if (!PROFILES.some((profile) => profile.id === id)) return;
  try {
    window.sessionStorage.setItem(STORAGE_KEY, id);
  } catch {
    // Ignore storage failures; the event still updates this tab.
  }
  window.dispatchEvent(new Event(CHANGE_EVENT));
}

function subscribe(onChange: () => void): () => void {
  window.addEventListener(CHANGE_EVENT, onChange);
  return () => window.removeEventListener(CHANGE_EVENT, onChange);
}

// Returns the acting demo user. Re-renders when setCurrentUser is called.
export function useCurrentUser(): Profile {
  const id = useSyncExternalStore(subscribe, getCurrentUserId, () => DEFAULT_USER_ID);
  return getProfile(id);
}
