import { expect, test } from 'bun:test';
import { createSeed } from '../src/api/seed';
import { browseListings } from '../src/browse';
import { groupForSlug } from '../src/categories';
import type { ListingSummary } from '../src/types';

const now = Date.parse('2026-12-07T15:00:00Z');
const base = createSeed(new Date(now)).listings[0];

function lot(minutes: number): ListingSummary {
  return {
    listing: { ...base, status: 'active', mode: 'auction', price: 12, category: 'Mobile Phones' },
    auction: { listingId: base.id, deadline: new Date(now + minutes * 60000).toISOString(),
      closed: false, currentHighBid: null, startingPrice: 12, leaderId: null },
  };
}

test('only available, open auctions in the next hour qualify, soonest first', () => {
  const closed = lot(8);
  closed.auction!.closed = true;
  const sold = lot(10);
  sold.listing.status = 'ended';
  const early = lot(4);
  const boundary = lot(60);
  const rows = [boundary, early, lot(0), closed, sold, lot(62)];
  const result = browseListings(rows, null, '', now);
  expect(result.ending).toEqual([early, boundary]);
  expect(result.nextChange).toBe(now + 120000);
  expect(result.items).toEqual([boundary, early, rows[5]]);
  expect(browseListings(rows, null, '', now + 63 * 60000).ending).toEqual([]);
});

test('a public auction disappears from the category feed at its deadline', () => {
  const auction = lot(1);
  const fixed = { listing: { ...auction.listing, mode: 'fixed' as const }, auction: null };
  const free = { listing: { ...auction.listing, mode: 'free' as const, price: null }, auction: null };
  const category = groupForSlug('electronics');
  const before = browseListings([auction, fixed, free], category, '', now + 59_999);
  expect(before.items).toEqual([auction, fixed, free]);
  expect(before.nextChange).toBe(now + 60_000);
  const after = browseListings([auction, fixed, free], category, '', before.nextChange);
  expect(after.items).toEqual([fixed, free]);
  expect(after.ending).toEqual([]);
  expect(auction.listing.status).toBe('active');
});

test('price ordering, category changes and filters keep the source intact', () => {
  const item = lot(20);
  const free: ListingSummary = {
    listing: { ...base, category: 'Household', mode: 'free', status: 'active', price: null },
    auction: null,
  };
  const rows = [item, free];
  expect(browseListings(rows, null, 'low', now).items).toEqual([free, item]);
  expect(browseListings(rows, groupForSlug('home-and-garden'), '', now).items).toEqual([free]);
  expect(browseListings(rows, groupForSlug('electronics'), '', now).items).toEqual([item]);
  expect(rows).toEqual([item, free]);
});

test('campus shortcuts include legacy and current listings and keep broad groups available', () => {
  const rows: ListingSummary[] = createSeed(new Date(now)).listings.map((listing) => ({ listing, auction: null }));
  const legacy = { listing: { ...base, category: 'Textbooks', title: 'Calculus, fifth edition' }, auction: null };
  const album = { listing: { ...base, category: 'Books, Movies & Music', title: 'Vinyl record' }, auction: null };
  const catalog = [...rows, legacy, album];
  const titles = (slug: string) => browseListings(catalog, groupForSlug(slug), '', now).items.map(({ listing }) => listing.title);

  expect(titles('textbooks')).toEqual(['CMSC131 textbook bundle', 'Calculus, fifth edition']);
  expect(titles('furniture')).toEqual(['Bean bag chair']);
  expect(titles('entertainment')).toContain('Vinyl record');
  expect(titles('home-and-garden')).toContain('Desk lamp with USB port');
});
