import { expect, spyOn, test } from 'bun:test';
import { getCurrentPrices, publishListing } from '../src/api/live';
import type { PublishListingInput } from '../src/types';

const input: PublishListingInput = {
  title: 'Demo auction', description: 'Test item', category: 'Electronics & Computers',
  condition: 'good', size: null, dropId: null, mode: 'auction', price: 10,
  durationSeconds: 60, photos: [], pickupLocation: 'Stamp Student Union',
  pickupWindowStart: '2030-06-05T15:00:00Z', pickupWindowEnd: '2030-06-05T16:00:00Z',
};

test('custom auction lengths use the working backend deadline field', async () => {
  const startedAt = Date.now();
  const fetchMock = spyOn(globalThis, 'fetch').mockImplementation(async (url, options) => {
    expect(url).toBe('/api/listings/with-photos');
    expect(options?.method).toBe('POST');
    const form = options?.body as FormData;
    const listing = JSON.parse(String(form.get('listing')));
    expect(form.get('draft_id')).toBe('prototype-draft');
    expect(listing.sale_mode).toBe('auction');
    expect(listing.auction_duration_seconds).toBeUndefined();
    expect(Date.parse(listing.auction_deadline)).toBeGreaterThanOrEqual(startedAt + 60_000);
    expect(Date.parse(listing.auction_deadline)).toBeLessThanOrEqual(Date.now() + 60_000);
    return Response.json({
      id: 17, seller_id: 4, title: input.title, category: input.category, condition: 'Good',
      status: 'Available', sale_mode: 'auction', price_cents: 1000,
      auction_deadline: listing.auction_deadline, photos: [],
    }, { status: 201 });
  });
  try {
    expect((await publishListing(input, 'prototype-draft')).mode).toBe('auction');
    expect(fetchMock).toHaveBeenCalledTimes(1);
  } finally {
    fetchMock.mockRestore();
  }
});

test('pricing uses the verified retail offer median from the working backend', async () => {
  const fetchMock = spyOn(globalThis, 'fetch').mockImplementation(async () => Response.json({
    sources: [{ type: 'new retail', cents: 1599 }, { type: 'new retail', cents: 2000 }, { type: 'used asking', cents: 450 }],
  }));
  try {
    const quote = await getCurrentPrices({
      identity: 'Demo calculator', title: 'Demo calculator', category: input.category, condition: 'good',
      wear: 'None', brand: '', size: '',
    }, new AbortController().signal);
    expect(quote.retailUsd).toBe(17.995);
  } finally {
    fetchMock.mockRestore();
  }
});
