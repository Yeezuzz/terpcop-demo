import { Link, useLocation } from 'react-router-dom';
import type { ListingSummary } from '../types';
import ListingCardBody from './ListingCardBody';

export default function ListingCard({ summary }: { summary: ListingSummary }) {
  const location = useLocation();
  return (
    <Link to={`/listings/${summary.listing.id}`} state={{ browse: location.pathname + location.search, browseKey: location.key }} className="listing-card">
      <ListingCardBody listing={summary.listing} auction={summary.auction} />
    </Link>
  );
}
