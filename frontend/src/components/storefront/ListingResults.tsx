import type { ReactNode } from 'react';
import Button from '../Button';
import EmptyState from '../EmptyState';
import ListingCard from '../ListingCard';
import type { ListingSummary } from '../../types';
import type { ResourceState } from './useResource';

interface ListingResultsProps {
  state: ResourceState<ListingSummary[]>;
  onRetry: () => void;
  // How many skeleton cards to reserve while loading.
  skeletonCount?: number;
  empty: ReactNode;
  errorTitle?: string;
}

// The listing grid with loading skeletons (same size as real cards, so the
// page does not shift), an error state with retry, and an empty state.
export default function ListingResults({
  state,
  onRetry,
  skeletonCount = 8,
  empty,
  errorTitle = 'Could not load items',
}: ListingResultsProps) {
  if (state.status === 'loading') {
    return (
      <ul className="listing-grid" aria-hidden="true">
        {Array.from({ length: skeletonCount }, (_, index) => (
          <li key={index}>
            <ListingCardSkeleton />
          </li>
        ))}
      </ul>
    );
  }

  if (state.status === 'error') {
    return (
      <div role="alert">
        <EmptyState
          title={errorTitle}
          headingLevel={3}
          body="Something went wrong while loading. Please try again."
          action={
            <Button variant="secondary" onClick={onRetry}>
              Try again
            </Button>
          }
        />
      </div>
    );
  }

  if (state.data.length === 0) return <>{empty}</>;

  return (
    <ul className="listing-grid">
      {state.data.map((summary) => (
        <li key={summary.listing.id}>
          <ListingCard summary={summary} />
        </li>
      ))}
    </ul>
  );
}

function ListingCardSkeleton() {
  return (
    <div className="storefront-card-skeleton">
      <div className="storefront-card-skeleton__photo storefront-skeleton" />
      <div className="storefront-card-skeleton__title">
        <span className="storefront-skeleton storefront-skeleton--line" />
        <span className="storefront-skeleton storefront-skeleton--line storefront-skeleton--short" />
      </div>
      <span className="storefront-skeleton storefront-skeleton--line storefront-skeleton--short" />
    </div>
  );
}
