// Form state, validation, and conversion helpers for the sell flow.
import { formatWindow } from '../../format';
import { PICKUP_SPOTS, SELL_CATEGORIES } from '../../types';
import type {
  Category,
  Condition,
  ListingDraft,
  PublishListingInput,
  SellerCategory,
} from '../../types';

export interface SellFormValues {
  title: string;
  description: string;
  category: SellerCategory | '';
  // '' means "not from a drop".
  dropId: string;
  // '' means "no size picked yet".
  size: string;
  condition: Condition;
  yearsOwned: string;
  damage: string;
  color: string;
  brand: string;
  mode: 'fixed' | 'auction';
  // Raw text of the price field. Only used once the seller has typed a price.
  price: string;
  priceTouched: boolean;
  auctionDays: string;
  auctionHours: string;
  auctionMinutes: string;
  pickupLocation: string;
  // datetime-local values (local time, "YYYY-MM-DDTHH:mm").
  pickupWindowStart: string;
  pickupWindowEnd: string;
}

export type FieldName =
  | 'photos'
  | 'title'
  | 'description'
  | 'category'
  | 'dropId'
  | 'size'
  | 'condition'
  | 'yearsOwned'
  | 'color'
  | 'brand'
  | 'damage'
  | 'mode'
  | 'price'
  | 'auctionDays'
  | 'auctionHours'
  | 'auctionMinutes'
  | 'pickupLocation'
  | 'pickupWindowStart'
  | 'pickupWindowEnd';

export type FieldErrors = Partial<Record<FieldName, string>>;

// Page order, so focus goes to the first invalid field the user would reach.
export const FIELD_ORDER: FieldName[] = [
  'photos',
  'condition',
  'yearsOwned',
  'damage',
  'title',
  'description',
  'category',
  'dropId',
  'size',
  'mode',
  'price',
  'auctionDays',
  'auctionHours',
  'auctionMinutes',
  'pickupLocation',
  'pickupWindowStart',
  'pickupWindowEnd',
];

export const AUCTION_UNITS = [
  { field: 'auctionDays', label: 'Days', max: 30, seconds: 86400 },
  { field: 'auctionHours', label: 'Hours', max: 23, seconds: 3600 },
  { field: 'auctionMinutes', label: 'Minutes', max: 59, seconds: 60 },
] as const;

function validDurationPart(value: string, max: number) {
  return /^\d+$/.test(value) && Number(value) <= max;
}

export function auctionDurationSeconds(values: SellFormValues): number | null {
  let total = 0;
  for (const { field, max, seconds } of AUCTION_UNITS) {
    if (!validDurationPart(values[field], max)) return null;
    total += Number(values[field]) * seconds;
  }
  return total || null;
}

export function auctionDurationLabel(values: SellFormValues): string {
  if (!auctionDurationSeconds(values)) return '';
  return AUCTION_UNITS.flatMap(({ field, label }) => {
    const count = Number(values[field]);
    const unit = label.toLowerCase();
    return count ? [`${count} ${count === 1 ? unit.slice(0, -1) : unit}`] : [];
  }).join(' ');
}

export const MODE_OPTIONS: Array<{ mode: SellFormValues['mode']; label: string; hint: string }> = [
  { mode: 'fixed', label: 'Fixed price', hint: 'Set an asking price for your item.' },
  { mode: 'auction', label: 'Auction', hint: 'Set a starting bid and an end time.' },
];

export { PICKUP_SPOTS };

export function fieldId(name: FieldName): string {
  return `sell-${name}`;
}

export function errorId(name: FieldName): string {
  return `sell-${name}-error`;
}

function pad(value: number): string {
  return String(value).padStart(2, '0');
}

