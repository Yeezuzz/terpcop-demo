import { useSyncExternalStore } from 'react';
import { isLiveDemo } from './api/mode';
import { supabaseAuthOrigin } from './api/supabaseAuth';
import type { Profile, UserId } from './types';

// Demo accounts. The acting user lives in sessionStorage, so each browser tab
// can act as a different person while sharing the same mock data.
export const PROFILES: Profile[] = [
  { id: 'user-sam', name: 'Seller', roleLabel: '' },
  { id: 'user-alex', name: 'Buyer A', roleLabel: '' },
  { id: 'user-blake', name: 'Buyer B', roleLabel: '' },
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
  if (!key || !configuredUrl) throw new Error('Configure the Supabase project URL and publishable key.');
  const url = supabaseAuthOrigin(configuredUrl);
  const response = await fetch(new URL('/auth/v1/token?grant_type=password', url), {
    method: 'POST',
    headers: { apikey: key, 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, password }),
  });
  if (!response.ok) throw new Error(response.status < 500 ? 'Sign-in failed. Check your demo account and password.' : 'Supabase Auth is unavailable.');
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
    profile: { id: String(profile.id), name: profile.username, roleLabel: '' },
  };
  window.sessionStorage.setItem(LIVE_KEY, JSON.stringify(next));
  window.dispatchEvent(new Event(CHANGE_EVENT));
}

export function signOutDemo(): void {
  window.sessionStorage.removeItem(LIVE_KEY);
  window.dispatchEvent(new Event(CHANGE_EVENT));
}

export async function refreshCurrentProfile(): Promise<void> {
  const current = isLiveDemo ? getLiveSession() : null;
  if (!current) return;
  try {
    const response = await fetch('/api/me', {
      headers: { Authorization: `Bearer ${current.accessToken}` }, cache: 'no-store',
    });
    if (!response.ok) return;
    const profile: { id: number | string; username: string } = await response.json();
    // Ignore a response belonging to an account that has since signed out.
    if (getLiveSession()?.accessToken !== current.accessToken || String(profile.id) !== current.profile.id) return;
    if (profile.username === current.profile.name) return;
    window.sessionStorage.setItem(LIVE_KEY, JSON.stringify({ ...current,
      profile: { id: String(profile.id), name: profile.username, roleLabel: '' },
    }));
    window.dispatchEvent(new Event(CHANGE_EVENT));
  } catch {
    // Keep the existing session usable while the backend is unavailable.
  }
}

export function getPublicProfile(id: UserId): Profile {
  if (isLiveDemo) return { id, name: 'Campus member', roleLabel: '' };
  return PROFILES.find((profile) => profile.id === id) ?? { ...UNKNOWN_PROFILE, id };
}

export function getProfile(id: UserId): Profile {
  const current = isLiveDemo ? getLiveSession()?.profile : undefined;
  return current?.id === id ? current : getPublicProfile(id);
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
  const profile = useSyncExternalStore(subscribe,
    () => JSON.stringify(getProfile(getCurrentUserId())),
    () => JSON.stringify(getProfile(DEFAULT_USER_ID)));
  return JSON.parse(profile) as Profile;
}
