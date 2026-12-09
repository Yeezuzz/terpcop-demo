import type { ListingMode, RetailOffer } from './types';

export function eligibleRetailOffer(mode: ListingMode, price: number | null, offer?: RetailOffer | null) {
  return mode === 'fixed' && price !== null && price > 0 && offer && Math.round(price * 100) < offer.amountCents
    ? offer : null;
}