// Formats a Date as a datetime-local input value in local time.
export function toLocalInputValue(date: Date): string {
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

// datetime-local strings without an offset parse as local time.
export function parseLocalInput(value: string): Date | null {
  if (!value) return null;
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? null : date;
}

export function draftPickupWindow(values: SellFormValues): string | undefined {
  const start = parseLocalInput(values.pickupWindowStart);
  const end = parseLocalInput(values.pickupWindowEnd);
  return start && end && end > start ? formatWindow(values.pickupWindowStart, values.pickupWindowEnd) : undefined;
}

// Tomorrow, 12:00 to 2:00 p.m. local time.
export function defaultPickupWindow(now = new Date()): { start: string; end: string } {
  const start = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1, 12, 0);
  const end = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1, 14, 0);
  return { start: toLocalInputValue(start), end: toLocalInputValue(end) };
}

export function initialValues(): SellFormValues {
  const slot = defaultPickupWindow();
  return {
    title: '',
    description: '',
    category: '',
    dropId: '',
    size: '',
    condition: 'good',
    yearsOwned: '',
    damage: '',
    color: '',
    brand: '',
    mode: 'fixed',
    price: '',
    priceTouched: false,
    auctionDays: '0',
    auctionHours: '1',
    auctionMinutes: '0',
    pickupLocation: '',
    pickupWindowStart: slot.start,
    pickupWindowEnd: slot.end,
  };
}

export const DRAFT_FACT_FIELDS = ['brand', 'color', 'size'] as const;
export type DraftFactField = (typeof DRAFT_FACT_FIELDS)[number];

export function withoutDraftFacts(
  values: SellFormValues,
  draftedFacts: ReadonlySet<DraftFactField>,
): SellFormValues {
  if (!draftedFacts.size) return values;
  const sellerValues = { ...values };
  for (const field of draftedFacts) sellerValues[field] = '';
  return sellerValues;
}

// Replaces the item fields with the draft; keeps pricing and pickup choices.
export function applyDraft(values: SellFormValues, draft: ListingDraft): SellFormValues {
  return {
    ...values,
    title: draft.title,
    description: draft.description,
    // Legacy apparel drafts do not identify a men's or women's subcategory.
    category: SELL_CATEGORIES.find((item) => item.toLowerCase() === draft.category.toLowerCase()) ?? '',
    dropId: draft.suggestedDropId ?? '',
    size: sizeRequired(draft.category) ? values.size || draft.size || '' : '',
    // Filename-based drafts and saved examples have no photo assessment.
    condition: draft.damage !== undefined ? draft.condition : values.condition,
    damage: draft.damage ?? values.damage,
    brand: values.brand || draft.brand || '',
    color: values.color || draft.color || '',
  };
}

export function sizeRequired(category: Category | ''): boolean {
  return ["Women's Clothing & Shoes", "Men's Clothing & Shoes", 'clothing', 't-shirt', 'long-sleeve', 'hoodie', 'crewneck', 'jersey'].includes(category);
}

// Whole dollars only. Returns null for empty or malformed text.
export function parsePrice(text: string): number | null {
  const cleaned = text.trim().replace(/^\$/, '').trim();
  if (!/^\d+(\.\d+)?$/.test(cleaned)) return null;
  return Number(cleaned);
}

