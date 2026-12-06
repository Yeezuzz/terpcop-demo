import { useState, type FormEvent } from 'react';
import Button from '../components/Button';
import PageHeader from '../components/PageHeader';
import { signInDemo, signUpDemo } from '../session';

export default function DemoSignIn() {
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [mode, setMode] = useState<'sign-in' | 'sign-up'>('sign-in');
  const [notice, setNotice] = useState('');

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    setSubmitting(true);
    setError('');
    setNotice('');
    try {
      const email = String(data.get('email')).trim();
      const password = String(data.get('password'));
      if (mode === 'sign-up') {
        const hasSession = await signUpDemo(email, password);
        if (!hasSession) setNotice('Check your email to confirm your account, then sign in to finish profile setup.');
      } else {
        await signInDemo(email, password);
      }
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Could not sign in.');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="container">
      <PageHeader eyebrow="Supabase account" title={mode === 'sign-in' ? 'Sign in to TerpCop' : 'Create your TerpCop account'} />
      <form className="sell-flow" onSubmit={handleSubmit}>
        <label className="field-label">
          Email
          <input className="input" name="email" type="email" autoComplete="username" required />
        </label>
        <label className="field-label">
          Password
          <input className="input" name="password" type="password" autoComplete={mode === 'sign-in' ? 'current-password' : 'new-password'} minLength={8} required />
        </label>
        <Button type="submit" loading={submitting} loadingLabel={mode === 'sign-in' ? 'Signing in…' : 'Creating account…'}>
          {mode === 'sign-in' ? 'Sign in' : 'Create account'}
        </Button>
        {error && <p className="field-error" role="alert">{error}</p>}
        {notice && <p className="field-hint" role="status">{notice}</p>}
        <Button variant="secondary" type="button" disabled={submitting} onClick={() => setMode((current) => current === 'sign-in' ? 'sign-up' : 'sign-in')}>
          {mode === 'sign-in' ? 'New here? Create an account' : 'Already registered? Sign in'}
        </Button>
      </form>
    </div>
  );
}
