import { useSyncExternalStore } from 'react';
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

export function getProfile(id: UserId): Profile {
  return PROFILES.find((profile) => profile.id === id) ?? { ...UNKNOWN_PROFILE, id };
}

export function getCurrentUserId(): UserId {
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
