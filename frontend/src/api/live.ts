import { getAccessToken, getCurrentUserId } from '../session';
import { isSoldListing } from '../listingNavigation';
import { DEMO_LISTING_NOTICE, sampleRetailOffer } from '../retailComparison';
import {
  ApiError, CATEGORIES, CONDITIONS,
  type ApiErrorCode, type Auction, type AuctionState, type BuyerOrder, type Condition, type Listing, type ListingDetails,
  type ListingSummary, type ListListingsParams, type Pickup, type PickupDetails,
  type DraftFacts, type ListingDraft, type LivePriceInput, type LivePriceQuote, type PublishListingInput,
  type RetailOffer,
} from '../types';

interface RetailOfferRow {
  amount_cents: number;
  source_label: string;
  source_url: string;
  checked_on: string;
}

interface CatalogRow {
  photos?: string[];
  retail_comparison?: RetailOfferRow | null;
  id: number | string;
  seller_id: number | string;
  seller_name?: string;
  commerce_listing_id: string | null;
  title: string;
  description: string | null;
  category: string;
  condition: string;
  asking_price: number | string;
  price_cents: number | null;
  sale_mode: 'fixed' | 'auction' | 'claim' | null;
  status: string;
  auction_deadline: string | null;
  auction_current_bid_cents?: number | null;
  created_at: string;
}

interface AuctionRow {
  deadline: string;
  server_time: string;
  current_bid_cents: number | null;
  minimum_bid_cents: number;
  status: NonNullable<AuctionState['phase']>;
  caller_status: NonNullable<AuctionState['callerStatus']>;
  purchase_id: string | null;
}

interface PickupWindowRow {
  pickup_location: string | null;
  pickup_start: string | null;
  pickup_end: string | null;
}

interface PickupRow extends PickupWindowRow {
  seller: { id: string; name: string };
  buyer: { id: string; name: string };
}

interface PurchaseRow extends PickupWindowRow {
  buyer_id: string;
  amount_cents: number;
  created_at: string;
}

const cache = new Map<string, ListingSummary>();
const fieldNames: Record<string, string> = {
  asking_price: 'price',
  auction_duration_seconds: 'auctionMinutes',
  sale_mode: 'mode',
  pickup_location: 'pickupLocation',
  pickup_start: 'pickupWindowStart',
  pickup_end: 'pickupWindowEnd',
};

async function request<T>(path: string, method = 'GET', body?: object, signal?: AbortSignal): Promise<T> {
  const token = getAccessToken();
  const multipart = body instanceof FormData;
  let response: Response;
  try {
    response = await fetch(`/api${path}`, {
      method,
      headers: {
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
        ...(body && !multipart ? { 'Content-Type': 'application/json' } : {}),
      },
      body: multipart ? body : body ? JSON.stringify(body) : undefined,
      cache: 'no-store',
      signal,
    });
  } catch {
    throw new ApiError('UNAVAILABLE', 'Could not reach the live backend.');
  }
  const data = await response.json().catch(() => null);
  if (response.ok && data !== null) return data as T;
  const detail = data?.detail;
  if (Array.isArray(detail)) {
    const fields = Object.fromEntries(detail.map((entry) => {
      const field = String(entry.loc?.at(-1) ?? '');
      return [fieldNames[field] ?? field, String(entry.msg ?? 'Invalid value')];
    }));
    throw new ApiError('VALIDATION_ERROR', detail[0]?.msg ?? 'Check the submitted fields.', { fields });
  }
  const message = typeof detail === 'string' ? detail : detail?.message ?? (
    response.ok ? 'The live backend returned an invalid response.' : `Live request failed (${response.status}).`
  );
  if (typeof detail?.minimum_bid_cents === 'number') {
    throw new ApiError('BID_TOO_LOW', message, { minimumBid: detail.minimum_bid_cents / 100 });
  }
  const specific: Record<string, ApiErrorCode> = {
    'Sellers cannot bid': 'SELLER_CANNOT_BID',
    'Auction ended': 'AUCTION_ENDED',
    'Auction is still open': 'AUCTION_NOT_ENDED',
    'Listing already acquired': 'ALREADY_CLAIMED',
    'Sellers cannot acquire their listing': 'SELLER_CANNOT_CLAIM',
  };
  const status: Record<number, ApiErrorCode> = {
    401: 'AUTH_REQUIRED', 403: 'FORBIDDEN', 404: 'NOT_FOUND', 422: 'VALIDATION_ERROR',
  };
  throw new ApiError(specific[message] ?? status[response.status] ?? 'UNAVAILABLE', message);
}

