// Mock backend for the demo. All data lives in localStorage under one key so
// several browser tabs share it. Every function reads fresh state from storage,
// which is what lets one tab see another tab's bids while polling.
//
// The rules here mirror the planned FastAPI backend. Do not import this module
// from screens; use src/api/client.ts.

import {
  ApiError,
  CATEGORIES,
  type Auction,
  type AuctionState,
  type BuyerOrder,
  type Category,
  type Drop,
  type ListingDetails,
  type ListingDraft,
  type Listing,
  type ListingSummary,
  type ListListingsParams,
  type Pickup,
  type PickupDetails,
  type PriceSuggestion,
  type PriceSuggestionParams,
  type PublishListingInput,
  type Size,
  type UserId,
} from '../types';
import { isPublicListing } from '../browse';
import { sizeRequired } from '../components/sell/sellForm';
import { getProfile } from '../session';
import { createSeed, type MockDatabase } from './seed';

// v2: campus marketplace seed. Older saved merch data is ignored.
// v3: seed listings gained bundled demo photos.
export const STORAGE_KEY = 'terpcop-mock-v3';

// ---- storage ----

function load(): MockDatabase {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as MockDatabase;
      if (parsed && parsed.version === 1) return parsed;
    }
  } catch {
    // Corrupt or unavailable storage: reseed below.
  }
  const seeded = createSeed();
  save(seeded);
  return seeded;
}

function save(db: MockDatabase): void {
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(db));
  } catch {
    throw new ApiError(
      'VALIDATION_ERROR',
      'Browser storage is full. Use a smaller photo or reset the demo data.',
    );
  }
}

export function resetMockData(): void {
  save(createSeed());
}

// ---- helpers ----

function delay(min = 150, max = 400): Promise<void> {
  const ms = min + Math.random() * (max - min);
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function newId(prefix: string): string {
  const random =
    typeof crypto !== 'undefined' && 'randomUUID' in crypto
      ? crypto.randomUUID().slice(0, 8)
      : Math.random().toString(36).slice(2, 10);
  return `${prefix}-${random}`;
}

function clone<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T;
}

function findListing(db: MockDatabase, id: string): Listing {
  const listing = db.listings.find((item) => item.id === id);
  if (!listing) throw new ApiError('NOT_FOUND', 'Listing not found.');
  return listing;
}

function findAuction(db: MockDatabase, listingId: string): Auction | null {
  return db.auctions.find((item) => item.listingId === listingId) ?? null;
}

function minimumBidFor(auction: Auction): number {
  return auction.currentHighBid === null ? auction.startingPrice : auction.currentHighBid + 1;
}

function isPastDeadline(auction: Auction, now = Date.now()): boolean {
  return new Date(auction.deadline).getTime() <= now;
}

function createPickupOnce(
  db: MockDatabase,
  listing: Listing,
  buyerId: UserId,
  amount: number | null,
): Pickup {
  const existing = db.pickups.find((pickup) => pickup.listingId === listing.id);
  if (existing) return existing;
  const pickup: Pickup = {
    id: newId('pickup'),
    listingId: listing.id,
    sellerId: listing.sellerId,
    buyerId,
    location: listing.pickupLocation,
    windowStart: listing.pickupWindowStart,
    windowEnd: listing.pickupWindowEnd,
    amount,
    mode: listing.mode,
    createdAt: new Date().toISOString(),
  };
  db.pickups.push(pickup);
  return pickup;
}

// Closes an auction if it has passed its deadline. Idempotent. Returns true if
// it changed the database.
function closeIfDue(db: MockDatabase, listing: Listing, auction: Auction): boolean {
  if (auction.closed || !isPastDeadline(auction)) return false;
  auction.closed = true;
  listing.status = 'ended';
  if (auction.leaderId && auction.currentHighBid !== null) {
    createPickupOnce(db, listing, auction.leaderId, auction.currentHighBid);
  }
  return true;
}

function closeDueAuctions(db: MockDatabase): boolean {
  let changed = false;
  for (const auction of db.auctions) {
    const listing = db.listings.find((item) => item.id === auction.listingId);
    if (listing && closeIfDue(db, listing, auction)) changed = true;
  }
  return changed;
}

