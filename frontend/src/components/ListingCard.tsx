import { Link } from 'react-router-dom';
import type { ListingSummary } from '../types';
import ListingPhoto from './ListingPhoto';
import Price from './Price';
import SizeBadge from './SizeBadge';
import StatusPill from './StatusPill';

interface ListingCardProps {
  summary: ListingSummary;
}

// Photo, title, and exactly one price line (plus a size tag for clothing).
// The whole card is one link to the listing page.
export default function ListingCard({ summary }: ListingCardProps) {
  const { listing, auction } = summary;
  const inactive =
    listing.status === 'claimed' || listing.status === 'reserved' || listing.status === 'ended'
      ? listing.status
      : null;

  return (
    <Link to={`/listings/${listing.id}`} className="listing-card">
      <ListingPhoto listing={listing} decorative placeholder="icon">
        {inactive && <StatusPill status={inactive} className="listing-card__badge" />}
      </ListingPhoto>
      <h3 className="listing-card__title">{listing.title}</h3>
      <div className="listing-card__meta">
        <Price listing={listing} auction={auction} />
        {listing.size && <SizeBadge size={listing.size} />}
      </div>
    </Link>
  );
}