export async function draftFromPhoto(file: Blob, facts: DraftFacts, signal: AbortSignal): Promise<ListingDraft> {
  const form = new FormData();
  form.append('photo', file, 'cover');
  form.append('facts', JSON.stringify(facts));
  return request<ListingDraft>('/drafts', 'POST', form, signal);
}

function retailOffer(row: RetailOfferRow): RetailOffer {
  return { amountCents: row.amount_cents, sourceLabel: row.source_label, sourceUrl: row.source_url, checkedOn: row.checked_on };
}

export async function getCurrentPrices(item: LivePriceInput, signal: AbortSignal): Promise<LivePriceQuote> {
  type QuoteRow = Omit<LivePriceQuote, 'comparison'> & { comparison?: { offer: RetailOfferRow; token: string } };
  const { comparison, ...quote } = await request<QuoteRow>('/price-suggestions', 'POST', item, signal);
  return { ...quote, comparison: comparison && { offer: retailOffer(comparison.offer), token: comparison.token } };
}

function catalogId(value: CatalogRow['id']): string {
  if (typeof value === 'number' && !Number.isSafeInteger(value)) {
    throw new ApiError('UNAVAILABLE', 'The catalog returned an ID outside JavaScript’s safe integer range.');
  }
  return String(value);
}

function summary(row: CatalogRow): ListingSummary {
  const mode = row.sale_mode === 'auction' ? 'auction' : row.sale_mode === 'claim' ? 'free' : 'fixed';
  const status = row.status === 'Available' ? 'active' : row.status === 'Sold' && mode === 'free' ? 'claimed'
    : row.status === 'Sold' && mode === 'fixed' ? 'reserved' : 'ended';
  const description = row.description ?? '';
  const isDemo = description.startsWith(DEMO_LISTING_NOTICE);
  const price = mode === 'free' ? null : row.price_cents === null ? Number(row.asking_price) : row.price_cents / 100;
  const listing: Listing = {
    id: catalogId(row.id), commerceListingId: row.commerce_listing_id,
    catalogStatus: row.status, sellerId: catalogId(row.seller_id),
    sellerName: row.seller_name,
    title: row.title, description,
    category: CATEGORIES.find((category) => category.toLowerCase() === row.category?.toLowerCase()) ?? (row.category || 'Other'),
    condition: CONDITIONS.find((condition) => condition === row.condition.toLowerCase()) ?? 'good',
    mode, price,
    retailComparison: row.retail_comparison ? retailOffer(row.retail_comparison) : sampleRetailOffer({ isDemo, status, mode, price }),
    status, isDemo, photos: row.photos ?? [], size: null, dropId: null,
    pickupLocation: '', pickupWindowStart: '', pickupWindowEnd: '', createdAt: row.created_at,
  };
  const auction: Auction | null = mode === 'auction' && row.auction_deadline ? {
    listingId: listing.id, startingPrice: listing.price ?? 0, deadline: row.auction_deadline,
    currentHighBid: row.auction_current_bid_cents == null ? null : row.auction_current_bid_cents / 100,
    leaderId: null, closed: status === 'ended',
  } : null;
  const result = { listing, auction };
  cache.set(listing.id, result);
  return result;
}

function catalogPath(id: string): string {
  if (!/^\d+$/.test(id)) throw new ApiError('NOT_FOUND', 'Catalog listing not found.');
  return `/listings/${id}`;
}

async function readCatalog(id: string): Promise<ListingSummary> {
  return summary(await request<CatalogRow>(catalogPath(id)));
}