function visiblePickupId(db: MockDatabase, listingId: string, actingUserId: UserId): string | null {
  const pickup = db.pickups.find((item) => item.listingId === listingId);
  if (!pickup) return null;
  return pickup.buyerId === actingUserId || pickup.sellerId === actingUserId ? pickup.id : null;
}

function matchesQuery(listing: Listing, drop: Drop | undefined, q: string): boolean {
  const haystack = [listing.title, listing.description, listing.category, drop?.name ?? '']
    .join(' ')
    .toLowerCase();
  return q
    .toLowerCase()
    .split(/\s+/)
    .filter(Boolean)
    .every((term) => haystack.includes(term));
}

// ---- drops ----

export async function listDrops(): Promise<Drop[]> {
  await delay();
  const db = load();
  // Upcoming first, then past drops in seed order.
  return clone([
    ...db.drops.filter((drop) => drop.status === 'upcoming'),
    ...db.drops.filter((drop) => drop.status === 'past'),
  ]);
}

export async function getDrop(dropId: string): Promise<Drop> {
  await delay();
  const drop = load().drops.find((item) => item.id === dropId);
  if (!drop) throw new ApiError('NOT_FOUND', 'Drop not found.');
  return clone(drop);
}

// ---- listings ----

export async function listListings(params: ListListingsParams = {}): Promise<ListingSummary[]> {
  await delay();
  const db = load();
  const q = params.q?.trim() ?? '';
  const now = Date.now();
  const results = db.listings
    .filter((listing) => listing.status !== 'draft')
    .filter((listing) => !params.dropId || listing.dropId === params.dropId)
    .filter((listing) => !params.size || listing.size === params.size)
    .filter((listing) => {
      if (!q) return true;
      const drop = db.drops.find((item) => item.id === listing.dropId);
      return matchesQuery(listing, drop, q);
    })
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
    .map((listing) => ({ listing, auction: findAuction(db, listing.id) }))
    .filter((row) => params.includeInactive || isPublicListing(row, now))
    .slice(0, params.limit ?? Number.POSITIVE_INFINITY);
  return clone(results);
}

export async function getListing(listingId: string, actingUserId: UserId): Promise<ListingDetails> {
  await delay();
  const db = load();
  const listing = findListing(db, listingId);
  const auction = findAuction(db, listingId);
  if (auction && closeIfDue(db, listing, auction)) save(db);
  return clone({
    listing,
    auction,
    drop: db.drops.find((drop) => drop.id === listing.dropId) ?? null,
    seller: getProfile(listing.sellerId),
    pickupId: visiblePickupId(db, listingId, actingUserId),
  });
}

// ---- AI draft and pricing ----

const SIZE_PATTERNS: Array<[RegExp, Size]> = [
  [/(^|[^a-z])xxl([^a-z]|$)/i, 'XXL'],
  [/(^|[^a-z])xl([^a-z]|$)/i, 'XL'],
  [/(^|[^a-z])xs([^a-z]|$)/i, 'XS'],
  [/(^|[^a-z])(l|large)([^a-z]|$)/i, 'L'],
  [/(^|[^a-z])(m|medium)([^a-z]|$)/i, 'M'],
  [/(^|[^a-z])(s|small)([^a-z]|$)/i, 'S'],
];

const CATEGORY_WORDS: Array<[RegExp, Category]> = [
  [/monitor|laptop|keyboard|calculator|headphone|speaker|charger|tablet/i, 'Electronics & Computers'],
  [/phone|iphone|android/i, 'Mobile Phones'],
  [/textbook|book|notes/i, 'Books, Movies & Music'],
  [/controller|switch|xbox|playstation|ps5|game/i, 'Video Games'],
  [/desk|chair|couch|futon|shelf|table|dresser|bean[-_ ]?bag/i, 'Furniture'],
  [/fridge|microwave|kettle|fan|heater|vacuum/i, 'Appliances'],
  [/lamp|rug|mirror|bedding|hanger/i, 'Household'],
  [/bike|bicycle/i, 'Bicycles'],
  [/hoodie|crew(neck)?|sweatshirt|tee|t[-_ ]?shirt|shirt|jacket|jersey|shoes|sneakers/i, "Men's Clothing & Shoes"],
];

function titleCase(text: string): string {
  return text.replace(/\b\w/g, (char) => char.toUpperCase());
}

