import { describe, expect, test } from 'bun:test';
import { applyDraft, auctionDurationLabel, auctionDurationSeconds, initialValues, toPublishInput, validate, withoutDraftFacts } from '../src/components/sell/sellForm';
import { resaleSuggestion } from '../src/components/sell/resaleSuggestion';
import type { ListingDraft } from '../src/types';

const jersey: ListingDraft = {
  title: 'Maryland basketball jersey',
  description: 'White jersey with red lettering.',
  category: "Men's Clothing & Shoes",
  size: 'M',
  condition: 'good',
  suggestedDropId: null,
  source: 'live',
  brand: 'Nike',
  color: 'White',
};

const bottle: ListingDraft = {
  ...jersey,
  title: 'Owala water bottle',
  description: 'Dark gray water bottle.',
  category: 'Household',
  size: null,
  brand: 'Owala',
  color: 'Dark gray',
};

describe('generated seller item facts', () => {
  test('replaces the previous draft’s brand, color, and size', () => {
    const previous = applyDraft(initialValues(), jersey);
    const sellerValues = withoutDraftFacts(previous, new Set(['brand', 'color', 'size']));
    expect(sellerValues).toMatchObject({ brand: '', color: '', size: '' });
    const next = applyDraft(sellerValues, bottle);
    expect(next).toMatchObject({ brand: 'Owala', color: 'Dark gray', size: '' });
  });

  test('preserves seller-entered fields when removing generated facts', () => {
    const previous = applyDraft({ ...initialValues(), color: 'Cream', price: '10', damage: 'Small mark' }, jersey);
    const next = withoutDraftFacts(previous, new Set(['brand', 'size']));
    expect(next).toMatchObject({ brand: '', size: '', color: 'Cream', price: '10', damage: 'Small mark' });
  });
});

test('applies assessed wear once to the buyer description and auction terms', () => {
  const values = applyDraft({ ...initialValues(), condition: 'new', damage: 'None' }, {
    ...bottle, condition: 'good', damage: 'Dent near the base.',
  });
  const listing = toPublishInput({ ...values, mode: 'auction' }, '20', []);
  expect(listing).toMatchObject({ condition: 'good', mode: 'auction', price: 20, durationSeconds: 3600 });
  expect(listing.description.match(/Dent near the base/g)).toHaveLength(1);
  expect(listing.description).not.toContain('None');
});

test('reprices both retail baselines from the reviewed condition and damage', () => {
  expect(resaleSuggestion(40, 'new', 'None')).toBe(36);
  expect(resaleSuggestion(40, 'good', 'Dent near the base.')).toBe(20);
  expect(resaleSuggestion(40, 'good', 'No known damage.')).toBe(24);
  expect(resaleSuggestion(50, 'good', 'Dent near the base.')).toBe(25);
});

describe('auction length', () => {
  const auction = { ...initialValues(), mode: 'auction' as const, category: 'Household' as const };
  test('uses the exact combined duration for review, deadlines, and pickup validation', () => {
    const values = { ...auction, auctionDays: '1', auctionHours: '2', auctionMinutes: '1',
      pickupWindowStart: '2026-12-10T12:00', pickupWindowEnd: '2026-12-10T14:00' };
    expect(auctionDurationLabel(values)).toBe('1 day 2 hours 1 minute');
    expect(toPublishInput(values, '10', []).durationSeconds).toBe(93660);
    expect(validate(values, '10', new Date('2026-12-09T10:00')).pickupWindowStart).toBeDefined();
    expect(validate(values, '10', new Date('2026-12-09T09:59:00')).pickupWindowStart).toBeUndefined();
    expect(toPublishInput({ ...values, mode: 'fixed' }, '10', []).durationSeconds).toBeNull();
  });

  test('accepts one minute and the maximum of each unit', () => {
    expect(auctionDurationSeconds({ ...auction, auctionHours: '0', auctionMinutes: '1' })).toBe(60);
    expect(auctionDurationSeconds({ ...auction, auctionDays: '30', auctionHours: '23', auctionMinutes: '59' })).toBe(2678340);
  });

  test('rejects zero total, fractions, and values outside each range', () => {
    expect(validate({ ...auction, auctionHours: '0' }, '10').auctionMinutes).toBeDefined();
    for (const [field, value] of [
      ['auctionDays', '31'], ['auctionMinutes', '60'], ['auctionHours', '24'],
      ['auctionDays', '-1'], ['auctionMinutes', '1.5'], ['auctionHours', 'abc'],
    ] as const) {
      expect(validate({ ...auction, [field]: value }, '10')[field]).toBeDefined();
    }
  });
});