export function validate(
  values: SellFormValues,
  priceText: string,
  now = new Date(),
): FieldErrors {
  const errors: FieldErrors = {};
  if (
    values.yearsOwned.trim() &&
    (!/^\d+(\.\d+)?$/.test(values.yearsOwned.trim()) || !Number.isFinite(Number(values.yearsOwned)))
  ) {
    errors.yearsOwned = 'Enter zero or a positive number of years, or leave it blank.';
  }
  if (!MODE_OPTIONS.some((option) => option.mode === values.mode)) {
    errors.mode = 'Choose fixed price or auction.';
  }
  const duration = auctionDurationSeconds(values);
  if (values.mode === 'auction' && duration === null) {
    for (const { field, max } of AUCTION_UNITS) {
      if (!validDurationPart(values[field], max)) errors[field] = `Enter a whole number from 0 to ${max}.`;
    }
    if (!AUCTION_UNITS.some(({ field }) => errors[field])) {
      errors.auctionMinutes = 'Set an auction length of at least one minute.';
    }
  }
  if (!values.title.trim()) errors.title = 'Add a title.';
  if (!values.damage.trim()) errors.damage = 'Describe the damage or enter “None”.';
  if (!values.category) errors.category = 'Choose a subcategory.';
  if (!values.size.trim() && sizeRequired(values.category)) errors.size = 'Pick a size.';

  const price = parsePrice(priceText);
  if (price === null || price < 1) errors.price = 'Enter a price of at least $1.';
  else if (price > 21474836) errors.price = 'Enter a price of at most $21,474,836.';
  else if (!Number.isInteger(price)) errors.price = 'Use whole dollars.';

  if (!values.pickupLocation.trim()) errors.pickupLocation = 'Pick a campus pickup spot.';

  const start = parseLocalInput(values.pickupWindowStart);
  const end = parseLocalInput(values.pickupWindowEnd);
  if (!start) errors.pickupWindowStart = 'Set when the pickup window starts.';
  if (!end) errors.pickupWindowEnd = 'Set when the pickup window ends.';
  if (start && end) {
    if (start.getTime() <= now.getTime()) {
      errors.pickupWindowStart = 'Pick a start time that has not passed.';
    } else if (
      values.mode === 'auction' && duration !== null &&
      start.getTime() < now.getTime() + duration * 1000
    ) {
      errors.pickupWindowStart = 'Start the pickup window after the auction ends.';
    }
    if (end.getTime() <= start.getTime()) {
      errors.pickupWindowEnd = 'The window must end after it starts.';
    }
  }
  return errors;
}

// Item facts travel through the existing description field.
export function listingDescription(values: SellFormValues): string {
  const facts = [];
  if (sizeRequired(values.category) && values.size.trim()) facts.push(`Size: ${values.size.trim()}`);
  if (values.yearsOwned.trim()) facts.push(`Years owned: ${values.yearsOwned.trim()}`);
  if (values.damage.trim()) facts.push(`Known damage: ${values.damage.trim()}`);
  if (values.color.trim()) facts.push(`Color: ${values.color.trim()}`);
  if (values.brand.trim()) facts.push(`Brand: ${values.brand.trim()}`);
  return [values.description.trim(), facts.join('\n')].filter(Boolean).join('\n\n');
}

export function toPublishInput(
  values: SellFormValues,
  priceText: string,
  photos: string[],
): PublishListingInput {
  if (!values.category) throw new Error('Choose a subcategory.');
  const start = parseLocalInput(values.pickupWindowStart);
  const end = parseLocalInput(values.pickupWindowEnd);
  return {
    title: values.title.trim(),
    description: listingDescription(values),
    category: values.category,
    size: sizeRequired(values.category) ? values.size.trim() : null,
    condition: values.condition,
    dropId: values.dropId === '' ? null : values.dropId,
    mode: values.mode,
    price: parsePrice(priceText),
    durationSeconds: values.mode === 'auction' ? auctionDurationSeconds(values) : null,
    photos,
    pickupLocation: values.pickupLocation.trim(),
    pickupWindowStart: start ? start.toISOString() : '',
    pickupWindowEnd: end ? end.toISOString() : '',
  };
}

// Moves focus to the first invalid field in page order. Radio groups are
// fieldsets; focus their checked option.
export function focusFirstInvalid(errors: FieldErrors): void {
  const first = FIELD_ORDER.find((name) => errors[name]);
  if (!first) return;
  const element = document.getElementById(fieldId(first));
  if (!element) return;
  for (let details = element.closest('details'); details; details = details.parentElement?.closest('details') ?? null) {
    details.open = true;
  }
  if (element instanceof HTMLFieldSetElement) {
    const target =
      element.querySelector<HTMLInputElement>('input:checked') ??
      element.querySelector<HTMLInputElement>('input');
    target?.focus();
    return;
  }
  element.focus();
}

export function describedBy(...ids: Array<string | false | null | undefined>): string | undefined {
  const joined = ids.filter(Boolean).join(' ');
  return joined || undefined;
}
