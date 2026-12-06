import type { Auction, Bid, Drop, Listing, Pickup } from '../types';

// Seed data for the mock backend. Every listing is a demo listing (isDemo).
// The items mirror the local live demo seed so mock and live mode show the
// same campus marketplace: everyday items across categories, with free,
// fixed-price, and auction listings.

export interface MockDatabase {
  version: 1;
  drops: Drop[];
  listings: Listing[];
  auctions: Auction[];
  bids: Bid[];
  pickups: Pickup[];
}

const SAM = 'user-sam';
const ALEX = 'user-alex';
const BLAKE = 'user-blake';

// Campus events are optional and not part of the demo storefront.
export const SEED_DROPS: Drop[] = [];

function at(base: Date, dayOffset: number, hour: number, minute = 0): string {
  const date = new Date(base);
  date.setDate(date.getDate() + dayOffset);
  date.setHours(hour, minute, 0, 0);
  return date.toISOString();
}

// Bundled demo images in public/demo-photos (see SOURCES.md there). They are
// served locally so the demo works offline.
const photo = (file: string) => `/demo-photos/${file}`;

export function createSeed(now: Date = new Date()): MockDatabase {
  const createdAt = (minutesAgo: number) =>
    new Date(now.getTime() - minutesAgo * 60_000).toISOString();
  const hoursFromNow = (hours: number) => new Date(now.getTime() + hours * 3_600_000).toISOString();

  const base = {
    isDemo: true,
    photos: [] as string[],
    status: 'active' as const,
    dropId: null,
    size: null,
    pickupWindowStart: at(now, 1, 14),
    pickupWindowEnd: at(now, 1, 16),
  };

  const listings: Listing[] = [
    {
      ...base,
      id: 'listing-ti84',
      photos: [photo('ti84.svg')],
      sellerId: SAM,
      title: 'TI-84 Plus graphing calculator',
      description: 'Works perfectly, new batteries. Great for MATH140 and STAT400.',
      category: 'Electronics & Computers',
      condition: 'good',
      mode: 'fixed',
      price: 45,
      pickupLocation: 'McKeldin Library, front steps',
      createdAt: createdAt(10),
    },
    {
      ...base,
      id: 'listing-mini-fridge',
      photos: [photo('mini-fridge.svg')],
      sellerId: SAM,
      title: 'Mini fridge, 3.2 cu ft',
      description: 'Fits under a dorm desk. Moving out, must go before finals end.',
      category: 'Appliances',
      condition: 'good',
      mode: 'auction',
      price: 40,
      pickupLocation: 'Eppley Recreation Center lobby',
      createdAt: createdAt(20),
    },
    {
      ...base,
      id: 'listing-cmsc131-books',
      photos: [photo('cmsc131-books.svg')],
      sellerId: SAM,
      title: 'CMSC131 textbook bundle',
      description: 'Intro Java textbook plus printed lecture notes. Some highlighting.',
      category: 'Books, Movies & Music',
      condition: 'fair',
      mode: 'free',
      price: null,
      pickupLocation: 'Hornbake Plaza',
      createdAt: createdAt(30),
    },
    {
      ...base,
      id: 'listing-desk-lamp',
      photos: [photo('desk-lamp.svg')],
      sellerId: SAM,
      title: 'Desk lamp with USB port',
      description: 'LED desk lamp, three brightness levels, USB charging port in the base.',
      category: 'Household',
      condition: 'like new',
      mode: 'fixed',
      price: 12,
      pickupLocation: 'South Campus Dining Hall entrance',
      createdAt: createdAt(45),
    },
    {
      ...base,
      id: 'listing-switch-controller',
      photos: [photo('switch-controller.svg')],
      sellerId: ALEX,
      title: 'Nintendo Switch Pro Controller',
      description: 'Original controller, charges over USB-C. Comes with cable.',
      category: 'Video Games',
      condition: 'good',
      mode: 'fixed',
      price: 35,
      pickupLocation: 'Stamp Student Union, main entrance',
      createdAt: createdAt(60),
    },
    {
      ...base,
      id: 'listing-terps-hoodie',
      photos: [photo('terps-hoodie.svg')],
      sellerId: ALEX,
      title: 'Terps football hoodie, size L',
      description: 'Black hoodie from the 2025 homecoming game. Barely worn.',
      category: "Men's Clothing & Shoes",
      size: 'L',
      condition: 'like new',
      mode: 'auction',
      price: 30,
      pickupLocation: 'McKeldin Library, front steps',
      createdAt: createdAt(75),
    },
    {
      ...base,
      id: 'listing-bean-bag',
      photos: [photo('bean-bag.svg')],
      sellerId: ALEX,
      title: 'Bean bag chair',
      description: 'Big navy bean bag. Free to anyone who can carry it.',
      category: 'Furniture',
      condition: 'fair',
      mode: 'free',
      price: null,
      pickupLocation: 'Eppley Recreation Center lobby',
      createdAt: createdAt(90),
    },
    {
      ...base,
      id: 'listing-road-bike',
      photos: [photo('road-bike.svg')],
      sellerId: BLAKE,
      title: 'Road bike, 54 cm frame',
      description: 'Aluminum road bike, recently tuned. Lock included.',
      category: 'Bicycles',
      condition: 'good',
      mode: 'fixed',
      price: 150,
      pickupLocation: 'Hornbake Plaza',
      createdAt: createdAt(120),
    },
    {
      ...base,
      id: 'listing-testudo-bobblehead',
      photos: [photo('testudo-bobblehead.svg')],
      sellerId: BLAKE,
      title: 'Signed Testudo bobblehead',
      description: 'Limited stadium giveaway, signed by the Testudo mascot team. Box included.',
      category: 'Antiques & Collectibles',
      condition: 'new',
      mode: 'auction',
      price: 15,
      pickupLocation: 'South Campus Dining Hall entrance',
      createdAt: createdAt(150),
    },
    {
      ...base,
      id: 'listing-plant-kit',
      photos: [photo('plant-kit.svg')],
      sellerId: BLAKE,
      title: 'Plant starter kit',
      description: 'Three pothos cuttings in pots. Easy to keep alive in a dorm.',
      category: 'Garden',
      condition: 'new',
      mode: 'free',
      price: null,
      pickupLocation: 'Stamp Student Union, main entrance',
      createdAt: createdAt(180),
    },
    {
      ...base,
      id: 'listing-vintage-crewneck',
      photos: [photo('vintage-crewneck.svg')],
      sellerId: SAM,
      title: 'Vintage Maryland Terrapins crewneck',
      description: '90s-era red crewneck with the classic Testudo print. Some fading on the cuffs, still warm.',
      category: "Men's Clothing & Shoes",
      size: 'L',
      condition: 'good',
      mode: 'auction',
      price: 25,
      pickupLocation: 'Stamp Student Union, main entrance',
      createdAt: createdAt(210),
    },
    {
      ...base,
      id: 'listing-gold-rush-tee',
      photos: [photo('gold-rush-tee.svg')],
      sellerId: SAM,
      title: 'Gold Rush 2025 tee, size M',
      description: "Official Gold Rush giveaway shirt from the 2025-26 men's basketball season. Worn twice, no stains.",
      category: "Men's Clothing & Shoes",
      size: 'M',
      condition: 'like new',
      mode: 'fixed',
      price: 18,
      pickupLocation: 'McKeldin Library, front steps',
      createdAt: createdAt(240),
    },
  ];

  const auctions: Auction[] = [
    {
      listingId: 'listing-mini-fridge',
      startingPrice: 40,
      deadline: hoursFromNow(30),
      currentHighBid: 40,
      leaderId: BLAKE,
      closed: false,
    },
    {
      listingId: 'listing-terps-hoodie',
      startingPrice: 30,
      deadline: hoursFromNow(72),
      currentHighBid: 32,
      leaderId: BLAKE,
      closed: false,
    },
    {
      listingId: 'listing-testudo-bobblehead',
      startingPrice: 15,
      deadline: hoursFromNow(36),
      currentHighBid: 20,
      leaderId: ALEX,
      closed: false,
    },
    {
      listingId: 'listing-vintage-crewneck',
      startingPrice: 25,
      deadline: hoursFromNow(48),
      currentHighBid: 28,
      leaderId: BLAKE,
      closed: false,
    },
  ];

  const bids: Bid[] = [
    { id: 'bid-seed-1', auctionId: 'listing-mini-fridge', bidderId: BLAKE, amount: 40, createdAt: createdAt(15) },
    { id: 'bid-seed-2', auctionId: 'listing-terps-hoodie', bidderId: BLAKE, amount: 32, createdAt: createdAt(25) },
    { id: 'bid-seed-3', auctionId: 'listing-testudo-bobblehead', bidderId: SAM, amount: 15, createdAt: createdAt(50) },
    { id: 'bid-seed-4', auctionId: 'listing-testudo-bobblehead', bidderId: ALEX, amount: 20, createdAt: createdAt(30) },
    { id: 'bid-seed-5', auctionId: 'listing-vintage-crewneck', bidderId: ALEX, amount: 25, createdAt: createdAt(60) },
    { id: 'bid-seed-6', auctionId: 'listing-vintage-crewneck', bidderId: BLAKE, amount: 28, createdAt: createdAt(40) },
  ];

  return {
    version: 1,
    drops: SEED_DROPS.map((drop) => ({ ...drop })),
    listings,
    auctions,
    bids,
    pickups: [],
  };
}
