import { expect, test } from 'bun:test';
import { eligibleRetailOffer } from '../src/retailComparison';

test('only fixed prices below the actual sourced offer get a comparison', () => {
  const offer = { amountCents: 2999, sourceLabel: 'fixture', sourceUrl: 'https://shop.example/bottle', checkedOn: '2026-12-08' };
  expect(eligibleRetailOffer('fixed', 29.98, offer)).toBe(offer);
  expect(eligibleRetailOffer('fixed', 29.99, offer)).toBeNull();
  expect(eligibleRetailOffer('fixed', 39.99, offer)).toBeNull();
  expect(eligibleRetailOffer('fixed', 20)).toBeNull();
  expect(eligibleRetailOffer('fixed', null, offer)).toBeNull();
  expect(eligibleRetailOffer('auction', 10, offer)).toBeNull();
  expect(eligibleRetailOffer('free', null, offer)).toBeNull();
});
