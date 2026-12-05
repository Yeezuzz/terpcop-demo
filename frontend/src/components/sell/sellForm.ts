// Form state, validation, and conversion helpers for the sell flow.
import { PICKUP_SPOTS } from '../../types';
import type {
  Auction,
  Category,
  Condition,
  Listing,
  ListingDraft,
  ListingMode,
  ListingSummary,
  PublishListingInput,
  Size,
} from '../../types';

export interface SellFormValues {
  title: string;
  description: string;
  category: Category;
  // '' means "not from a drop".
  dropId: string;
  // '' means "no size picked yet".
  size: Size | '';
  condition: Condition;
  mode: ListingMode;
  // Raw text of the price field. Only used once the seller has typed a price.
  price: string;
  priceTouched: boolean;
  durationMinutes: number;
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
  | 'mode'
  | 'price'
  | 'durationMinutes'
  | 'pickupLocation'
  | 'pickupWindowStart'
  | 'pickupWindowEnd';

export type FieldErrors = Partial<Record<FieldName, string>>;

// Page order, so focus goes to the first invalid field the user would reach.
export const FIELD_ORDER: FieldName[] = [
  'photos',
  'title',
  'description',
  'category',
  'dropId',
  'size',
  'condition',
  'mode',
  'price',
  'durationMinutes',
  'pickupLocation',
  'pickupWindowStart',
  'pickupWindowEnd',
];

export const DURATION_OPTIONS = [
  { minutes: 1, label: '1 minute (rehearsal)' },
  { minutes: 2, label: '2 minutes (demo)' },
  { minutes: 60, label: '1 hour' },
  { minutes: 1440, label: '1 day' },
] as const;

export const MODE_OPTIONS: Array<{ mode: ListingMode; label: string; hint: string }> = [
  { mode: 'free', label: 'Free claim', hint: 'Giveaway items stay free. First claim wins.' },
  { mode: 'fixed', label: 'Fixed price', hint: 'Ordinary merch. First reservation wins.' },
  { mode: 'auction', label: 'Auction', hint: 'Vintage items and collectibles. Highest bid wins.' },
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
    category: 't-shirt',
    dropId: '',
    size: '',
    condition: 'good',
    mode: 'fixed',
    price: '',
    priceTouched: false,
    durationMinutes: 2,
    pickupLocation: '',
    pickupWindowStart: slot.start,
    pickupWindowEnd: slot.end,
  };
}

// Replaces the item fields with the draft; keeps pricing and pickup choices.
export function applyDraft(values: SellFormValues, draft: ListingDraft): SellFormValues {
  return {
    ...values,
    title: draft.title,
    description: draft.description,
    category: draft.category,
    dropId: draft.suggestedDropId ?? '',
    size: draft.size ?? '',
    condition: draft.condition,
  };
}

// Hats and "other" items may have no size; clothing needs one.
export function sizeRequired(category: Category): boolean {
  return !['hat', 'other', 'electronics', 'furniture', 'textbooks'].includes(category);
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
  if (!values.title.trim()) errors.title = 'Add a title.';
  if (values.size === '' && sizeRequired(values.category)) errors.size = 'Pick a size.';

  if (values.mode !== 'free') {
    const price = parsePrice(priceText);
    if (price === null || price < 1) errors.price = 'Enter a price of at least $1.';
    else if (!Number.isInteger(price)) errors.price = 'Use whole dollars.';
  }

  if (!values.pickupLocation) errors.pickupLocation = 'Pick a campus pickup spot.';

  const start = parseLocalInput(values.pickupWindowStart);
  const end = parseLocalInput(values.pickupWindowEnd);
  if (!start) errors.pickupWindowStart = 'Set when the pickup window starts.';
  if (!end) errors.pickupWindowEnd = 'Set when the pickup window ends.';
  if (start && end) {
    if (start.getTime() <= now.getTime()) {
      errors.pickupWindowStart = 'Pick a start time that has not passed.';
    } else if (
      values.mode === 'auction' &&
      start.getTime() < now.getTime() + values.durationMinutes * 60_000
    ) {
      errors.pickupWindowStart = 'Start the pickup window after the auction ends.';
    }
    if (end.getTime() <= start.getTime()) {
      errors.pickupWindowEnd = 'The window must end after it starts.';
    }
  }
  return errors;
}

export function toPublishInput(
  values: SellFormValues,
  priceText: string,
  photo: string | null,
): PublishListingInput {
  const start = parseLocalInput(values.pickupWindowStart);
  const end = parseLocalInput(values.pickupWindowEnd);
  return {
    title: values.title.trim(),
    description: values.description.trim(),
    category: values.category,
    size: values.size === '' ? null : values.size,
    condition: values.condition,
    dropId: values.dropId === '' ? null : values.dropId,
    mode: values.mode,
    price: values.mode === 'free' ? null : parsePrice(priceText),
    durationMinutes: values.mode === 'auction' ? values.durationMinutes : null,
    photos: photo ? [photo] : [],
    pickupLocation: values.pickupLocation,
    pickupWindowStart: start ? start.toISOString() : '',
    pickupWindowEnd: end ? end.toISOString() : '',
  };
}

// A fake summary so the review step can show the card buyers will see.
export function previewSummary(
  values: SellFormValues,
  priceText: string,
  photo: string | null,
): ListingSummary {
  const input = toPublishInput(values, priceText, photo);
  const price = input.price !== null && Number.isFinite(input.price) ? input.price : null;
  const listing: Listing = {
    id: 'sell-preview',
    dropId: input.dropId,
    sellerId: 'preview',
    title: input.title || 'Untitled item',
    description: input.description,
    category: input.category,
    size: input.size,
    condition: input.condition,
    mode: input.mode,
    price,
    status: 'active',
    isDemo: true,
    photos: input.photos,
    pickupLocation: input.pickupLocation,
    pickupWindowStart: input.pickupWindowStart,
    pickupWindowEnd: input.pickupWindowEnd,
    createdAt: new Date().toISOString(),
  };
  const auction: Auction | null =
    input.mode === 'auction'
      ? {
          listingId: listing.id,
          startingPrice: price ?? 0,
          deadline: new Date(Date.now() + values.durationMinutes * 60_000).toISOString(),
          currentHighBid: null,
          leaderId: null,
          closed: false,
        }
      : null;
  return { listing, auction };
}

// Moves focus to the first invalid field in page order. Radio groups are
// fieldsets; focus their checked option.
export function focusFirstInvalid(errors: FieldErrors): void {
  const first = FIELD_ORDER.find((name) => errors[name]);
  if (!first) return;
  const element = document.getElementById(fieldId(first));
  if (!element) return;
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
