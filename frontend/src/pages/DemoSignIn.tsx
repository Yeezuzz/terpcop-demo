import { useState, type FormEvent } from 'react';
import Button from '../components/Button';
import PageHeader from '../components/PageHeader';
import { signInDemo } from '../session';

export default function DemoSignIn() {
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    setSubmitting(true);
    setError('');
    try {
      await signInDemo(String(data.get('email')).trim(), String(data.get('password')));
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Could not sign in.');
      setSubmitting(false);
    }
  }

  return (
    <div className="container">
      <PageHeader eyebrow="Live local demo" title="Sign in to TerpCop" />
      <form className="sell-flow" onSubmit={handleSubmit}>
        <label className="field-label">
          Email
          <input className="input" name="email" type="email" autoComplete="username" required />
        </label>
        <label className="field-label">
          Password
          <input className="input" name="password" type="password" autoComplete="current-password" required />
        </label>
        <Button type="submit" loading={submitting} loadingLabel="Signing in…">Sign in</Button>
        {error && <p className="field-error" role="alert">{error}</p>}
      </form>
    </div>
  );
}
