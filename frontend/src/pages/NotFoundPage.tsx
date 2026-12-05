import { Link } from 'react-router-dom';
import EmptyState from '../components/EmptyState';
import { buttonClassName } from '../components/buttonStyles';

export default function NotFoundPage() {
  return (
    <div className="container" style={{ paddingTop: 'var(--space-6)' }}>
      <h1 className="visually-hidden">Page not found</h1>
      <EmptyState
        title="We couldn't find that page"
        body="The link may be old, or the item may have been removed."
        action={
          <Link to="/" className={buttonClassName('secondary')}>
            Back to home
          </Link>
        }
      />
    </div>
  );
}
