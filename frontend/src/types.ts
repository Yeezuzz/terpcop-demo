// Domain types for TerpCop. They mirror the planned database schema so the
// mock API in src/api/mock.ts can be swapped for FastAPI routes later.

export type UserId = string;

export interface Profile {
  id: UserId;
  name: string;
  // Short role label used by the demo account switcher, e.g. "Seller".
  roleLabel: string;
}

export type DropStatus = 'upcoming' | 'past';

export interface Drop {
  id: string;
  name: string;
  // ISO date (YYYY-MM-DD) when known, otherwise the literal string 'TBD'.
  date: string;
  sourceUrl: string | null;
  status: DropStatus;
  heroImage: string | null;
  // Optional short line shown on the drop banner, e.g. "Gates open 7:00 p.m."
  details: string | null;
  // True for seed drops that still need a real source.
  isPlaceholder: boolean;
}

export const SIZES = ['XS', 'S', 'M', 'L', 'XL', 'XXL'] as const;
// Listings can also carry numeric clothing and shoe sizes.
export type Size = string;

export const CATEGORY_GROUPS = {
  'Home & Garden': ['Furniture', 'Household', 'Garden', 'Appliances', 'Tools', 'Home Improvement Supplies'],
  Entertainment: ['Books, Movies & Music', 'Video Games'],
  'Clothing & Accessories': ['Bags & Luggage', "Women's Clothing & Shoes", "Men's Clothing & Shoes", 'Jewelry & Accessories'],
  Family: ['Health & Beauty', 'Pet Supplies', 'Baby & Kids', 'Toys & Games'],
  Electronics: ['Electronics & Computers', 'Mobile Phones'],
  Hobbies: ['Bicycles', 'Arts & Crafts', 'Sports & Outdoors', 'Auto Parts', 'Musical Instruments', 'Antiques & Collectibles'],
  Classifieds: ['Garage Sale', 'Miscellaneous'],
} as const;

export const SELL_CATEGORIES = Object.values(CATEGORY_GROUPS).flat();
export type SellerCategory = (typeof SELL_CATEGORIES)[number];

export const CATEGORIES = [
  ...SELL_CATEGORIES,
  't-shirt',
  'long-sleeve',
  'hoodie',
  'crewneck',
  'jersey',
  'hat',
  'entertainment',
  'electronics',
  'furniture',
  'textbooks',
  'clothing',
  'other',
] as const;
export type Category = (typeof CATEGORIES)[number];

export const CONDITIONS = ['new', 'like new', 'good', 'fair'] as const;
export type Condition = (typeof CONDITIONS)[number];

export type ListingMode = 'free' | 'fixed' | 'auction';

export type ListingStatus = 'draft' | 'active' | 'claimed' | 'reserved' | 'ended';

export interface Listing {
  id: string;
  commerceListingId?: string | null;
  catalogStatus?: string;
  dropId: string | null;
  sellerId: UserId;
  sellerName?: string;
  title: string;
  description: string;
  category: string;
  size: Size | null;
  condition: Condition;
  mode: ListingMode;
  // Whole dollars. null for free listings; the fixed price for 'fixed';
  // the starting price for 'auction'.
  price: number | null;
  retailComparison?: DisplayRetailOffer | null;
  status: ListingStatus;
  isDemo: boolean;
  // Image URLs (data URLs in the mock). Empty means "use a placeholder".
  photos: string[];
  pickupLocation: string;
  pickupWindowStart: string;
  pickupWindowEnd: string;
  createdAt: string;
}

export interface Auction {
  listingId: string;
  startingPrice: number;
  // ISO date-time string.
  deadline: string;
  currentHighBid: number | null;
  leaderId: UserId | null;
  closed: boolean;
}

export interface Bid {
  id: string;
  // Auctions are keyed by listing, so auctionId equals the listing id.
  auctionId: string;
  bidderId: UserId;
  amount: number;
  createdAt: string;
}

export interface Pickup {
  id: string;
  // Unique: a listing can never have two pickups.
  listingId: string;
  sellerId: UserId;
  buyerId: UserId;
  location: string;
  windowStart: string;
  windowEnd: string;
  // Amount paid in person at pickup. null for free claims.
  amount: number | null;
  mode: ListingMode;
  createdAt: string;
}

// Editable example fields returned by draftFromPhoto.
export interface ListingDraft {
  title: string;
  description: string;
  category: Category;
  size: Size | null;
  condition: Condition;
  suggestedDropId: string | null;
  // The mock uses 'live' for its filename-based example and 'saved' for the canned example.
  source: 'live' | 'saved';
  brand?: string;
  color?: string;
  damage?: string;
  pricingIdentity?: string;
  priceEstimate?: {
    retailUsd: number;
    askingByCondition: Record<Condition, number>;
  } | null;
}

export interface DraftFacts {
  condition: Condition | null;
  wear: string;
  brand: string;
  color: string;
  size: string;
  yearsOwned: string;
}

