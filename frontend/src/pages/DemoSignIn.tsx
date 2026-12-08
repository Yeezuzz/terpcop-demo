import { useId, useState, type FormEvent } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import Button from '../components/Button';
import { SHOP_PATH } from '../marketplaceRoutes';
import { signInDemo } from '../session';
import { safeNextPath } from '../signInRedirect';
import './sign-in.css';

// Short reason shown above the form, based on where the visitor came from.
function reasonFor(next: string): string {
  if (next.startsWith('/sell')) return 'Sign in to sell an item.';
  if (next.startsWith('/pickups')) return 'Sign in to see your pickups.';
  if (next.startsWith('/listings/')) return 'Sign in to buy, bid or claim this item.';
  return 'Sign in to buy, sell and arrange pickups.';
}

export default function DemoSignIn() {
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [params] = useSearchParams();
  const next = safeNextPath(params.get('next'));
  const errorId = useId();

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
    <div className="sign-in">
      <div className="sign-in__card">
        <aside className="sign-in__brand">
          <p className="sign-in__wordmark wordmark">Terp<span>Cop</span></p>
          <span className="sign-in__rule" aria-hidden="true" />
          <p className="sign-in__tagline">The UMD student marketplace.</p>
          <ul className="sign-in__points">
            <li>Buy, bid on or claim items from classmates</li>
            <li>Meet at a public spot on campus</li>
            <li>Pay in person at pickup</li>
          </ul>
        </aside>

        <div className="sign-in__panel">
          <p className="sign-in__eyebrow">Live demo</p>
          <h1 className="sign-in__title">Sign in</h1>
          <p className="sign-in__reason">{reasonFor(next)}</p>

          <form className="sign-in__form" onSubmit={handleSubmit}>
            <label className="sign-in__field">
              <span className="sign-in__label">Email</span>
              <input
                className="input sign-in__input"
                name="email"
                type="email"
                autoComplete="username"
                required
                aria-describedby={error ? errorId : undefined}
                aria-invalid={error ? true : undefined}
              />
            </label>
            <label className="sign-in__field">
              <span className="sign-in__label">Password</span>
              <input
                className="input sign-in__input"
                name="password"
                type="password"
                autoComplete="current-password"
                required
                aria-describedby={error ? errorId : undefined}
                aria-invalid={error ? true : undefined}
              />
            </label>
            {error && (
              <p id={errorId} className="sign-in__error" role="alert">
                {error}
              </p>
            )}
            <Button type="submit" block loading={submitting} loadingLabel="Signing in…">
              Sign in
            </Button>
          </form>

          <p className="sign-in__browse">
            Just looking? <Link to={SHOP_PATH}>Browse without signing in</Link>
          </p>
        </div>
      </div>
    </div>
  );
}
