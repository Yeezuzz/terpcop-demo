export function supabaseAuthOrigin(configuredUrl: string): URL {
  let url: URL;
  try {
    url = new URL(configuredUrl);
  } catch {
    throw new Error('Configure a valid Supabase project URL.');
  }

  const isOrigin = !url.username && !url.password
    && url.pathname === '/' && !url.search && !url.hash;
  const isLocal = url.protocol === 'http:'
    && ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname);
  const isHosted = url.protocol === 'https:' && !url.port
    && /^[a-z0-9][a-z0-9-]*\.supabase\.co$/.test(url.hostname);

  if (!isOrigin || (!isLocal && !isHosted)) {
    throw new Error('Use the HTTPS Supabase project URL or a local Supabase loopback URL.');
  }
  return url;
}
