import { useSyncExternalStore } from 'react';
import { isLiveDemo } from './api/mode';
import type { Profile, UserId } from './types';

// Demo accounts remain isolated to mock mode. Authenticated identity is owned
// by Supabase; public.Users is only the linked marketplace profile.
export const PROFILES: Profile[] = [
  { id: 'user-sam', name: 'Sam', roleLabel: 'Seller' },
  { id: 'user-alex', name: 'Alex', roleLabel: 'Buyer A' },
  { id: 'user-blake', name: 'Blake', roleLabel: 'Buyer B' },
];

const STORAGE_KEY = 'terpcop-acting-user';
const CHANGE_EVENT = 'terpcop-user-change';
const DEFAULT_USER_ID: UserId = 'user-alex';
const LIVE_KEY = 'terpcop-live-session';

interface AuthResponse {
  access_token: string;
  refresh_token: string;
  expires_in: number;
  user: { id: string; email?: string };
}

interface LiveSession {
  accessToken: string;
  refreshToken: string;
  expiresAt: number;
  authUserId: string;
  email: string;
  profile: Profile | null;
}

let liveSession: LiveSession | null = readStoredSession();
let initialized = false;
let refreshInFlight: Promise<string | null> | null = null;
const UNKNOWN_PROFILE: Profile = { id: 'unknown', name: 'Unknown user', roleLabel: '' };

function configuredAuth() {
  const key = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY;
  const url = import.meta.env.VITE_SUPABASE_URL;
  if (!key || !url) throw new Error('Configure VITE_SUPABASE_URL and VITE_SUPABASE_PUBLISHABLE_KEY.');
  return { key, url: url.replace(/\/$/, '') };
}

function readStoredSession(): LiveSession | null {
  try {
    const parsed = JSON.parse(window.localStorage.getItem(LIVE_KEY) ?? 'null') as LiveSession | null;
    return parsed?.accessToken && parsed.refreshToken && parsed.authUserId ? parsed : null;
  } catch {
    return null;
  }
}

function persistSession(next: LiveSession | null) {
  liveSession = next;
  try {
    if (next) window.localStorage.setItem(LIVE_KEY, JSON.stringify(next));
    else window.localStorage.removeItem(LIVE_KEY);
  } catch {
    // Keep the active session in memory if browser persistence is unavailable.
  }
  initialized = true;
  window.dispatchEvent(new Event(CHANGE_EVENT));
}

