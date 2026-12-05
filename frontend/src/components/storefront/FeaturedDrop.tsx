import { Link } from 'react-router-dom';
import { buttonClassName } from '../buttonStyles';
import StatusPill from '../StatusPill';
import { formatDropDate } from '../../format';
import type { Drop } from '../../types';
import ExternalLink from './ExternalLink';

interface FeaturedDropProps {
  drop: Drop;
}

// The one large block on the home page: the next upcoming drop.
export default function FeaturedDrop({ drop }: FeaturedDropProps) {
  const headingId = `featured-${drop.id}`;
  return (
    <section className="storefront-featured" aria-labelledby={headingId}>
      <StatusPill status="upcoming" label="Upcoming drop" />
      <h2 id={headingId} className="storefront-featured__title">
        {drop.name}
      </h2>
      <p className="storefront-featured__when">
        <span>{formatDropDate(drop.date)}</span>
        {drop.details && (
          <>
            <span aria-hidden="true" className="storefront-featured__dot">
              ·
            </span>
            <span>{drop.details}</span>
          </>
        )}
      </p>
      <p className="storefront-featured__body">
        Items from this drop appear after the event. Missed it? Check back here to find your
        size.
      </p>
      <div className="storefront-featured__actions">
        <Link to={`/drops/${drop.id}`} className={buttonClassName('primary')}>
          View drop
        </Link>
        {drop.sourceUrl && <ExternalLink href={drop.sourceUrl}>Event info</ExternalLink>}
      </div>
    </section>
  );
}

export function FeaturedDropSkeleton() {
  return (
    <div className="storefront-featured storefront-featured--skeleton" aria-hidden="true">
      <span className="storefront-skeleton storefront-skeleton--pill" />
      <span className="storefront-skeleton storefront-skeleton--heading" />
      <span className="storefront-skeleton storefront-skeleton--line" />
      <span className="storefront-skeleton storefront-skeleton--line storefront-skeleton--short" />
    </div>
  );
}