export interface LivePriceInput {
  title: string;
  category: SellerCategory | '';
  identity: string;
  condition: Condition | null;
  wear: string;
  brand: string;
  size: string;
  color: string;
  draft?: { draft_id: string; cover_sha256: string; description: string };
}

export type ComparablePriceType = 'used sold' | 'used asking' | 'new retail';

export interface RetailOffer {
  amountCents: number;
  sourceLabel: string;
  sourceUrl: string;
  checkedOn: string;
}

export type DisplayRetailOffer = RetailOffer | { amountCents: number; sample: true };

export interface LivePriceQuote {
  retailUsd: number | null;
  amount: number | null;
  lowCents: number | null;
  highCents: number | null;
  sampleCount: number;
  basis: ComparablePriceType | null;
  checkedOn: string;
  wearExplanation: string;
  limitation: string | null;
  sources: { type: ComparablePriceType; cents: number; condition: Condition; date: string; label: string; url: string }[];
  searchSuggestions: { url: string; label: string }[];
  comparison?: { offer: RetailOffer; token: string };
}

export interface PriceSuggestion {
  amount: number | null;
  sampleCount: number;
  sampleListingIds: string[];
}

// ---- Shapes returned by api/client.ts ----

export interface ListingSummary {
  listing: Listing;
  auction: Auction | null;
  // Included in participant history; mock pickup IDs differ from listing IDs.
  pickupId?: string | null;
}

export interface ListingDetails {
  listing: Listing;
  auction: Auction | null;
  drop: Drop | null;
  seller: Profile;
  // Set only when a pickup exists AND the acting user is one of its participants.
  pickupId: string | null;
}

export interface AuctionState {
  listingId: string;
  sellerId: UserId;
  auction: Auction;
  // Newest first.
  bids: Bid[];
  // The smallest amount the next bid may be.
  minimumBid: number;
  ended: boolean;
  // Set only when the auction closed with a winner AND the acting user is the
  // winner or the seller.
  pickupId: string | null;
  serverTime: string;
  phase?: 'open' | 'expired' | 'closed';
  callerStatus?: 'not_bid' | 'leading' | 'outbid' | 'won';
}

export interface PickupDetails {
  pickup: Pickup;
  listing: Listing;
  seller: Profile;
  buyer: Profile;
}

// One row of the signed-in buyer's history (GET /api/me/purchases). Read-only.
export interface BuyerOrder {
  id: string;
  // Catalog listing and pickup card IDs. null if the listing is unavailable.
  listingId: string | null;
  pickupId: string | null;
  title: string;
  photos: string[];
  source: 'fixed' | 'claim' | 'auction';
  // Dollars paid (or owed at pickup). 0 for free claims.
  amount: number;
  sellerName: string;
  location: string;
  windowStart: string;
  windowEnd: string;
  // Payment state as the backend words it, e.g. "Pay at pickup".
  status: string;
  createdAt: string;
}

export interface ListListingsParams {
  dropId?: string;
  q?: string;
  size?: Size;
  // Default false: only 'active' listings are returned.
  includeInactive?: boolean;
  limit?: number;
}

export interface PriceSuggestionParams {
  category: Category;
  dropId?: string | null;
  size?: Size | null;
}

export interface PublishListingInput {
  title: string;
  description: string;
  category: Category;
  size: Size | null;
  condition: Condition;
  dropId: string | null;
  mode: ListingMode;
  // Required for 'fixed' and 'auction'; ignored for 'free'.
  price: number | null;
  retailComparisonToken?: string;
  // Required for 'auction'.
  durationSeconds: number | null;
  photos: string[];
  pickupLocation: string;
  pickupWindowStart: string;
  pickupWindowEnd: string;
}

export type ApiErrorCode =
  | 'NOT_FOUND'
  | 'VALIDATION_ERROR'
  | 'INVALID_MODE'
  | 'BID_TOO_LOW'
  | 'SELLER_CANNOT_BID'
  | 'SELLER_CANNOT_CLAIM'
  | 'AUCTION_ENDED'
  | 'AUCTION_NOT_ENDED'
  | 'ALREADY_CLAIMED'
  | 'AUTH_REQUIRED'
  | 'FORBIDDEN'
  | 'UNAVAILABLE'
  | 'DRAFT_FAILED';

export interface ApiErrorDetails {
  // Present on BID_TOO_LOW.
  minimumBid?: number;
  // Present on VALIDATION_ERROR: field name -> message.
  fields?: Record<string, string>;
}

export class ApiError extends Error {
  code: ApiErrorCode;
  details: ApiErrorDetails;

  constructor(code: ApiErrorCode, message: string, details: ApiErrorDetails = {}) {
    super(message);
    this.name = 'ApiError';
    this.code = code;
    this.details = details;
  }
}

export const PICKUP_SPOTS = [
  'Stamp Student Union',
  'McKeldin Library Front Steps',
  'Xfinity Center Main Entrance',
  'Eppley Recreation Center Lobby',
] as const;
