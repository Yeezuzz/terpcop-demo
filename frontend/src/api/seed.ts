import type { Auction, Bid, Drop, Listing, Pickup } from '../types';

// Seed data for the mock backend. Every listing is a demo listing (isDemo).
// Do not add real event names, dates, or facts that are not in the sources.

export interface MockDatabase {
  version: 1;
  drops: Drop[];
  listings: Listing[];
  auctions: Auction[];
  bids: Bid[];
  pickups: Pickup[];
}

export const GOLD_RUSH_2026_ID = 'drop-gold-rush-2026';
export const GOLD_RUSH_2025_ID = 'drop-gold-rush-2025-26';
export const PLACEHOLDER_DROP_ID = 'drop-placeholder';

const SELLER_ID = 'user-sam';

export const SEED_DROPS: Drop[] = [
  {
    id: GOLD_RUSH_2026_ID,
    name: 'Gold Rush 2026',
    date: 'TBD',
    sourceUrl: 'https://app.umterps.com/studentcentral',
    status: 'upcoming',
    heroImage: null,
    details: 'Gates open 7:00 p.m.',
    isPlaceholder: false,
  },
  {
    id: GOLD_RUSH_2025_ID,
    name: "Gold Rush 2025-26 (men's basketball)",
    date: 'TBD',
    sourceUrl:
      'https://umterps.com/sports/2025/10/22/2025-26-mens-basketball-promotions-schedule',
    status: 'past',
    heroImage: null,
    details: "Gold Rush promotion from the 2025-26 men's basketball season.",
    isPlaceholder: false,
  },
  {
    id: PLACEHOLDER_DROP_ID,
    name: 'Placeholder drop (source needed)',
    date: 'TBD',
    sourceUrl: null,
    status: 'past',
    heroImage: null,
    details: 'Placeholder for demo purposes. Replace with a sourced event.',
    isPlaceholder: true,
  },
];

function at(base: Date, dayOffset: number, hour: number, minute = 0): string {
  const date = new Date(base);
  date.setDate(date.getDate() + dayOffset);
  date.setHours(hour, minute, 0, 0);
  return date.toISOString();
}

