// Helpers for sending signed-out visitors to sign-in and back again.

export const SIGN_IN_PATH = '/sign-in';

// Accept only same-origin app paths such as "/listings/3?x=1". Anything that
// could leave the site ("//evil.com", "/\\evil.com", "https://…") falls back
// to the homepage, so ?next= cannot become an open redirect.
export function safeNextPath(value: string | null | undefined): string {
  if (!value || !value.startsWith('/')) return '/';
  // eslint-disable-next-line no-control-regex
  if (value.startsWith('//') || value.includes('\\') || value.includes('://') || /[\u0000-\u001f]/.test(value)) {
    return '/';
  }
  if (value === SIGN_IN_PATH || value.startsWith(`${SIGN_IN_PATH}?`)) return '/';
  return value;
}

export function signInHref(next: string): string {
  const target = safeNextPath(next);
  return target === '/' ? SIGN_IN_PATH : `${SIGN_IN_PATH}?next=${encodeURIComponent(target)}`;
}
