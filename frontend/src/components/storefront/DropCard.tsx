import { Link } from 'react-router-dom';
import StatusPill from '../StatusPill';
import { formatDropDate } from '../../format';
import type { Drop } from '../../types';

interface DropCardProps {
  drop: Drop;
}

// A past drop on the home page. Placeholder drops are visibly marked.
export default function DropCard({ drop }: DropCardProps) {
  const classes = [
    'storefront-drop-card',
    drop.isPlaceholder ? 'storefront-drop-card--placeholder' : '',
  ]
    .filter(Boolean)
    .join(' ');
  return (
    <Link to={`/drops/${drop.id}`} className={classes}>
      <span className="storefront-drop-card__pills">
        <StatusPill status="ended" label="Past drop" />
        {drop.isPlaceholder && <StatusPill status="demo" label="Placeholder, source needed" />}
      </span>
      <h3 className="storefront-drop-card__title">{drop.name}</h3>
      <span className="storefront-drop-card__date">{formatDropDate(drop.date)}</span>
      {drop.details && <span className="storefront-drop-card__details">{drop.details}</span>}
      <span className="storefront-drop-card__cta" aria-hidden="true">
        Browse items →
      </span>
    </Link>
  );
}

export function DropCardSkeleton() {
  return (
    <div className="storefront-drop-card storefront-drop-card--skeleton" aria-hidden="true">
      <span className="storefront-skeleton storefront-skeleton--pill" />
      <span className="storefront-skeleton storefront-skeleton--subheading" />
      <span className="storefront-skeleton storefront-skeleton--line storefront-skeleton--short" />
      <span className="storefront-skeleton storefront-skeleton--line" />
    </div>
  );
}