export function createSeed(now: Date = new Date()): MockDatabase {
  const windowStart = at(now, 1, 12);
  const windowEnd = at(now, 1, 14);
  const createdAt = (minutesAgo: number) =>
    new Date(now.getTime() - minutesAgo * 60_000).toISOString();

  const base = {
    sellerId: SELLER_ID,
    isDemo: true,
    photos: [] as string[],
    status: 'active' as const,
    pickupWindowStart: windowStart,
    pickupWindowEnd: windowEnd,
  };

  const listings: Listing[] = [
    {
      ...base,
      id: 'listing-gr-tee-m',
      dropId: GOLD_RUSH_2025_ID,
      title: 'Gold Rush 2025-26 gold student tee',
      description: 'Gold giveaway tee from the Gold Rush game. Worn once, washed cold.',
      category: 't-shirt',
      size: 'M',
      condition: 'like new',
      mode: 'fixed',
      price: 18,
      pickupLocation: 'Stamp Student Union',
      createdAt: createdAt(30),
    },
    {
      ...base,
      id: 'listing-gr-tee-l',
      dropId: GOLD_RUSH_2025_ID,
      title: 'Gold Rush 2025-26 gold student tee',
      description: 'Same gold tee, size L. Small mark on the hem.',
      category: 't-shirt',
      size: 'L',
      condition: 'good',
      mode: 'fixed',
      price: 16,
      pickupLocation: 'McKeldin Library front steps',
      createdAt: createdAt(55),
    },
    {
      ...base,
      id: 'listing-gr-tee-s',
      dropId: GOLD_RUSH_2025_ID,
      title: 'Gold Rush 2025-26 gold student tee',
      description: 'Never worn, still folded from the giveaway.',
      category: 't-shirt',
      size: 'S',
      condition: 'new',
      mode: 'fixed',
      price: 20,
      pickupLocation: 'Xfinity Center main entrance',
      createdAt: createdAt(80),
    },
    {
      ...base,
      id: 'listing-gr-tee-xl',
      dropId: GOLD_RUSH_2025_ID,
      title: 'Gold Rush 2025-26 gold student tee',
      description: 'XL gold tee. Light fading from washing.',
      category: 't-shirt',
      size: 'XL',
      condition: 'good',
      mode: 'fixed',
      price: 18,
      pickupLocation: 'Eppley Recreation Center lobby',
      createdAt: createdAt(120),
    },
    {
      ...base,
      id: 'listing-gr-free-m',
      dropId: GOLD_RUSH_2025_ID,
      title: 'Gold Rush 2025-26 gold student tee (free)',
      description: 'Got an extra at the game. Free to a Terp who missed it.',
      category: 't-shirt',
      size: 'M',
      condition: 'new',
      mode: 'free',
      price: null,
      pickupLocation: 'Stamp Student Union',
      createdAt: createdAt(10),
    },
    {
      ...base,
      id: 'listing-gr-free-l',
      dropId: GOLD_RUSH_2025_ID,
      title: 'Gold Rush 2025-26 gold student tee (free)',
      description: 'Giveaway tee, size L. Free claim.',
      category: 't-shirt',
      size: 'L',
      condition: 'like new',
      mode: 'free',
      price: null,
      pickupLocation: 'McKeldin Library front steps',
      createdAt: createdAt(15),
    },
    {
      ...base,
      id: 'listing-gr-longsleeve',
      dropId: GOLD_RUSH_2025_ID,
      title: 'Gold Rush 2025-26 long-sleeve tee',
      description: 'Long-sleeve version from the Gold Rush game. Collectible.',
      category: 'long-sleeve',
      size: 'M',
      condition: 'like new',
      mode: 'auction',
      price: 20,
      pickupLocation: 'Xfinity Center main entrance',
      createdAt: createdAt(45),
    },
    {
      ...base,
      id: 'listing-ph-tee',
      dropId: PLACEHOLDER_DROP_ID,
      title: 'Placeholder drop student tee',
      description: 'Demo tee from the placeholder drop.',
      category: 't-shirt',
      size: 'M',
      condition: 'good',
      mode: 'fixed',
      price: 15,
      pickupLocation: 'Stamp Student Union',
      createdAt: createdAt(200),
    },
    {
      ...base,
      id: 'listing-ph-hoodie',
      dropId: PLACEHOLDER_DROP_ID,
      title: 'Placeholder drop hoodie',
      description: 'Demo hoodie. Warm and barely worn.',
      category: 'hoodie',
      size: 'L',
      condition: 'like new',
      mode: 'fixed',
      price: 35,
      pickupLocation: 'Eppley Recreation Center lobby',
      createdAt: createdAt(240),
    },
    {
      ...base,
      id: 'listing-ph-free-s',
      dropId: PLACEHOLDER_DROP_ID,
      title: 'Placeholder drop tee (free)',
      description: 'Extra giveaway tee, size S. Free claim.',
      category: 't-shirt',
      size: 'S',
      condition: 'new',
      mode: 'free',
      price: null,
      pickupLocation: 'McKeldin Library front steps',
      createdAt: createdAt(260),
    },
    {
      ...base,
      id: 'listing-ph-crewneck',
      dropId: PLACEHOLDER_DROP_ID,
      title: 'Placeholder drop crewneck',
      description: 'Demo crewneck up for auction.',
      category: 'crewneck',
      size: 'XL',
      condition: 'good',
      mode: 'auction',
      price: 25,
      pickupLocation: 'Stamp Student Union',
      createdAt: createdAt(300),
    },
    {
      ...base,
      id: 'listing-vintage-crewneck',
      dropId: null,
      title: 'Vintage Maryland Terrapins crewneck',
      description: 'Vintage Maryland crewneck. Not tied to a drop. Some wear on the cuffs.',
      category: 'crewneck',
      size: 'L',
      condition: 'fair',
      mode: 'auction',
      price: 30,
      pickupLocation: 'McKeldin Library front steps',
      createdAt: createdAt(20),
    },
  ];

  const auctions: Auction[] = [
    {
      listingId: 'listing-gr-longsleeve',
      startingPrice: 20,
      deadline: at(now, 3, 20),
      currentHighBid: null,
      leaderId: null,
      closed: false,
    },
    {
      listingId: 'listing-ph-crewneck',
      startingPrice: 25,
      deadline: at(now, 2, 18),
      currentHighBid: null,
      leaderId: null,
      closed: false,
    },
    {
      listingId: 'listing-vintage-crewneck',
      startingPrice: 30,
      deadline: at(now, 1, 21),
      currentHighBid: 32,
      leaderId: 'user-blake',
      closed: false,
    },
  ];

  const bids: Bid[] = [
    {
      id: 'bid-seed-1',
      auctionId: 'listing-vintage-crewneck',
      bidderId: 'user-blake',
      amount: 32,
      createdAt: createdAt(5),
    },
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