function uuid(listing: Listing): string {
  if (!listing.commerceListingId) throw new ApiError('INVALID_MODE', 'This listing has no live commerce controls.');
  return listing.commerceListingId;
}

export async function listListings(params: ListListingsParams): Promise<ListingSummary[]> {
  if (params.dropId || params.size) return [];
  const query = new URLSearchParams();
  if (params.q) query.set('q', params.q);
  if (!params.includeInactive) query.set('status', 'Available');
  const rows = await request<CatalogRow[]>(`/listings?${query}`);
  return rows.slice(0, params.limit).map(summary);
}

export async function getListing(id: string): Promise<ListingDetails> {
  const data = await readCatalog(id);
  const { listing } = data;
  let pickupId: string | null = null;
  if (listing.commerceListingId && getAccessToken() && isSoldListing(data)) {
    try {
      // History opens this detail page. Only the participant-only endpoint can
      // confirm whether this caller can open the sold item's pickup card.
      await request<PickupRow>(`/listings/${uuid(listing)}/pickup`);
      pickupId = listing.id;
    } catch (error) {
      // Other shoppers get no pickup access; the page hides sold listings.
      // Unexpected failures must remain retryable instead of hiding the link.
      if (!(error instanceof ApiError) || !['FORBIDDEN', 'NOT_FOUND'].includes(error.code)) throw error;
    }
  }
  return { ...data, drop: null,
    seller: { id: listing.sellerId, name: listing.sellerName ?? 'Unknown user', roleLabel: '' }, pickupId };
}

// Exact catalog spellings; the hosted Listings table checks condition case-sensitively.
const CATALOG_CONDITIONS: Record<Condition, string> = {
  new: 'New', 'like new': 'Like New', good: 'Good', fair: 'Fair',
};

export async function publishListing(input: PublishListingInput, draftId: string): Promise<Listing> {
  const capitalized = (value: string) => value[0].toUpperCase() + value.slice(1);
  const form = new FormData();
  form.append('draft_id', draftId);
  form.append('listing', JSON.stringify({
    title: input.title, description: input.description,
    category: capitalized(input.category), condition: CATALOG_CONDITIONS[input.condition],
    asking_price: (input.price ?? 0).toFixed(2),
    retail_comparison_token: input.retailComparisonToken,
    classification: input.mode === 'free' ? 'giveaway' : 'paid',
    sale_mode: input.mode === 'free' ? 'claim' : input.mode,
    auction_duration_seconds: input.mode === 'auction' ? input.durationSeconds : undefined,
    pickup_location: input.pickupLocation,
    pickup_start: input.pickupWindowStart, pickup_end: input.pickupWindowEnd,
  }));
  for (const url of input.photos) {
    // The picker has already resized these local JPEG previews in gallery order.
    const photo = await (await fetch(url)).blob();
    form.append('photos', photo, 'photo.jpg');
  }
  const row = await request<CatalogRow>('/listings/with-photos', 'POST', form, AbortSignal.timeout(90_000));
  return summary(row).listing;
}

async function auctionRequest(id: string, suffix = '', method = 'GET', body?: object): Promise<AuctionState> {
  const { listing } = cache.get(id) ?? await readCatalog(id);
  const row = await request<AuctionRow>(`/auctions/${uuid(listing)}${suffix}`, method, body);
  const closed = row.status === 'closed';
  const isSeller = listing.sellerId === getCurrentUserId();
  return {
    listingId: id, sellerId: listing.sellerId,
    auction: {
      listingId: id, startingPrice: listing.price ?? 0, deadline: row.deadline,
      currentHighBid: row.current_bid_cents === null ? null : row.current_bid_cents / 100,
      leaderId: null, closed,
    },
    bids: [], minimumBid: row.minimum_bid_cents / 100,
    ended: row.status !== 'open', phase: row.status, callerStatus: row.caller_status,
    pickupId: closed && (row.purchase_id || (isSeller && row.current_bid_cents !== null)) ? id : null,
    serverTime: row.server_time,
  };
}

