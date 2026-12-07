import { groupForCategory, type CategoryGroup } from './categories';
import type { ListingSummary } from './types';

const HOUR = 60 * 60 * 1000;

function amount({ listing, auction }: ListingSummary) {
  return auction?.currentHighBid ?? listing.price ?? 0;
}

export function browseListings(rows: ListingSummary[], category: CategoryGroup | null, sort: string, now: number) {
  // Keep ended listings reachable for participants who still need to finalize.
  const items = rows.filter(({ listing }) => listing.status === 'active'
    && (!category || groupForCategory(listing.category) === category.name));
  if (sort === 'low' || sort === 'high') {
    items.sort((a, b) => (amount(a) - amount(b)) * (sort === 'low' ? 1 : -1));
  }
  let nextChange = Infinity;
  const ending = items.flatMap((item) => {
    if (!item.auction || item.auction.closed) return [];
    const end = Date.parse(item.auction.deadline);
    if (!Number.isFinite(end) || end <= now) return [];
    const soon = end - now <= HOUR;
    nextChange = Math.min(nextChange, soon ? end : end - HOUR);
    return soon ? [{ item, end }] : [];
  }).sort((a, b) => a.end - b.end).slice(0, 4).map(({ item }) => item);

  return { items, ending, nextChange };
}
