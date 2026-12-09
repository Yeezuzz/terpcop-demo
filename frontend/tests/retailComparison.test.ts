import { expect, test } from 'bun:test';
import { eligibleRetailOffer, sampleRetailOffer } from '../src/retailComparison';

test('fixed prices and auction bids below the actual offer get a comparison', () => {
  const offer = { amountCents: 2999, sourceLabel: 'fixture', sourceUrl: 'https://shop.example/bottle', checkedOn: '2026-12-08' };
  expect(eligibleRetailOffer('fixed', 29.98, offer)).toBe(offer);
  expect(eligibleRetailOffer('fixed', 29.99, offer)).toBeNull();
  expect(eligibleRetailOffer('fixed', 39.99, offer)).toBeNull();
  expect(eligibleRetailOffer('fixed', 20)).toBeNull();
  expect(eligibleRetailOffer('fixed', null, offer)).toBeNull();
  expect(eligibleRetailOffer('auction', 10, offer)).toBe(offer);
  expect(eligibleRetailOffer('auction', 29.99, offer)).toBeNull();
  expect(eligibleRetailOffer('auction', 30, offer)).toBeNull();
  expect(eligibleRetailOffer('free', null, offer)).toBeNull();
});

test('sample comparisons are for active, paid demo listings and do not follow the high bid', () => {
  const listing = { isDemo: true, status: 'active', mode: 'auction', price: 10 } as const;
  const sample = sampleRetailOffer(listing);
  expect(sample).toEqual({ amountCents: 1999, sample: true });
  expect(eligibleRetailOffer('auction', 11, sample)).toBe(sample);
  expect(eligibleRetailOffer('auction', 19.99, sample)).toBeNull();
  expect(sampleRetailOffer({ ...listing, isDemo: false })).toBeNull();
  expect(sampleRetailOffer({ ...listing, status: 'ended' })).toBeNull();
  expect(sampleRetailOffer({ ...listing, mode: 'free' })).toBeNull();
});
