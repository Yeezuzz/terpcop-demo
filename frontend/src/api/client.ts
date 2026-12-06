// The ONE module screens use for data.
//
// Live mode uses the existing /api proxy. Mock mode is selected explicitly
// at startup and never used as a fallback after a live request fails.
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
import * as live from './live';
import { isLiveDemo } from './mode';
import { ApiError } from '../types';

// GET /api/drops
export function listDrops(): Promise<Drop[]> {
  if (isLiveDemo) return Promise.resolve([]);
  return mock.listDrops();
}

// GET /api/drops/{dropId}
export function getDrop(dropId: string): Promise<Drop> {
  if (isLiveDemo) return Promise.reject(new ApiError('NOT_FOUND', 'Drop browsing is unavailable in live demo mode.'));
  return mock.getDrop(dropId);
}

// GET /api/listings?dropId=&q=&size=&includeInactive=&limit=
export function listListings(params: ListListingsParams = {}): Promise<ListingSummary[]> {
  return isLiveDemo ? live.listListings(params) : mock.listListings(params);
}

// GET /api/listings/{listingId}
export function getListing(listingId: string): Promise<ListingDetails> {
  return isLiveDemo ? live.getListing(listingId) : mock.getListing(listingId, getCurrentUserId());
}

// Live publishing uses the saved example until photo analysis is connected.
export async function draftFromPhoto(file: File): Promise<ListingDraft> {
  if (isLiveDemo) return mock.savedDraft();
  try {
    return await mock.draftFromPhoto(file.name);
  } catch {
    return mock.savedDraft();
  }
}

// GET /api/price-suggestions?category=&dropId=&size=
export function getPriceSuggestion(params: PriceSuggestionParams): Promise<PriceSuggestion> {
  if (isLiveDemo) return Promise.resolve({ amount: null, sampleCount: 0, sampleListingIds: [] });
  return mock.getPriceSuggestion(params);
}

// POST /api/listings
export function publishListing(input: PublishListingInput): Promise<Listing> {
  return isLiveDemo ? live.publishListing(input) : mock.publishListing(input, getCurrentUserId());
}

// POST /api/listings/{listingId}/claim
export function claimListing(listingId: string): Promise<Pickup> {
  return isLiveDemo ? live.acquire(listingId, 'claim') : mock.claimListing(listingId, getCurrentUserId());
}

// POST /api/listings/{listingId}/reserve
export function reserveListing(listingId: string): Promise<Pickup> {
  return isLiveDemo ? live.acquire(listingId, 'buy') : mock.reserveListing(listingId, getCurrentUserId());
}

// POST /api/auctions/{listingId}/bids
export function placeBid(listingId: string, amount: number): Promise<AuctionState> {
  return isLiveDemo ? live.placeBid(listingId, amount) : mock.placeBid(listingId, amount, getCurrentUserId());
}

// GET /api/auctions/{listingId}
export function getAuctionState(listingId: string): Promise<AuctionState> {
  return isLiveDemo ? live.getAuctionState(listingId) : mock.getAuctionState(listingId, getCurrentUserId());
}

// POST /api/auctions/{commerce UUID}/finalize (idempotent)
export function closeAuction(listingId: string): Promise<AuctionState> {
  return isLiveDemo ? live.closeAuction(listingId) : mock.closeAuction(listingId, getCurrentUserId());
}

// GET /api/me/pickups
export function listMyPickups(): Promise<PickupDetails[]> {
  if (isLiveDemo) return Promise.reject(new ApiError('UNAVAILABLE', 'Open the pickup card from the listing or auction result.'));
  return mock.listMyPickups(getCurrentUserId());
}

// GET /api/pickups/{pickupId}
export function getPickup(pickupId: string): Promise<PickupDetails> {
  return isLiveDemo ? live.getPickup(pickupId) : mock.getPickup(pickupId, getCurrentUserId());
}

export function deleteListing(listingId: string): Promise<'deleted' | 'archived'> {
  return isLiveDemo ? live.deleteListing(listingId) : Promise.reject(new ApiError('UNAVAILABLE', 'Listing deletion is not available in mock mode.'));
}

export function deleteListingPhoto(listingId: string, photoId: string): Promise<void> {
  return isLiveDemo ? live.deleteListingPhoto(listingId, photoId) : Promise.reject(new ApiError('UNAVAILABLE', 'Photo deletion is not available in mock mode.'));
}

// Demo-only: restore the seed data. No backend route.
export function resetDemoData(): void {
  mock.resetMockData();
}

// Bound each local JPEG so a ten-photo gallery fits a fresh browser mock store.
export async function preparePhoto(file: File): Promise<string> {
  const url = URL.createObjectURL(file);
  try {
    const image = new Image();
    image.src = url;
    await image.decode();
    const canvas = document.createElement('canvas');
    const context = canvas.getContext('2d');
    if (!context || !image.naturalWidth || !image.naturalHeight) throw new Error('Unreadable image.');
    for (const maxSide of [960, 720, 512, 320]) {
      const scale = Math.min(1, maxSide / Math.max(image.naturalWidth, image.naturalHeight));
      canvas.width = Math.max(1, Math.round(image.naturalWidth * scale));
      canvas.height = Math.max(1, Math.round(image.naturalHeight * scale));
      context.fillStyle = '#fff';
      context.fillRect(0, 0, canvas.width, canvas.height);
      context.drawImage(image, 0, 0, canvas.width, canvas.height);
      const jpeg = canvas.toDataURL('image/jpeg', 0.76);
      if (jpeg.startsWith('data:image/jpeg;base64,') && jpeg.length <= 180_000) return jpeg;
    }
    throw new Error('Could not prepare the photo.');
  } finally {
    URL.revokeObjectURL(url);
  }
}
