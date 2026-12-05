export interface AuthSession {
  accessToken: string;
  refreshToken: string;
  expiresAt: number;
  userId: string;
  email: string;
}

const SESSION_KEY = 'terpcop-auth-session';
export const AUTH_CHANGED_EVENT = 'terpcop-auth-changed';

function config() {
  const url = import.meta.env.VITE_SUPABASE_URL as string | undefined;
  const key = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY as string | undefined;
  if (!url || !key) throw new Error('Supabase Auth is not configured.');
  return { url: url.replace(/\/$/, ''), key };
}

function saveSession(session: AuthSession | null): void {
  if (session) window.localStorage.setItem(SESSION_KEY, JSON.stringify(session));
  else window.localStorage.removeItem(SESSION_KEY);
  window.dispatchEvent(new Event(AUTH_CHANGED_EVENT));
}

function readSession(): AuthSession | null {
  try {
    const value = window.localStorage.getItem(SESSION_KEY);
    if (!value) return null;
    const session = JSON.parse(value) as AuthSession;
    if (!session.accessToken || !session.refreshToken || !session.userId) return null;
    return session;
  } catch {
    return null;
  }
}

async function authRequest(path: string, body: Record<string, unknown>) {
  const { url, key } = config();
  const response = await fetch(`${url}/auth/v1/${path}`, {
    method: 'POST',
    headers: { apikey: key, 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  const data = (await response.json().catch(() => ({}))) as Record<string, unknown>;
  if (!response.ok) {
    const message =
      (data.msg as string | undefined) ??
      (data.message as string | undefined) ??
      (data.error_description as string | undefined) ??
      'Supabase Auth request failed.';
    throw new Error(message);
  }
  return data;
}

function asSession(data: Record<string, unknown>): AuthSession | null {
  const user = data.user as { id?: string; email?: string } | undefined;
  if (
    typeof data.access_token !== 'string' ||
    typeof data.refresh_token !== 'string' ||
    !user?.id
  ) {
    return null;
  }
  return {
    accessToken: data.access_token,
    refreshToken: data.refresh_token,
    expiresAt:
      typeof data.expires_at === 'number'
        ? data.expires_at * 1000
        : Date.now() + Number(data.expires_in ?? 3600) * 1000,
    userId: user.id,
    email: user.email ?? '',
  };
}

export async function signInWithPassword(email: string, password: string): Promise<AuthSession> {
  const data = await authRequest('token?grant_type=password', { email, password });
  const session = asSession(data);
  if (!session) throw new Error('Supabase did not return an active session.');
  saveSession(session);
  return session;
}

export async function signUpWithPassword(
  email: string,
  password: string,
): Promise<AuthSession | null> {
  const data = await authRequest('signup', { email, password });
  const session = asSession(data);
  saveSession(session);
  return session;
}

export async function getSession(): Promise<AuthSession | null> {
  let session = readSession();
  if (!session) return null;
  if (session.expiresAt > Date.now() + 60_000) return session;
  try {
    const data = await authRequest('token?grant_type=refresh_token', {
      refresh_token: session.refreshToken,
    });
    session = asSession(data);
    saveSession(session);
    return session;
  } catch {
    saveSession(null);
    return null;
  }
}

export async function getAccessToken(): Promise<string | null> {
  return (await getSession())?.accessToken ?? null;
}

export async function signOut(): Promise<void> {
  const session = readSession();
  try {
    if (session) {
      const { url, key } = config();
      await fetch(`${url}/auth/v1/logout`, {
        method: 'POST',
        headers: { apikey: key, Authorization: `Bearer ${session.accessToken}` },
      }).catch(() => undefined);
    }
  } finally {
    saveSession(null);
  }
}

export function getAuthConfig() {
  return config();
}
