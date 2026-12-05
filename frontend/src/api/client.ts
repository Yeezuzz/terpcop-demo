import { getAccessToken, getSession } from '../auth/session';
import { ApiError } from '../types';
import type {
  AuctionState,
  Drop,
  Listing,
  ListingDetails,
  ListingDefaults,
  ListingSummary,
  ListListingsParams,
  Pickup,
  PickupDetails,
  PriceSuggestion,
  PriceSuggestionParams,
  PublishListingInput,
} from '../types';
import { apiRequest } from './http';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type RawRow = Record<string, any>; // FastAPI row projections are normalized by the adapter.

function publicPhotoUrl(path: string): string {
  const base = (import.meta.env.VITE_SUPABASE_URL as string | undefined)?.replace(/\/$/, '');
  if (!base || /^https?:\/\//i.test(path)) return path;
  return `${base}/storage/v1/object/public/listing-photos/${path
    .split('/')
    .map(encodeURIComponent)
    .join('/')}`;
}

function asDrop(row: RawRow | null): Drop | null {
  if (!row) return null;
  return {
    id: String(row.id),
    name: row.name,
    date: row.date ?? 'TBD',
    sourceUrl: row.source_url ?? null,
    status: row.status,
    heroImage: row.hero_image ?? null,
    details: row.details ?? null,
    isPlaceholder: Boolean(row.is_placeholder),
  };
}

function modeOf(row: RawRow): Listing['mode'] {
  if (row.sale_mode === 'claim' || row.classification === 'giveaway') return 'free';
  if (row.sale_mode === 'auction' || row.selling_type === 'AUCTION') return 'auction';
  return 'fixed';
}

function statusOf(row: RawRow, mode: Listing['mode']): Listing['status'] {
  if (row.status === 'Available') return 'active';
  if (row.status === 'Sold') return mode === 'free' ? 'claimed' : 'reserved';
  if (row.status === 'Pending') return 'reserved';
  return 'ended';
}

function asListing(row: RawRow): Listing {
  const mode = modeOf(row);
  const photos = Array.isArray(row.photos) ? row.photos.map((path: string) => publicPhotoUrl(path)) : [];
  return {
    id: String(row.id),
    commerceId: row.commerce_listing_id ? String(row.commerce_listing_id) : null,
    dropId: row.drop_id ?? null,
    sellerId: String(row.seller_id),
    title: row.title,
    description: row.description ?? '',
    category: row.category,
    size: row.size ?? null,
    condition: row.condition,
    mode,
    price: mode === 'free' ? null : Number(row.asking_price ?? Number(row.price_cents ?? 0) / 100),
    status: statusOf(row, mode),
    isDemo: false,
    photos,
    pickupLocation: row.pickup_location ?? '',
    pickupWindowStart: row.pickup_start ?? '',
    pickupWindowEnd: row.pickup_end ?? '',
    createdAt: row.created_at,
  };
}

function asAuction(row: RawRow | null, listing?: Listing): ListingSummary['auction'] {
  if (!row?.auction_deadline) return null;
  return {
    listingId: String(row.commerce_listing_id ?? row.listing_id),
    startingPrice: Number(row.price_cents ?? Math.round((listing?.price ?? 0) * 100)) / 100,
    deadline: row.auction_deadline,
    currentHighBid:
      row.current_bid_cents == null ? null : Number(row.current_bid_cents) / 100,
    leaderId: null,
    closed: row.commerce_status === 'closed',
  };
}

function asListingSummary(row: RawRow): ListingSummary {
  const listing = asListing(row);
  return { listing, auction: asAuction(row, listing) };
}

function asPickupDetails(row: RawRow): PickupDetails {
  const listingMode: Listing['mode'] = row.source === 'claim' ? 'free' : row.sale_mode;
  const listing: Listing = {
    id: String(row.catalog_listing_id ?? row.listing_id),
    commerceId: String(row.listing_id),
    dropId: row.drop_id ?? null,
    sellerId: String(row.seller_profile_id),
    title: row.title ?? 'Marketplace item',
    description: row.description ?? '',
    category: row.category ?? 'other',
    size: row.size ?? null,
    condition: row.condition ?? 'good',
    mode: listingMode,
    price: listingMode === 'free' ? null : Number(row.asking_price ?? Number(row.price_cents ?? 0) / 100),
    status: row.source === 'claim' ? 'claimed' : row.source === 'fixed' ? 'reserved' : 'ended',
    isDemo: false,
    photos: Array.isArray(row.photos) ? row.photos.map((path: string) => publicPhotoUrl(path)) : [],
    pickupLocation: row.pickup_location ?? '',
    pickupWindowStart: row.pickup_start ?? '',
    pickupWindowEnd: row.pickup_end ?? '',
    createdAt: row.listing_created_at ?? row.created_at,
  };
  return {
    pickup: {
      id: String(row.id),
      listingId: listing.id,
      sellerId: String(row.seller_profile_id),
      buyerId: String(row.buyer_profile_id),
      location: row.pickup_location ?? '',
      windowStart: row.pickup_start ?? '',
      windowEnd: row.pickup_end ?? '',
      amount: row.amount_cents === 0 ? null : Number(row.amount_cents) / 100,
      mode: listingMode,
      createdAt: row.created_at,
    },
    listing,
    seller: { id: String(row.seller_profile_id), name: row.seller_username, roleLabel: '' },
    buyer: { id: String(row.buyer_profile_id), name: row.buyer_username, roleLabel: '' },
  };
}

export async function listDrops(): Promise<Drop[]> {
  const rows = await apiRequest<RawRow[]>('/drops');
  return rows.map((row) => asDrop(row) as Drop);
}

export async function getDrop(dropId: string): Promise<Drop> {
  return (asDrop(await apiRequest<RawRow>(`/drops/${encodeURIComponent(dropId)}`)) as Drop);
}

export async function listListings(
  params: ListListingsParams = {},
): Promise<ListingSummary[]> {
  const query = new URLSearchParams();
  if (params.dropId) query.set('drop_id', params.dropId);
  if (params.q) query.set('q', params.q);
  if (params.size) query.set('size', params.size);
  if (params.includeInactive) query.set('include_inactive', 'true');
  if (params.limit !== undefined) query.set('limit', String(params.limit));
  const rows = await apiRequest<RawRow[]>(`/listings${query.size ? `?${query}` : ''}`);
  return rows.map(asListingSummary);
}

export async function getListing(listingId: string): Promise<ListingDetails> {
  const row = await apiRequest<RawRow>(`/listings/${encodeURIComponent(listingId)}`);
  const listing = asListing(row);
  let pickupId: string | null = null;
  if (listing.commerceId && (await getAccessToken())) {
    try {
      const pickup = await apiRequest<RawRow>(`/listings/${listing.commerceId}/pickup`);
      pickupId = pickup.id ? String(pickup.id) : null;
    } catch (error) {
      if (
        !(error instanceof ApiError) ||
        !['NOT_FOUND', 'UNAUTHORIZED', 'FORBIDDEN'].includes(error.code)
      ) throw error;
    }
  }
  return {
    listing,
    auction: asAuction(row, listing),
    drop: asDrop(
      row.drop_id
        ? {
            id: row.drop_id,
            name: row.drop_name,
            date: row.drop_event_date ? String(row.drop_event_date).slice(0, 10) : 'TBD',
            source_url: row.drop_source_url,
            status: row.drop_status,
            hero_image: row.drop_hero_image,
            details: row.drop_details,
            is_placeholder: row.drop_is_placeholder,
          }
        : null,
    ),
    seller: {
      id: String(row.seller_id),
      name: row.seller_username ?? 'TerpCop seller',
      roleLabel: '',
    },
    pickupId,
  };
}

export async function initializeListingFromPhoto(_file: File): Promise<ListingDefaults> {
  void _file;
  return {
    title: '',
    description: '',
    category: 't-shirt',
    size: null,
    condition: 'good',
  };
}

export async function getPriceSuggestion(
  params: PriceSuggestionParams,
): Promise<PriceSuggestion> {
  const query = new URLSearchParams({ category: params.category });
  if (params.dropId) query.set('drop_id', params.dropId);
  if (params.size) query.set('size', params.size);
  const row = await apiRequest<RawRow>(`/price-suggestions?${query}`);
  return {
    amount: row.amount == null ? null : Number(row.amount),
    sampleCount: Number(row.sample_count),
    sampleListingIds: (row.sample_listing_ids ?? []).map(String),
  };
}

async function uploadPhoto(file: File): Promise<string> {
  const session = await getSession();
  const token = session?.accessToken;
  if (!session || !token) throw new ApiError('UNAUTHORIZED', 'Sign in to publish a listing.');
  const base = (import.meta.env.VITE_SUPABASE_URL as string | undefined)?.replace(/\/$/, '');
  const key = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY as string | undefined;
  if (!base || !key) throw new Error('Supabase Storage is not configured.');
  const safeName = file.name.replace(/[^a-zA-Z0-9._-]/g, '-').slice(-80) || 'item-photo';
  const path = `${session.userId}/${crypto.randomUUID()}-${safeName}`;
  const encodedPath = path.split('/').map(encodeURIComponent).join('/');
  const response = await fetch(`${base}/storage/v1/object/listing-photos/${encodedPath}`, {
    method: 'POST',
    headers: {
      apikey: key,
      Authorization: `Bearer ${token}`,
      'Content-Type': file.type || 'application/octet-stream',
      'x-upsert': 'false',
    },
    body: file,
  });
  if (!response.ok) throw new Error('Could not upload the listing photo. Try again.');
  return path;
}

export async function publishListing(
  input: PublishListingInput,
  photo?: File,
): Promise<Listing> {
  const photoPaths = photo ? [await uploadPhoto(photo)] : [];
  const saleMode = input.mode === 'free' ? 'claim' : input.mode;
  const price = input.mode === 'free' ? '0.00' : Number(input.price ?? 0).toFixed(2);
  const deadline =
    input.mode === 'auction'
      ? new Date(Date.now() + Number(input.durationMinutes ?? 1) * 60_000).toISOString()
      : null;
  try {
    const row = await apiRequest<RawRow>('/listings', {
      method: 'POST',
      authenticated: true,
      body: JSON.stringify({
        title: input.title,
        description: input.description,
        category: input.category,
        size: input.size,
        condition: input.condition,
        drop_id: input.dropId,
        photo_paths: photoPaths,
        asking_price: price,
        classification: input.mode === 'free' ? 'giveaway' : 'paid',
        sale_mode: saleMode,
        pickup_location: input.pickupLocation,
        pickup_start: input.pickupWindowStart,
        pickup_end: input.pickupWindowEnd,
        auction_deadline: deadline,
      }),
    });
    return asListing(row);
  } catch (error) {
    if (photoPaths.length) await deleteUploadedPhoto(photoPaths[0]);
    throw error;
  }
}

async function deleteUploadedPhoto(path: string): Promise<void> {
  const session = await getSession();
  const base = (import.meta.env.VITE_SUPABASE_URL as string | undefined)?.replace(/\/$/, '');
  const key = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY as string | undefined;
  if (!session || !base || !key) return;
  await fetch(`${base}/storage/v1/object/listing-photos`, {
    method: 'DELETE',
    headers: {
      apikey: key,
      Authorization: `Bearer ${session.accessToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ prefixes: [path] }),
  }).catch(() => undefined);
}

async function purchaseListing(listingId: string, action: 'claim' | 'buy'): Promise<Pickup> {
  const details = await apiRequest<RawRow>(`/listings/${encodeURIComponent(listingId)}/${action}`, {
    method: 'POST',
    authenticated: true,
  });
  return asPickupDetails(details).pickup;
}

export function claimListing(listingId: string): Promise<Pickup> {
  return purchaseListing(listingId, 'claim');
}

export function reserveListing(listingId: string): Promise<Pickup> {
  return purchaseListing(listingId, 'buy');
}

function asAuctionState(row: RawRow): AuctionState {
  return {
    listingId: String(row.listing_id),
    auction: {
      listingId: String(row.listing_id),
      startingPrice: Number(row.starting_price_cents) / 100,
      deadline: row.deadline,
      currentHighBid: row.current_bid_cents == null ? null : Number(row.current_bid_cents) / 100,
      leaderId: null,
      closed: row.status === 'closed',
    },
    bidCount: Number(row.bid_count ?? 0),
    callerStatus: row.caller_status,
    minimumBid: Number(row.minimum_bid_cents) / 100,
    ended: row.status !== 'open',
    pickupId: row.purchase_id ? String(row.purchase_id) : null,
    serverTime: row.server_time,
  };
}

export async function placeBid(listingId: string, amount: number): Promise<AuctionState> {
  const row = await apiRequest<RawRow>(`/auctions/${encodeURIComponent(listingId)}/bids`, {
    method: 'POST',
    authenticated: true,
    body: JSON.stringify({ amount_cents: Math.round(amount * 100) }),
  });
  return asAuctionState(row);
}

export async function getAuctionState(listingId: string): Promise<AuctionState> {
  return asAuctionState(await apiRequest<RawRow>(`/auctions/${encodeURIComponent(listingId)}`, { authenticated: true }));
}

export async function closeAuction(listingId: string): Promise<AuctionState> {
  return asAuctionState(
    await apiRequest<RawRow>(`/auctions/${encodeURIComponent(listingId)}/finalize`, {
      method: 'POST',
      authenticated: true,
    }),
  );
}

export async function listMyPickups(): Promise<PickupDetails[]> {
  const rows = await apiRequest<RawRow[]>('/me/pickups', { authenticated: true });
  return rows.map(asPickupDetails);
}

export async function getPickup(pickupId: string): Promise<PickupDetails> {
  const row = await apiRequest<RawRow>(`/pickups/${encodeURIComponent(pickupId)}`, {
    authenticated: true,
  });
  return asPickupDetails(row);
}

export function preparePhoto(file: File, maxSide = 720): Promise<string> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const image = new Image();
    image.onload = () => {
      const scale = Math.min(1, maxSide / Math.max(image.width, image.height));
      const canvas = document.createElement('canvas');
      canvas.width = Math.max(1, Math.round(image.width * scale));
      canvas.height = Math.max(1, Math.round(image.height * scale));
      const context = canvas.getContext('2d');
      if (!context) {
        URL.revokeObjectURL(url);
        reject(new Error('Could not read the photo.'));
        return;
      }
      context.drawImage(image, 0, 0, canvas.width, canvas.height);
      URL.revokeObjectURL(url);
      resolve(canvas.toDataURL('image/jpeg', 0.78));
    };
    image.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error('That file is not an image we can read.'));
    };
    image.src = url;
  });
}