// Builds a plausible draft from a file name, e.g. "dell-monitor-24.jpg".
function draftFromFileName(fileName: string): ListingDraft {
  const stem = fileName.replace(/\.[a-z0-9]+$/i, '');
  const words = stem.replace(/[-_.]+/g, ' ').trim();
  const category = CATEGORY_WORDS.find(([pattern]) => pattern.test(words))?.[1] ?? 'Miscellaneous';
  const size = sizeRequired(category)
    ? SIZE_PATTERNS.find(([pattern]) => pattern.test(words))?.[1] ?? null
    : null;
  const title = words ? titleCase(words.toLowerCase()) : 'Campus item';
  return {
    title,
    description: 'In good shape. Check the details before publishing.',
    category,
    size,
    condition: 'good',
    suggestedDropId: null,
    source: 'live',
  };
}

export async function draftFromPhoto(fileName: string): Promise<ListingDraft> {
  await delay(1400, 1600);
  if (/fail/i.test(fileName)) {
    throw new ApiError('DRAFT_FAILED', 'The AI drafting service is unavailable.');
  }
  return draftFromFileName(fileName);
}

// Saved fallback draft used when live AI drafting fails.
export function savedDraft(): ListingDraft {
  return {
    title: '24-inch computer monitor',
    description: '1080p monitor with HDMI cable and stand. Check the model number and any scratches before publishing.',
    category: 'Electronics & Computers',
    size: null,
    condition: 'good',
    suggestedDropId: null,
    source: 'saved',
  };
}

function comparablePrice(listing: Listing, auction: Auction | null): number | null {
  if (listing.mode === 'free') return null;
  if (listing.mode === 'auction') return auction?.currentHighBid ?? listing.price;
  return listing.price;
}

export async function getPriceSuggestion(params: PriceSuggestionParams): Promise<PriceSuggestion> {
  await delay();
  const db = load();
  const pool = db.listings
    .filter((listing) => listing.status === 'active' || listing.status === 'ended')
    .filter((listing) => listing.category === params.category)
    .map((listing) => ({ listing, price: comparablePrice(listing, findAuction(db, listing.id)) }))
    .filter((item): item is { listing: Listing; price: number } => item.price !== null);

  // Narrowest comparable set with at least 3 samples wins: same drop, then
  // same size, then category only.
  const tiers = [
    params.dropId ? pool.filter((item) => item.listing.dropId === params.dropId) : [],
    params.size ? pool.filter((item) => item.listing.size === params.size) : [],
    pool,
  ];
  const samples = tiers.find((tier) => tier.length >= 3) ?? pool;
  const sampleListingIds = samples.map((item) => item.listing.id);

  if (samples.length < 3) {
    return { amount: null, sampleCount: samples.length, sampleListingIds };
  }
  const average = samples.reduce((sum, item) => sum + item.price, 0) / samples.length;
  return { amount: Math.round(average), sampleCount: samples.length, sampleListingIds };
}

// ---- publishing ----

function validatePublish(input: PublishListingInput): Record<string, string> {
  const fields: Record<string, string> = {};
  if (!input.title.trim()) fields.title = 'Add a title.';
  if (!CATEGORIES.includes(input.category)) fields.category = 'Pick a category.';
  if (input.size !== null && (!input.size.trim() || input.size.length > 32)) fields.size = 'Pick a size.';
  if (input.mode !== 'free') {
    if (input.price === null || !Number.isFinite(input.price) || input.price < 1) {
      fields.price = 'Enter a price of at least $1.';
    } else if (!Number.isInteger(input.price)) {
      fields.price = 'Use whole dollars.';
    }
  }
  if (input.mode === 'auction') {
    if (input.durationSeconds === null || !Number.isInteger(input.durationSeconds) || input.durationSeconds < 1) {
      fields.auctionMinutes = 'Pick an auction length.';
    }
  }
  if (!input.pickupLocation.trim()) fields.pickupLocation = 'Pick a campus pickup spot.';
  const start = new Date(input.pickupWindowStart).getTime();
  const end = new Date(input.pickupWindowEnd).getTime();
  if (Number.isNaN(start) || Number.isNaN(end)) {
    fields.pickupWindowStart = 'Set a pickup time window.';
  } else if (end <= start) {
    fields.pickupWindowEnd = 'The window must end after it starts.';
  }
  return fields;
}