export const getAuctionState = (id: string) => auctionRequest(id);
export const closeAuction = (id: string) => auctionRequest(id, '/finalize', 'POST');

export function placeBid(id: string, amount: number): Promise<AuctionState> {
  const cents = Math.round(amount * 100);
  if (!Number.isSafeInteger(cents) || cents <= 0 || cents > 2147483647) {
    throw new ApiError('VALIDATION_ERROR', 'Enter a valid bid amount.');
  }
  return auctionRequest(id, '/bids', 'POST', { amount_cents: cents });
}

function pickupData(listing: Listing, row: PickupWindowRow, buyerId: string, amount: number | null): Pickup {
  return {
    id: listing.id, listingId: listing.id, sellerId: listing.sellerId, buyerId,
    location: row.pickup_location ?? 'Location TBD',
    windowStart: row.pickup_start ?? '', windowEnd: row.pickup_end ?? '',
    amount, mode: listing.mode, createdAt: listing.createdAt,
  };
}

export async function getPickup(id: string): Promise<PickupDetails> {
  const { listing } = await readCatalog(id);
  const row = await request<PickupRow>(`/listings/${uuid(listing)}/pickup`);
  const amount = listing.mode === 'auction' ? (await getAuctionState(id)).auction.currentHighBid : listing.price;
  return { listing, pickup: pickupData(listing, row, row.buyer.id, amount),
    seller: { ...row.seller, roleLabel: '' }, buyer: { ...row.buyer, roleLabel: '' } };
}

interface PurchaseHistoryRow {
  purchase_id: string;
  listing_id: number | string | null;
  pickup_id: number | string | null;
  title: string;
  photos: string[];
  seller_name: string | null;
  amount_cents: number;
  source: BuyerOrder['source'];
  payment_label: string;
  pickup_location: string | null;
  pickup_start: string | null;
  pickup_end: string | null;
  created_at: string;
}

// Seller history: GET /me for the signed-in profile, then its catalog listings.
export async function listMyListings(): Promise<ListingSummary[]> {
  const me = await request<{ id: number | string }>('/me');
  const rows = await request<CatalogRow[]>(`/users/${encodeURIComponent(catalogId(me.id))}/listings`);
  // Catalog rows carry only the starting price, so read each auction's current bid.
  return Promise.all(rows.map(summary).map(async (item) => {
    item = { ...item, pickupId: isSoldListing(item) && item.listing.commerceListingId ? item.listing.id : null };
    if (!item.auction || !item.listing.commerceListingId) return item;
    try {
      const { auction } = await getAuctionState(item.listing.id);
      return { ...item, auction: { ...item.auction, currentHighBid: auction.currentHighBid, closed: auction.closed } };
    } catch {
      return item;
    }
  }));
}

// Buyer history: fixed buys, free claims and auctions won by the signed-in user.
export async function listMyOrders(): Promise<BuyerOrder[]> {
  const rows = await request<PurchaseHistoryRow[]>('/me/purchases');
  return rows.map((row) => ({
    id: row.purchase_id,
    listingId: row.listing_id === null ? null : catalogId(row.listing_id),
    pickupId: row.pickup_id === null ? null : catalogId(row.pickup_id),
    title: row.title,
    photos: row.photos ?? [],
    source: row.source,
    amount: row.amount_cents / 100,
    sellerName: row.seller_name ?? 'Unknown user',
    location: row.pickup_location ?? 'Location TBD',
    windowStart: row.pickup_start ?? '',
    windowEnd: row.pickup_end ?? '',
    status: row.payment_label,
    createdAt: row.created_at,
  }));
}

export async function acquire(id: string, mode: 'buy' | 'claim'): Promise<Pickup> {
  const { listing } = cache.get(id) ?? await readCatalog(id);
  const row = await request<PurchaseRow>(`/listings/${uuid(listing)}/${mode}`, 'POST');
  return { ...pickupData(listing, row, getCurrentUserId(), row.amount_cents / 100), createdAt: row.created_at };
}
