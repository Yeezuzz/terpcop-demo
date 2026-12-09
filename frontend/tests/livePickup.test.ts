import { afterEach, expect, mock, spyOn, test } from 'bun:test';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router-dom';
import { getListing, getPickup, listMyListings } from '../src/api/live';
import ClaimPanel from '../src/components/listing/ClaimPanel';
import * as session from '../src/session';
import { pickupMeetingLine } from '../src/components/pickups/pickupText';
import { historyListingHref, isSoldListing } from '../src/listingNavigation';

afterEach(() => mock.restore());

function setup(userId = '7', mode = 'fixed', status = 'Sold', pickupStatus = 200, linked = true) {
  spyOn(session, 'getAccessToken').mockReturnValue(userId === 'signed-out' ? null : 'test-session');
  spyOn(session, 'getCurrentUserId').mockReturnValue(userId);
  spyOn(session, 'getProfile').mockImplementation((id) => ({ id, name: id === '7' ? 'Seller' : 'Buyer', roleLabel: '' }));
  const row = {
    id: 42, seller_id: 7, seller_name: 'Seller', commerce_listing_id: linked ? 'commerce-id' : null,
    title: 'Desk lamp', description: 'A lamp', category: 'Household', condition: 'Good',
    asking_price: '25.00', price_cents: 2500, sale_mode: mode, status,
    auction_deadline: null, created_at: '2026-12-09T12:00:00Z', photos: [],
  };
  const pickup = {
    seller: { id: '7', name: 'Seller' }, buyer: { id: '8', name: 'Buyer A' },
    pickup_location: 'Stamp Student Union',
    pickup_start: '2026-12-10T18:00:00Z', pickup_end: '2026-12-10T19:00:00Z',
  };
  const fetch = spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
    expect(init?.method).toBe('GET');
    switch (String(input)) {
      case '/api/me': return Response.json({ id: 7 });
      case '/api/users/7/listings': return Response.json([row]);
      case '/api/listings/42': return Response.json(row);
      case '/api/listings/commerce-id/pickup':
        expect(init?.headers).toEqual({ Authorization: 'Bearer test-session' });
        return pickupStatus === 200 ? Response.json(pickup)
          : Response.json({ detail: 'Pickup lookup failed' }, { status: pickupStatus });
      default: throw new Error(`Unexpected request: ${input}`);
    }
  });
  return { fetch, pickup, row };
}

for (const mode of ['fixed', 'claim']) {
  for (const userId of ['7', '8']) {
    test(`${mode}: ${userId === '7' ? 'seller from History' : 'returning buyer'} can open the pickup card`, async () => {
      const { pickup } = setup(userId, mode);
      const historyItem = userId === '7' ? (await listMyListings())[0] : null;
      if (historyItem) expect(historyListingHref(historyItem)).toBe('/pickups/42');
      const id = historyItem?.listing.id ?? '42';
      const details = await getListing(id);
      expect(details.seller.name).toBe('Seller');
      expect(details.pickupId).toBe('42');
      const html = renderToStaticMarkup(createElement(MemoryRouter, null,
        createElement(ClaimPanel, { listing: details.listing, userId, pickupId: details.pickupId })));
      expect(html).toContain('href="/pickups/42"');
      expect(html).toContain('View pickup card');
      const card = await getPickup(details.pickupId!);
      expect(card.pickup.location).toBe(pickup.pickup_location);
      expect(card.pickup.windowStart).toBe(pickup.pickup_start);
      expect(card.pickup.sellerId).toBe('7');
      expect(card.buyer.name).toBe('Buyer A');
      expect(card.seller.name).toBe('Seller');
      expect(pickupMeetingLine(card)).toBe('Buyer A picks up from Seller.');
    });
  }
}

test.each([403, 404])('a denied or missing pickup (%s) marks the listing sold without exposing a pickup destination', async (status) => {
  setup('9', 'fixed', 'Sold', status);
  const details = await getListing('42');
  expect(details.listing.title).toBe('Desk lamp');
  expect(details.pickupId).toBeNull();
  expect(isSoldListing(details)).toBe(true);
  expect(historyListingHref(details)).toBeNull();
  const html = renderToStaticMarkup(createElement(MemoryRouter, null,
    createElement(ClaimPanel, { listing: details.listing, userId: '9', pickupId: details.pickupId })));
  expect(html).not.toContain('View pickup card');
});

test.each([
  { userId: 'signed-out', status: 'Sold', linked: true },
  { userId: '7', status: 'Available', linked: true },
  { userId: '7', status: 'Sold', linked: false },
])('no pickup lookup for signed-out, available, or unlinked listings: %j', async ({ userId, status, linked }) => {
  const { fetch } = setup(userId, 'fixed', status, 200, linked);
  expect((await getListing('42')).pickupId).toBeNull();
  expect(fetch).toHaveBeenCalledTimes(1);
});

test('a temporary pickup failure remains retryable rather than silently removing seller access', async () => {
  setup('7', 'fixed', 'Sold', 500);
  await expect(getListing('42')).rejects.toMatchObject({ code: 'UNAVAILABLE' });
});

test('public listing names come from the account, regardless of the viewer', async () => {
  const { row } = setup('signed-out', 'fixed', 'Available');
  row.seller_name = 'Riley';
  expect((await getListing('42')).seller.name).toBe('Riley');
});

test('pickup cards preserve arbitrary account names instead of replacing them with roles', async () => {
  const { pickup } = setup();
  pickup.seller.name = 'Riley';
  pickup.buyer.name = 'Jordan';
  expect(pickupMeetingLine(await getPickup('42'))).toBe('Jordan picks up from Riley.');
});
