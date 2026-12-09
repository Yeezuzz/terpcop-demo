import { useEffect, useState } from 'react';
import { browseListings } from '../browse';
import type { CategoryGroup } from '../categories';
import type { ListingSummary } from '../types';

export function useBrowseListings(rows: ListingSummary[], category: CategoryGroup | null = null, sort = '') {
  const [now, setNow] = useState(Date.now);
  const result = browseListings(rows, category, sort, now);
  const { nextChange } = result;

  // Regroup at expiry or when an auction enters the last hour. Resync when
  // returning to a tab where the browser may have throttled the timer.
  useEffect(() => {
    const refresh = () => setNow(Date.now());
    const timer = Number.isFinite(nextChange)
      ? window.setTimeout(refresh, Math.min(Math.max(0, nextChange - Date.now()), 2147483647))
      : undefined;
    document.addEventListener('visibilitychange', refresh);
    return () => {
      window.clearTimeout(timer);
      document.removeEventListener('visibilitychange', refresh);
    };
  }, [nextChange, now]);

  return result;
}