export async function publishListing(
  input: PublishListingInput,
  actingUserId: UserId,
): Promise<Listing> {
  await delay();
  const fields = validatePublish(input);
  if (Object.keys(fields).length > 0) {
    throw new ApiError('VALIDATION_ERROR', 'Some fields need attention.', { fields });
  }
  const db = load();
  const listing: Listing = {
    id: newId('listing'),
    dropId: input.dropId,
    sellerId: actingUserId,
    title: input.title.trim(),
    description: input.description.trim(),
    category: input.category,
    size: input.size,
    condition: input.condition,
    mode: input.mode,
    price: input.mode === 'free' ? null : input.price,
    status: 'active',
    isDemo: true,
    photos: input.photos,
    pickupLocation: input.pickupLocation,
    pickupWindowStart: input.pickupWindowStart,
    pickupWindowEnd: input.pickupWindowEnd,
    createdAt: new Date().toISOString(),
  };
  db.listings.push(listing);
  if (input.mode === 'auction') {
    db.auctions.push({
      listingId: listing.id,
      startingPrice: input.price ?? 1,
      deadline: new Date(Date.now() + (input.durationSeconds ?? 0) * 1000).toISOString(),
      currentHighBid: null,
      leaderId: null,
      closed: false,
    });
  }
  save(db);
  return clone(listing);
}

// ---- claims and reservations ----

function takeListing(listingId: string, actingUserId: UserId, mode: 'free' | 'fixed'): Pickup {
  const db = load();
  const listing = findListing(db, listingId);
  if (listing.mode !== mode) {
    throw new ApiError(
      'INVALID_MODE',
      mode === 'free' ? 'This listing is not a free claim.' : 'This listing is not for reservation.',
    );
  }
  if (listing.sellerId === actingUserId) {
    throw new ApiError('SELLER_CANNOT_CLAIM', 'You are the seller of this listing.');
  }
  const alreadyTaken =
    listing.status !== 'active' || db.pickups.some((pickup) => pickup.listingId === listingId);
  if (alreadyTaken) {
    throw new ApiError('ALREADY_CLAIMED', 'Already claimed. Someone got here first.');
  }
  listing.status = mode === 'free' ? 'claimed' : 'reserved';
  const pickup = createPickupOnce(db, listing, actingUserId, mode === 'free' ? null : listing.price);
  save(db);
  return clone(pickup);
}

export async function claimListing(listingId: string, actingUserId: UserId): Promise<Pickup> {
  await delay();
  return takeListing(listingId, actingUserId, 'free');
}

export async function reserveListing(listingId: string, actingUserId: UserId): Promise<Pickup> {
  await delay();
  return takeListing(listingId, actingUserId, 'fixed');
}

// ---- auctions ----

function auctionState(db: MockDatabase, listing: Listing, auction: Auction, actingUserId: UserId): AuctionState {
  const bids = db.bids
    .filter((bid) => bid.auctionId === listing.id)
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  return clone({
    listingId: listing.id,
    sellerId: listing.sellerId,
    auction,
    bids,
    minimumBid: minimumBidFor(auction),
    ended: auction.closed || isPastDeadline(auction),
    pickupId: visiblePickupId(db, listing.id, actingUserId),
    serverTime: new Date().toISOString(),
  });
}

function requireAuction(db: MockDatabase, listingId: string): { listing: Listing; auction: Auction } {
  const listing = findListing(db, listingId);
  const auction = findAuction(db, listingId);
  if (listing.mode !== 'auction' || !auction) {
    throw new ApiError('INVALID_MODE', 'This listing is not an auction.');
  }
  return { listing, auction };
}

