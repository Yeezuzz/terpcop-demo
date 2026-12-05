import { useState, type FormEvent } from 'react';
import { Link, useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import Button from '../components/Button';
import PageHeader from '../components/PageHeader';
import { useAuth } from '../auth/AuthContext';

export default function AccountPage() {
  const auth = useAuth();
  const [searchParams] = useSearchParams();
  const location = useLocation();
  const navigate = useNavigate();
  const requestedMode = searchParams.get('mode') === 'signup' ? 'signup' : 'signin';
  const [mode, setMode] = useState<'signin' | 'signup'>(requestedMode);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [username, setUsername] = useState('');
  const [message, setMessage] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const destination = (location.state as { from?: string } | null)?.from ?? '/';

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setFormError(null);
    setMessage(null);
    try {
      if (auth.status === 'profile-required') {
        await auth.createProfile(username.trim());
        navigate(destination, { replace: true });
      } else if (mode === 'signup') {
        const hasSession = await auth.signUp(email.trim(), password);
        setMessage(
          hasSession
            ? 'Your account is ready. Choose a username to finish your marketplace profile.'
            : 'Check your email to confirm your account, then sign in to finish your profile.',
        );
      } else {
        const hasProfile = await auth.signIn(email.trim(), password);
        if (hasProfile) navigate(destination, { replace: true });
        else setMessage('Your account is signed in. Choose a username to finish your profile.');
      }
    } catch (caught) {
      setFormError(caught instanceof Error ? caught.message : 'Could not complete that request.');
    } finally {
      setBusy(false);
    }
  }

  const needsProfile = auth.status === 'profile-required';

  return (
    <div className="container account-page">
      <PageHeader
        eyebrow="Your account"
        title={needsProfile ? 'Choose a username' : mode === 'signup' ? 'Create an account' : 'Sign in'}
        description={
          needsProfile
            ? 'Your Supabase account is signed in. Add a username to create your TerpCop profile.'
            : 'Use your account to list items, bid, claim, and manage pickups.'
        }
      />

      {auth.status === 'loading' && <p role="status">Checking your account…</p>}
      {auth.status === 'error' && <p role="alert">{auth.error}</p>}
      {auth.status === 'authenticated' && (
        <div className="account-card">
          <p>Signed in as {auth.profile?.name}.</p>
          <Button onClick={() => navigate(destination, { replace: true })}>Continue</Button>
        </div>
      )}

      {!['loading', 'error', 'authenticated'].includes(auth.status) && (
        <form className="account-card" onSubmit={handleSubmit}>
          {needsProfile ? (
            <div className="field">
              <label className="field-label" htmlFor="account-username">Username</label>
              <input
                id="account-username"
                className="input"
                autoComplete="username"
                minLength={2}
                maxLength={40}
                required
                value={username}
                onChange={(event) => setUsername(event.target.value)}
              />
            </div>
          ) : (
            <>
              <div className="field">
                <label className="field-label" htmlFor="account-email">Email</label>
                <input
                  id="account-email"
                  className="input"
                  type="email"
                  autoComplete="email"
                  required
                  value={email}
                  onChange={(event) => setEmail(event.target.value)}
                />
              </div>
              <div className="field">
                <label className="field-label" htmlFor="account-password">Password</label>
                <input
                  id="account-password"
                  className="input"
                  type="password"
                  autoComplete={mode === 'signup' ? 'new-password' : 'current-password'}
                  minLength={mode === 'signup' ? 8 : undefined}
                  required
                  value={password}
                  onChange={(event) => setPassword(event.target.value)}
                />
              </div>
            </>
          )}
          {message && <p role="status">{message}</p>}
          {formError && <p className="field-error" role="alert">{formError}</p>}
          <Button type="submit" loading={busy} block>
            {needsProfile ? 'Create profile' : mode === 'signup' ? 'Sign up' : 'Sign in'}
          </Button>
          {!needsProfile && (
            <p className="account-switch">
              {mode === 'signup' ? 'Already have an account?' : 'New to TerpCop?'}{' '}
              <button
                className="text-button"
                type="button"
                onClick={() => {
                  setMode(mode === 'signup' ? 'signin' : 'signup');
                  setFormError(null);
                  setMessage(null);
                }}
              >
                {mode === 'signup' ? 'Sign in' : 'Create an account'}
              </button>
            </p>
          )}
          <Link to="/" className="account-back">Back to storefront</Link>
        </form>
      )}
    </div>
  );
}
