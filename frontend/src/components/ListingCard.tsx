import { Link, useLocation } from 'react-router-dom';
import type { ListingSummary } from '../types';
import ListingPhoto from './ListingPhoto';
import { formatMoney } from '../format';
import Countdown from './Countdown';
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

  const location = useLocation();
  const amount = auction?.currentHighBid ?? listing.price;
  return (
    <Link to={`/listings/${listing.id}`} state={{ browse: location.pathname + location.search }} className="listing-card">
      <ListingPhoto listing={listing} decorative placeholder="icon">
        {auction && !inactive && <span className="auction-label">
          <svg width="15" height="15" viewBox="0 0 24 24" aria-hidden="true" stroke="currentColor" strokeWidth="2" fill="none">
            <circle cx="12" cy="13" r="8" /><path d="M9 2h6m-3 0v3m0 3v5l3 2" />
          </svg>
          <Countdown deadline={auction.deadline} />
        </span>}
        {inactive && <StatusPill status={inactive} className="listing-card__badge" />}
      </ListingPhoto>
      <div className="listing-card__meta">
        <strong className="price">{listing.mode === 'free' ? 'Free' : amount === null ? 'Price unavailable' : formatMoney(amount)}</strong>
        {auction && <span>{auction.currentHighBid === null ? 'Starting bid' : 'Current bid'}</span>}
        {listing.size && <SizeBadge size={listing.size} />}
      </div>
      <h3 className="listing-card__title">{listing.title}</h3>
      <span className="listing-card__condition">{listing.condition}</span>
    </Link>
  );
}
