import { formatMoney } from '../format';
import { eligibleRetailOffer } from '../retailComparison';
import type { Auction, Listing } from '../types';
import Countdown from './Countdown';
import ListingPhoto from './ListingPhoto';
import RetailComparison from './RetailComparison';
import SizeBadge from './SizeBadge';
import StatusPill from './StatusPill';

type CardItem = Pick<Listing, 'id' | 'photos' | 'title' | 'mode' | 'price' | 'size' | 'condition'>
  & Partial<Pick<Listing, 'status' | 'retailComparison'>>;

export default function ListingCardBody({ listing, auction, startingBid = false, missingPrice = 'Price unavailable' }: {
  listing: CardItem;
  auction?: Auction | null;
  startingBid?: boolean;
  missingPrice?: string;
}) {
  const inactive =
    listing.status === 'claimed' || listing.status === 'reserved' || listing.status === 'ended'
      ? listing.status : null;
  const amount = auction?.currentHighBid ?? listing.price;
  const offer = listing.mode === 'auction' && (inactive || auction?.closed)
    ? null : eligibleRetailOffer(listing.mode, amount, listing.retailComparison);
  const price = <strong className={offer ? 'price price--asking' : 'price'}>
    {listing.mode === 'free' ? 'Free' : amount === null ? missingPrice : formatMoney(amount)}
  </strong>;
  return (
    <>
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
        {offer ? <RetailComparison offer={offer}>{price}</RetailComparison> : price}
        {(listing.mode === 'auction' || startingBid) && <span>{auction?.currentHighBid == null ? 'Starting bid' : 'Current bid'}</span>}
        {listing.size && <SizeBadge size={listing.size} />}
      </div>
      <h3 className="listing-card__title">{listing.title}</h3>
      <span className="listing-card__condition">{listing.condition}</span>
    </>
  );
}
