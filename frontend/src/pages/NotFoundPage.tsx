import { Link } from 'react-router-dom';
import PageHeader from '../components/PageHeader';
import { buttonClassName } from '../components/buttonStyles';

export default function NotFoundPage() {
  return (
    <div className="container">
      <PageHeader
        eyebrow="Error 404"
        title="Page not found"
        description="The link may be old, or the item may have been removed."
        actions={
          <Link to="/" className={buttonClassName('secondary')}>
            Back to home
          </Link>
        }
      />
    </div>
  );
}
