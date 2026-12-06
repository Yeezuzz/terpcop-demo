import { getAccessToken, getAuthUserId, getCurrentUserId, getProfile } from '../session';
import {
  ApiError, CATEGORIES, CONDITIONS,
  type ApiErrorCode, type Auction, type AuctionState, type Listing, type ListingDetails,
  type ListingSummary, type ListListingsParams, type Pickup, type PickupDetails,
  type PublishListingInput,
} from '../types';

interface CatalogRow {
  id: number | string;
  seller_id: number | string;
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
  created_at: string;
  photos?: Array<{ id: string; url: string; position: number }>;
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

interface PickupRow {
  pickup_location: string | null;
  pickup_start: string | null;
  pickup_end: string | null;
}

interface PurchaseRow extends PickupRow {
  buyer_id: string;
  amount_cents: number;
  created_at: string;
}

const cache = new Map<string, ListingSummary>();
const fieldNames: Record<string, string> = {
  asking_price: 'price',
  auction_deadline: 'durationMinutes',
  sale_mode: 'mode',
  pickup_location: 'pickupLocation',
  pickup_start: 'pickupWindowStart',
  pickup_end: 'pickupWindowEnd',
};

async function request<T>(path: string, method = 'GET', body?: object): Promise<T> {
  const token = await getAccessToken();
  let response: Response;
  try {
    response = await fetch(`/api${path}`, {
      method,
      headers: {
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
        ...(body ? { 'Content-Type': 'application/json' } : {}),
      },
      body: body ? JSON.stringify(body) : undefined,
      cache: 'no-store',
    });
  } catch {
    throw new ApiError('UNAVAILABLE', 'Could not reach the live backend.');
  }
  const data = await response.json().catch(() => null);
  if (response.ok && response.status === 204) return undefined as T;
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
  const listing: Listing = {
    id: catalogId(row.id), commerceListingId: row.commerce_listing_id,
    catalogStatus: row.status, sellerId: catalogId(row.seller_id),
    title: row.title, description: row.description ?? '',
    category: CATEGORIES.find((category) => category.toLowerCase() === row.category?.toLowerCase()) ?? (row.category || 'Other'),
    condition: CONDITIONS.find((condition) => condition === row.condition.toLowerCase()) ?? 'good',
    mode, price: mode === 'free' ? null : row.price_cents === null ? Number(row.asking_price) : row.price_cents / 100,
    status, isDemo: false, photos: (row.photos ?? []).map((photo) => photo.url),
    photoItems: row.photos ?? [], size: null, dropId: null,
    pickupLocation: '', pickupWindowStart: '', pickupWindowEnd: '', createdAt: row.created_at,
  };
  const auction: Auction | null = mode === 'auction' && row.auction_deadline ? {
    listingId: listing.id, startingPrice: listing.price ?? 0, deadline: row.auction_deadline,
    currentHighBid: null, leaderId: null, closed: status === 'ended',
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
  return { ...data, drop: null, seller: getProfile(listing.sellerId), pickupId: null };
}

export async function publishListing(input: PublishListingInput): Promise<Listing> {
  const capitalized = (value: string) => value[0].toUpperCase() + value.slice(1);
  const auctionDeadline = input.mode === 'auction'
    ? new Date(Date.now() + (input.durationMinutes ?? 0) * 60_000).toISOString()
    : undefined;
  const token = await getAccessToken();
  const authUserId = getAuthUserId();
  const { key, url } = {
    key: import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY as string,
    url: (import.meta.env.VITE_SUPABASE_URL as string | undefined)?.replace(/\/$/, ''),
  };
  if (!token || !authUserId || !key || !url) throw new ApiError('AUTH_REQUIRED', 'Sign in before publishing.');
  const paths: string[] = [];
  async function removeUnattachedPhotos() {
    if (!paths.length) return;
    try {
      await fetch(`${url}/storage/v1/object/listing-photos`, {
        method: 'DELETE',
        headers: { apikey: key, Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ prefixes: paths }),
      });
    } catch {
      // The listing request's error remains primary; an operator can clean up
      // any orphaned object if Supabase Storage is unreachable as well.
    }
  }

  try {
    for (const dataUrl of input.photos) {
      const blob = await (await fetch(dataUrl)).blob();
      const path = `${authUserId}/${crypto.randomUUID()}.jpg`;
      const response = await fetch(`${url}/storage/v1/object/listing-photos/${path.split('/').map(encodeURIComponent).join('/')}`, {
        method: 'POST',
        headers: {
          apikey: key,
          Authorization: `Bearer ${token}`,
          'Content-Type': 'image/jpeg',
          'x-upsert': 'false',
        },
        body: blob,
      });
      if (!response.ok) throw new ApiError('UNAVAILABLE', 'Could not upload a listing photo. Check your session and retry.');
      paths.push(path);
    }
    const row = await request<CatalogRow>('/listings', 'POST', {
      title: input.title, description: input.description,
      category: capitalized(input.category), condition: capitalized(input.condition),
      asking_price: (input.price ?? 0).toFixed(2),
      classification: input.mode === 'free' ? 'giveaway' : 'paid',
      sale_mode: input.mode === 'free' ? 'claim' : input.mode,
      auction_deadline: auctionDeadline, pickup_location: input.pickupLocation,
      pickup_start: input.pickupWindowStart, pickup_end: input.pickupWindowEnd,
      photos: paths,
    });
    return summary(row).listing;
  } catch (error) {
    await removeUnattachedPhotos();
    throw error;
  }
}

export async function deleteListing(id: string): Promise<'deleted' | 'archived'> {
  const result = await request<{ status: 'deleted' | 'archived' }>(catalogPath(id), 'DELETE');
  return result.status;
}

export function deleteListingPhoto(id: string, photoId: string): Promise<void> {
  return request<void>(`${catalogPath(id)}/photos/${encodeURIComponent(photoId)}`, 'DELETE');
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

function pickupData(listing: Listing, row: PickupRow, buyerId: string, amount: number | null): Pickup {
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
  const isSeller = getCurrentUserId() === listing.sellerId;
  const buyerId = isSeller ? 'pickup-buyer' : getCurrentUserId();
  const amount = listing.mode === 'auction' ? (await getAuctionState(id)).auction.currentHighBid : listing.price;
  return { listing, pickup: pickupData(listing, row, buyerId, amount),
    seller: isSeller ? getProfile(listing.sellerId) : { id: listing.sellerId, name: 'the seller', roleLabel: '' },
    buyer: isSeller ? { id: buyerId, name: 'the buyer', roleLabel: '' } : getProfile(buyerId) };
}

export async function acquire(id: string, mode: 'buy' | 'claim'): Promise<Pickup> {
  const { listing } = cache.get(id) ?? await readCatalog(id);
  const row = await request<PurchaseRow>(`/listings/${uuid(listing)}/${mode}`, 'POST');
  return { ...pickupData(listing, row, getCurrentUserId(), row.amount_cents / 100), createdAt: row.created_at };
}
