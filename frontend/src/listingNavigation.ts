import type { ListingSummary } from './types';

export function isSoldListing({ listing, auction, pickupId }: ListingSummary): boolean {
  return Boolean(pickupId) || listing.catalogStatus === 'Sold'
    || listing.status === 'reserved' || listing.status === 'claimed'
    || Boolean(auction?.closed && auction.currentHighBid !== null);
}

export function historyListingHref(item: ListingSummary): string | null {
  if (item.pickupId) return `/pickups/${item.pickupId}`;
  return isSoldListing(item) ? null : `/listings/${item.listing.id}`;
}
