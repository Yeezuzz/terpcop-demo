import { useCallback, useEffect, useRef, useState } from 'react';
import { getAuctionState } from '../api/client';
import { ApiError, type AuctionState } from '../types';

export const AUCTION_POLL_MS = 2000;

export interface UseAuctionStateResult {
  state: AuctionState | null;
  // The last polling error, cleared by the next successful response.
  error: ApiError | null;
  // Fetch now (e.g. when the countdown hits zero). Safe to call any time.
  refresh: () => void;
  // Apply a state returned by another call, e.g. placeBid().
  applyState: (next: AuctionState) => void;
}

function toApiError(error: unknown): ApiError {
  if (error instanceof ApiError) return error;
  return new ApiError('NOT_FOUND', 'Could not load the auction.');
}

// Polls getAuctionState every 2 seconds until the auction has ended.
// - Never overlaps requests: the next poll is scheduled after the last one settles.
// - Ignores responses older than the newest applied state (e.g. a poll that
//   started before a bid was placed).
// - Pauses while the tab is hidden and refetches as soon as it is shown again.
export function useAuctionState(listingId: string | null): UseAuctionStateResult {
  const [state, setState] = useState<AuctionState | null>(null);
  const [error, setError] = useState<ApiError | null>(null);
  const sequenceRef = useRef(0);
  const appliedRef = useRef(0);
  const endedRef = useRef(false);
  const loadRef = useRef<(() => void) | null>(null);

  useEffect(() => {
    if (!listingId) return undefined;
    let disposed = false;
    let inFlight = false;
    let queued = false;
    let timer: number | undefined;
    endedRef.current = false;

    function schedule() {
      window.clearTimeout(timer);
      if (disposed || endedRef.current || document.visibilityState === 'hidden') return;
      timer = window.setTimeout(load, AUCTION_POLL_MS);
    }

    async function fetchState(id: string) {
      inFlight = true;
      window.clearTimeout(timer);
      const sequence = ++sequenceRef.current;
      try {
        const next = await getAuctionState(id);
        if (!disposed && sequence > appliedRef.current) {
          appliedRef.current = sequence;
          endedRef.current = next.phase ? next.phase === 'closed' : next.ended;
          setState(next);
          setError(null);
        }
      } catch (caught) {
        if (!disposed) setError(toApiError(caught));
      } finally {
        inFlight = false;
        if (queued && !disposed) {
          queued = false;
          load();
        } else {
          schedule();
        }
      }
    }

    function load() {
      if (disposed || !listingId) return;
      if (inFlight) {
        queued = true;
        return;
      }
      void fetchState(listingId);
    }

    function handleVisibility() {
      if (document.visibilityState === 'visible') {
        load();
      } else {
        window.clearTimeout(timer);
      }
    }

    loadRef.current = load;
    document.addEventListener('visibilitychange', handleVisibility);
    load();

    return () => {
      disposed = true;
      window.clearTimeout(timer);
      document.removeEventListener('visibilitychange', handleVisibility);
      loadRef.current = null;
    };
  }, [listingId]);

  const refresh = useCallback(() => {
    loadRef.current?.();
  }, []);

  const applyState = useCallback((next: AuctionState) => {
    appliedRef.current = ++sequenceRef.current;
    endedRef.current = next.phase ? next.phase === 'closed' : next.ended;
    setState(next);
    setError(null);
  }, []);

  return { state, error, refresh, applyState };
}
