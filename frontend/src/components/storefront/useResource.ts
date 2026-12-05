import { useCallback, useEffect, useRef, useState } from 'react';

export type ResourceState<T> =
  | { status: 'loading' }
  | { status: 'ready'; data: T }
  | { status: 'error'; error: unknown };

interface Settled<T> {
  key: string;
  data?: T;
  error?: unknown;
  failed: boolean;
}

// Loads data for a request key. When the key changes the state goes back to
// 'loading' (derived, so no synchronous setState in the effect) and responses
// for older keys are ignored. retry() runs the same request again.
export function useResource<T>(
  key: string,
  fetcher: () => Promise<T>,
): ResourceState<T> & { retry: () => void } {
  const [attempt, setAttempt] = useState(0);
  const [settled, setSettled] = useState<Settled<T> | null>(null);
  const fetcherRef = useRef(fetcher);
  const requestKey = `${key}#${attempt}`;

  useEffect(() => {
    fetcherRef.current = fetcher;
  });

  useEffect(() => {
    let cancelled = false;
    fetcherRef.current().then(
      (data) => {
        if (!cancelled) setSettled({ key: requestKey, data, failed: false });
      },
      (error: unknown) => {
        if (!cancelled) setSettled({ key: requestKey, error, failed: true });
      },
    );
    return () => {
      cancelled = true;
    };
  }, [requestKey]);

  const retry = useCallback(() => setAttempt((value) => value + 1), []);

  if (!settled || settled.key !== requestKey) return { status: 'loading', retry };
  if (settled.failed) return { status: 'error', error: settled.error, retry };
  return { status: 'ready', data: settled.data as T, retry };
}