export async function placeBid(
  listingId: string,
  amount: number,
  actingUserId: UserId,
): Promise<AuctionState> {
  await delay();
  const db = load();
  const { listing, auction } = requireAuction(db, listingId);
  if (listing.sellerId === actingUserId) {
    throw new ApiError('SELLER_CANNOT_BID', 'Sellers cannot bid on their own listing.');
  }
  if (auction.closed || isPastDeadline(auction)) {
    if (closeIfDue(db, listing, auction)) save(db);
    throw new ApiError('AUCTION_ENDED', 'This auction has ended.');
  }
  const minimumBid = minimumBidFor(auction);
  if (!Number.isFinite(amount) || amount < minimumBid) {
    throw new ApiError('BID_TOO_LOW', `Bid at least $${minimumBid}.`, { minimumBid });
  }
  if (!Number.isInteger(amount)) {
    throw new ApiError('VALIDATION_ERROR', 'Bid in whole dollars.', {
      fields: { amount: 'Bid in whole dollars.' },
    });
  }
  db.bids.push({
    id: newId('bid'),
    auctionId: listingId,
    bidderId: actingUserId,
    amount,
    createdAt: new Date().toISOString(),
  });
  auction.currentHighBid = amount;
  auction.leaderId = actingUserId;
  save(db);
  return auctionState(db, listing, auction, actingUserId);
}

export async function getAuctionState(listingId: string, actingUserId: UserId): Promise<AuctionState> {
  await delay();
  const db = load();
  const { listing, auction } = requireAuction(db, listingId);
  if (closeIfDue(db, listing, auction)) save(db);
  return auctionState(db, listing, auction, actingUserId);
}

export async function closeAuction(listingId: string, actingUserId: UserId): Promise<AuctionState> {
  await delay();
  const db = load();
  const { listing, auction } = requireAuction(db, listingId);
  if (!auction.closed && !isPastDeadline(auction)) {
    throw new ApiError('AUCTION_NOT_ENDED', 'This auction is still running.');
  }
  if (closeIfDue(db, listing, auction)) save(db);
  return auctionState(db, listing, auction, actingUserId);
}

// ---- pickups ----

function pickupDetails(db: MockDatabase, pickup: Pickup): PickupDetails {
  return {
    pickup,
    listing: findListing(db, pickup.listingId),
    seller: getProfile(pickup.sellerId),
    buyer: getProfile(pickup.buyerId),
  };
}

export async function listMyPickups(actingUserId: UserId): Promise<PickupDetails[]> {
  await delay();
  const db = load();
  if (closeDueAuctions(db)) save(db);
  const mine = db.pickups
    .filter((pickup) => pickup.buyerId === actingUserId || pickup.sellerId === actingUserId)
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
    .map((pickup) => pickupDetails(db, pickup));
  return clone(mine);
}

// ---- account history (read-only) ----

export async function listMyListings(actingUserId: UserId): Promise<ListingSummary[]> {
  await delay();
  const db = load();
  if (closeDueAuctions(db)) save(db);
  const mine = db.listings
    .filter((listing) => listing.sellerId === actingUserId)
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
    .map((listing) => ({ listing, auction: findAuction(db, listing.id),
      pickupId: visiblePickupId(db, listing.id, actingUserId) }));
  return clone(mine);
}

export async function listMyOrders(actingUserId: UserId): Promise<BuyerOrder[]> {
  await delay();
  const db = load();
  if (closeDueAuctions(db)) save(db);
  const orders = db.pickups
    .filter((pickup) => pickup.buyerId === actingUserId)
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
    .map((pickup): BuyerOrder => {
      const listing = findListing(db, pickup.listingId);
      return {
        id: pickup.id,
        listingId: listing.id,
        pickupId: pickup.id,
        title: listing.title,
        photos: listing.photos,
        source: pickup.mode === 'free' ? 'claim' : pickup.mode,
        amount: pickup.amount ?? 0,
        sellerName: getProfile(pickup.sellerId).name,
        location: pickup.location,
        windowStart: pickup.windowStart,
        windowEnd: pickup.windowEnd,
        status: pickup.amount ? 'Pay at pickup' : 'No payment required',
        createdAt: pickup.createdAt,
      };
    });
  return clone(orders);
}

export async function getPickup(pickupId: string, actingUserId: UserId): Promise<PickupDetails> {
  await delay();
  const db = load();
  const pickup = db.pickups.find((item) => item.id === pickupId);
  // Pickups are private to their two participants.
  if (!pickup || (pickup.buyerId !== actingUserId && pickup.sellerId !== actingUserId)) {
    throw new ApiError('NOT_FOUND', 'Pickup not found.');
  }
  return clone(pickupDetails(db, pickup));
}
