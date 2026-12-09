import { expect, test } from 'bun:test';
import { createSeed } from '../src/api/seed';
import { historyListingHref, isSoldListing } from '../src/listingNavigation';
import type { ListingSummary } from '../src/types';

const listing = createSeed().listings[0];

test.each(['fixed', 'free', 'auction'] as const)('sold %s history opens the pickup, including distinct mock pickup IDs', (mode) => {
  const item: ListingSummary = {
    listing: { ...listing, mode, catalogStatus: 'Sold' }, auction: null, pickupId: 'pickup-123',
  };
  expect(isSoldListing(item)).toBe(true);
  expect(historyListingHref(item)).toBe('/pickups/pickup-123');
  expect(historyListingHref({ ...item, pickupId: null })).toBeNull();
});

test.each(['reserved', 'claimed'] as const)('mock %s items cannot link back to the listing', (status) => {
  const item: ListingSummary = { listing: { ...listing, status }, auction: null };
  expect(isSoldListing(item)).toBe(true);
  expect(historyListingHref(item)).toBeNull();
});

test('expired auctions still allow finalization, while sold auctions use pickup cards', () => {
  const item: ListingSummary = {
    listing: { ...listing, mode: 'auction', status: 'active', catalogStatus: 'Available' },
    auction: { listingId: listing.id, startingPrice: 10, currentHighBid: 12, leaderId: 'buyer',
      deadline: '2020-01-01T00:00:00Z', closed: false },
  };
  expect(isSoldListing(item)).toBe(false);
  expect(historyListingHref(item)).toBe(`/listings/${listing.id}`);
  item.auction!.closed = true;
  expect(isSoldListing(item)).toBe(true);
  expect(historyListingHref(item)).toBeNull();
  item.auction!.currentHighBid = null;
  item.auction!.leaderId = null;
  expect(isSoldListing(item)).toBe(false);
});
