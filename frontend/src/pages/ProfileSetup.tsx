import { useState, type FormEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import Button from '../components/Button';
import PageHeader from '../components/PageHeader';
import { createMarketplaceProfile } from '../session';
import { safeNextPath } from '../signInRedirect';

export default function ProfileSetup({ nextPath = '/' }: { nextPath?: string }) {
  const navigate = useNavigate();
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSubmitting(true);
    setError('');
    try {
      const data = new FormData(event.currentTarget);
      await createMarketplaceProfile(String(data.get('username')).trim());
      navigate(safeNextPath(nextPath), { replace: true });
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Could not create your profile.');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="container">
      <PageHeader eyebrow="One more step" title="Set up your marketplace profile" description="Choose the name classmates will see. Your email comes from your verified Supabase account." />
      <form className="sell-flow" onSubmit={handleSubmit}>
        <label className="field-label">
          Display name
          <input className="input" name="username" type="text" minLength={2} maxLength={40} autoComplete="nickname" required />
        </label>
        <Button type="submit" loading={submitting} loadingLabel="Saving profile…">Continue</Button>
        {error && <p className="field-error" role="alert">{error}</p>}
      </form>
    </div>
  );
}
