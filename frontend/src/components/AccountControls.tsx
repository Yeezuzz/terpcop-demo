import { Link } from 'react-router-dom';
import { useAuth } from '../auth/AuthContext';
import { buttonClassName } from './buttonStyles';

export default function AccountControls() {
  const { profile, status, signOut } = useAuth();
  if (status === 'loading') return <span className="account-control muted">Loading account…</span>;
  if (!profile) {
    return (
      <Link to="/account" className={buttonClassName('secondary')}>
        Sign in
      </Link>
    );
  }
  return (
    <div className="account-control">
      <span className="account-control__name">{profile.name}</span>
      <button className="text-button" type="button" onClick={() => void signOut()}>
        Sign out
      </button>
    </div>
  );
}
