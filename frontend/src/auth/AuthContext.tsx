/* eslint react-refresh/only-export-components: off */
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { apiRequest } from '../api/http';
import { ApiError, type Profile } from '../types';
import {
  AUTH_CHANGED_EVENT,
  getSession,
  signInWithPassword,
  signOut as clearSession,
  signUpWithPassword,
  type AuthSession,
} from './session';

type AuthStatus = 'loading' | 'anonymous' | 'profile-required' | 'authenticated' | 'error';

interface AuthValue {
  status: AuthStatus;
  profile: Profile | null;
  error: string | null;
  signIn: (email: string, password: string) => Promise<boolean>;
  signUp: (email: string, password: string) => Promise<boolean>;
  createProfile: (username: string) => Promise<void>;
  signOut: () => Promise<void>;
}

const AuthContext = createContext<AuthValue | null>(null);

function toProfile(value: unknown): Profile {
  if (!value || typeof value !== 'object') throw new Error('The profile response was invalid.');
  const row = value as { id?: number | string; username?: string };
  if (row.id === undefined || !row.username) throw new Error('The profile response was invalid.');
  return { id: String(row.id), name: row.username, roleLabel: '' };
}

async function resolveProfile(): Promise<{ session: AuthSession | null; profile: Profile | null }> {
  const session = await getSession();
  if (!session) return { session: null, profile: null };
  const profile = await apiRequest<unknown>('/users/me');
  return { session, profile: toProfile(profile) };
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [status, setStatus] = useState<AuthStatus>('loading');
  const [profile, setProfile] = useState<Profile | null>(null);
  const [error, setError] = useState<string | null>(null);

  const loadProfile = useCallback(async (): Promise<boolean> => {
    try {
      const result = await resolveProfile();
      setProfile(result.profile);
      setStatus(result.session ? 'authenticated' : 'anonymous');
      setError(null);
      return result.profile !== null;
    } catch (caught) {
      setProfile(null);
      if (caught instanceof ApiError && caught.code === 'FORBIDDEN') {
        setStatus('profile-required');
        setError(null);
        return false;
      } else {
        setStatus('error');
        setError(caught instanceof Error ? caught.message : 'Could not load your account.');
        return false;
      }
    }
  }, []);

  useEffect(() => {
    const initialLoad = window.setTimeout(() => void loadProfile(), 0);
    const handleAuthChange = () => void loadProfile();
    window.addEventListener(AUTH_CHANGED_EVENT, handleAuthChange);
    return () => {
      window.clearTimeout(initialLoad);
      window.removeEventListener(AUTH_CHANGED_EVENT, handleAuthChange);
    };
  }, [loadProfile]);

  const value = useMemo<AuthValue>(
    () => ({
      status,
      profile,
      error,
      async signIn(email, password) {
        await signInWithPassword(email, password);
        return loadProfile();
      },
      async signUp(email, password) {
        const session = await signUpWithPassword(email, password);
        if (session) await loadProfile();
        return session !== null;
      },
      async createProfile(username) {
        const row = await apiRequest<unknown>('/users', {
          method: 'POST',
          body: JSON.stringify({ username }),
          authenticated: true,
        });
        setProfile(toProfile(row));
        setStatus('authenticated');
        setError(null);
      },
      async signOut() {
        await clearSession();
        setProfile(null);
        setStatus('anonymous');
        setError(null);
      },
    }),
    [status, profile, error, loadProfile],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthValue {
  const value = useContext(AuthContext);
  if (!value) throw new Error('useAuth must be used inside AuthProvider.');
  return value;
}
