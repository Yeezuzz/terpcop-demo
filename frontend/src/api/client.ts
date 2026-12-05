// The ONE module screens use for data.
//
// Each function here maps 1:1 to a future FastAPI route under /api (see
// docs/api-contract.md). Today they call the localStorage mock in ./mock.ts.
// The acting demo user is passed along the way an auth header would be.
//
// Errors are thrown as ApiError (from ../types) with a stable `code`, e.g.
// BID_TOO_LOW (details.minimumBid), SELLER_CANNOT_BID, AUCTION_ENDED,
// ALREADY_CLAIMED, NOT_FOUND, VALIDATION_ERROR (details.fields).

import { getCurrentUserId } from '../session';
import type {
  AuctionState,
  Drop,
  Listing,
  ListingDetails,
  ListingDraft,
  ListingSummary,
  ListListingsParams,
  Pickup,
  PickupDetails,
  PriceSuggestion,
  PriceSuggestionParams,
  PublishListingInput,
} from '../types';
import * as mock from './mock';

// GET /api/drops
export function listDrops(): Promise<Drop[]> {
  return mock.listDrops();
}

// GET /api/drops/{dropId}
export function getDrop(dropId: string): Promise<Drop> {
  return mock.getDrop(dropId);
}

// GET /api/listings?dropId=&q=&size=&includeInactive=&limit=
export function listListings(params: ListListingsParams = {}): Promise<ListingSummary[]> {
  return mock.listListings(params);
}

// GET /api/listings/{listingId}
export function getListing(listingId: string): Promise<ListingDetails> {
  return mock.getListing(listingId, getCurrentUserId());
}

// POST /api/drafts (multipart photo)
// If live drafting fails, this resolves with the saved fallback draft
// (source: 'saved') instead of throwing, so the sell flow can continue.
export async function draftFromPhoto(file: File): Promise<ListingDraft> {
  try {
    return await mock.draftFromPhoto(file.name);
  } catch {
    return mock.savedDraft();
  }
}

// GET /api/price-suggestions?category=&dropId=&size=
export function getPriceSuggestion(params: PriceSuggestionParams): Promise<PriceSuggestion> {
  return mock.getPriceSuggestion(params);
}

// POST /api/listings
export function publishListing(input: PublishListingInput): Promise<Listing> {
  return mock.publishListing(input, getCurrentUserId());
}

// POST /api/listings/{listingId}/claim
export function claimListing(listingId: string): Promise<Pickup> {
  return mock.claimListing(listingId, getCurrentUserId());
}

// POST /api/listings/{listingId}/reserve
export function reserveListing(listingId: string): Promise<Pickup> {
  return mock.reserveListing(listingId, getCurrentUserId());
}

// POST /api/auctions/{listingId}/bids
export function placeBid(listingId: string, amount: number): Promise<AuctionState> {
  return mock.placeBid(listingId, amount, getCurrentUserId());
}

// GET /api/auctions/{listingId}
// Closes the auction automatically once its deadline has passed.
export function getAuctionState(listingId: string): Promise<AuctionState> {
  return mock.getAuctionState(listingId, getCurrentUserId());
}

// POST /api/auctions/{listingId}/close (idempotent)
export function closeAuction(listingId: string): Promise<AuctionState> {
  return mock.closeAuction(listingId, getCurrentUserId());
}

// GET /api/me/pickups
export function listMyPickups(): Promise<PickupDetails[]> {
  return mock.listMyPickups(getCurrentUserId());
}

// GET /api/pickups/{pickupId}
export function getPickup(pickupId: string): Promise<PickupDetails> {
  return mock.getPickup(pickupId, getCurrentUserId());
}

// Demo-only: restore the seed data. No backend route.
export function resetDemoData(): void {
  mock.resetMockData();
}

// Turns an uploaded photo into a small JPEG data URL so it fits in the mock's
// localStorage. With the real backend the photo is uploaded instead.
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
