import { describe, expect, test } from 'bun:test';
import { applyDraft, initialValues, withoutDraftFacts } from '../src/components/sell/sellForm';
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