async function authRequest<T>(path: string, body?: object, token?: string): Promise<T> {
  const { key, url } = configuredAuth();
  const response = await fetch(`${url}/auth/v1${path}`, {
    method: body ? 'POST' : 'GET',
    headers: {
      apikey: key,
      ...(body ? { 'Content-Type': 'application/json' } : {}),
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  const data = await response.json().catch(() => null);
  if (!response.ok) {
    const message = response.status < 500 ? 'Check your email and password, then try again.' : 'Supabase Auth is unavailable.';
    throw new Error(message);
  }
  return data as T;
}

function storeAuthResponse(auth: AuthResponse): void {
  liveSession = {
    accessToken: auth.access_token,
    refreshToken: auth.refresh_token,
    expiresAt: Date.now() + auth.expires_in * 1000,
    authUserId: auth.user.id,
    email: auth.user.email ?? '',
    profile: null,
  };
  persistSession(liveSession);
}

async function fetchOwnProfile(token: string): Promise<Profile | null> {
  const response = await fetch('/api/profiles/me', {
    headers: { Authorization: `Bearer ${token}` },
    cache: 'no-store',
  });
  if (response.status === 404) return null;
  if (response.status === 401) throw new Error('Your session expired. Sign in again.');
  if (!response.ok) throw new Error('Could not load your marketplace profile.');
  const profile: { id: number; username: string } = await response.json();
  return { id: String(profile.id), name: profile.username, roleLabel: 'Campus member' };
}

async function loadProfile(token: string): Promise<void> {
  if (!liveSession) return;
  const profile = await fetchOwnProfile(token);
  if (liveSession) persistSession({ ...liveSession, profile });
}

export async function initializeAuth(): Promise<void> {
  if (!isLiveDemo || initialized) return;
  if (!liveSession) {
    initialized = true;
    window.dispatchEvent(new Event(CHANGE_EVENT));
    return;
  }
  try {
    const token = await getAccessToken();
    if (token) await loadProfile(token);
  } catch {
    persistSession(null);
  } finally {
    initialized = true;
    window.dispatchEvent(new Event(CHANGE_EVENT));
  }
}

export async function getAccessToken(): Promise<string | null> {
  if (!isLiveDemo || !liveSession) return null;
  if (liveSession.expiresAt > Date.now() + 60_000) return liveSession.accessToken;
  if (!refreshInFlight) {
    refreshInFlight = (async () => {
      try {
        const auth = await authRequest<AuthResponse>('/token?grant_type=refresh_token', {
          refresh_token: liveSession!.refreshToken,
        });
        const oldProfile = liveSession?.profile ?? null;
        storeAuthResponse(auth);
        if (liveSession && oldProfile) persistSession({ ...liveSession, profile: oldProfile });
        return liveSession?.accessToken ?? null;
      } catch {
        persistSession(null);
        return null;
      } finally {
        refreshInFlight = null;
      }
    })();
  }
  return refreshInFlight;
}

export function getAuthUserId(): string | null {
  return isLiveDemo ? liveSession?.authUserId ?? null : null;
}

export async function signInDemo(email: string, password: string): Promise<void> {
  const auth = await authRequest<AuthResponse>('/token?grant_type=password', { email, password });
  storeAuthResponse(auth);
  try {
    await loadProfile(auth.access_token);
  } catch (error) {
    persistSession(null);
    throw error;
  }
}

export async function signUpDemo(email: string, password: string): Promise<boolean> {
  const auth = await authRequest<AuthResponse | { user: { id: string }; session: null }>(
    '/signup', { email, password },
  );
  if (!('access_token' in auth)) return false;
  storeAuthResponse(auth);
  await loadProfile(auth.access_token);
  return true;
}

export async function createMarketplaceProfile(username: string): Promise<void> {
  const token = await getAccessToken();
  if (!token) throw new Error('Your session expired. Sign in again.');
  const response = await fetch('/api/profiles', {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ username }),
  });
  const data = await response.json().catch(() => null);
  if (!response.ok) throw new Error(data?.detail ?? 'Could not create your marketplace profile.');
  if (liveSession) {
    const profile = data as { id: number; username: string };
    persistSession({ ...liveSession, profile: { id: String(profile.id), name: profile.username, roleLabel: 'Campus member' } });
  }
}

export async function signOutDemo(): Promise<void> {
  const token = liveSession?.accessToken;
  if (token) {
    try {
      await authRequest('/logout', {}, token);
    } catch {
      // Clear local state even if Auth is unreachable.
    }
  }
  persistSession(null);
}

export function isAuthInitialized(): boolean {
  return !isLiveDemo || initialized;
}

export function getProfile(id: UserId): Profile {
  if (isLiveDemo) {
    if (liveSession?.profile && liveSession.profile.id === id) return liveSession.profile;
    if (id === 'profile-required') return { id, name: liveSession?.email || 'New account', roleLabel: 'Profile setup' };
    return { id, name: liveSession?.email || 'Campus member', roleLabel: '' };
  }
  return PROFILES.find((profile) => profile.id === id) ?? { ...UNKNOWN_PROFILE, id };
}

export function getCurrentUserId(): UserId {
  if (isLiveDemo) {
    if (!initialized) return 'auth-loading';
    if (!liveSession) return 'signed-out';
    return liveSession.profile?.id ?? 'profile-required';
  }
  try {
    const stored = window.sessionStorage.getItem(STORAGE_KEY);
    if (stored && PROFILES.some((profile) => profile.id === stored)) return stored;
  } catch {
    // sessionStorage can be unavailable; fall back to the demo buyer.
  }
  return DEFAULT_USER_ID;
}

export function setCurrentUser(id: UserId): void {
  if (!PROFILES.some((profile) => profile.id === id)) return;
  try {
    window.sessionStorage.setItem(STORAGE_KEY, id);
  } catch {
    // Ignore mock storage failures; the event still updates this tab.
  }
  window.dispatchEvent(new Event(CHANGE_EVENT));
}

function subscribe(onChange: () => void): () => void {
  function handleStorage(event: StorageEvent) {
    if (event.key !== LIVE_KEY && event.key !== null) return;
    liveSession = readStoredSession();
    initialized = true;
    onChange();
    const observedUserId = liveSession?.authUserId;
    if (observedUserId) {
      void (async () => {
        try {
          const token = await getAccessToken();
          if (token && liveSession?.authUserId === observedUserId) await loadProfile(token);
        } catch {
          if (liveSession?.authUserId === observedUserId) persistSession(null);
        }
      })();
    }
  }
  window.addEventListener(CHANGE_EVENT, onChange);
  window.addEventListener('storage', handleStorage);
  return () => {
    window.removeEventListener(CHANGE_EVENT, onChange);
    window.removeEventListener('storage', handleStorage);
  };
}

export function useCurrentUser(): Profile {
  const id = useSyncExternalStore(subscribe, getCurrentUserId, () => DEFAULT_USER_ID);
  return getProfile(id);
}
