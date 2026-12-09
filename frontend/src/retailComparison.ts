import type { DisplayRetailOffer, Listing, ListingMode } from './types';

export const DEMO_LISTING_NOTICE = 'TerpCop hackathon demo listing. You can try the transaction flow, but no real sale, payment, or meetup will take place.';

export function sampleRetailOffer(listing: Pick<Listing, 'isDemo' | 'status' | 'mode' | 'price'>): DisplayRetailOffer | null {
  if (!listing.isDemo || listing.status !== 'active' || listing.mode === 'free' || listing.price === null) return null;
  const baseCents = Math.round(listing.price * 100);
  if (!Number.isSafeInteger(baseCents) || baseCents <= 0) return null;

  // Use the published asking price or opening bid so the example stays fixed as bids rise.
  const amountCents = Math.ceil(Math.max(baseCents + 500, baseCents * 1.55) / 500) * 500 - 1;
  return { amountCents, sample: true };
}

export function eligibleRetailOffer(mode: ListingMode, price: number | null, offer?: DisplayRetailOffer | null) {
  return mode !== 'free' && price !== null && price > 0 && offer && Math.round(price * 100) < offer.amountCents
    ? offer : null;
}
