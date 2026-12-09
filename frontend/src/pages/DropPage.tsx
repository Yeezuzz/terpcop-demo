import { useCallback } from 'react';
import { Link, useParams, useSearchParams } from 'react-router-dom';
import { getDrop, listListings } from '../api/client';
import Button from '../components/Button';
import { buttonClassName } from '../components/buttonStyles';
import EmptyState from '../components/EmptyState';
import PageHeader from '../components/PageHeader';
import StatusPill from '../components/StatusPill';
import DropFilters, { type DropFilterValues } from '../components/storefront/DropFilters';
import ExternalLink from '../components/storefront/ExternalLink';
import ListingResults from '../components/storefront/ListingResults';
import { useResource, type ResourceState } from '../components/storefront/useResource';
import '../components/storefront/storefront.css';
import { formatDropDate } from '../format';
import { useBrowseListings } from '../hooks/useBrowseListings';
import { ApiError, SIZES, type Drop, type Size } from '../types';

function sizeFromParam(value: string | null): Size | null {
  return SIZES.find((option) => option === value) ?? null;
}

export default function DropPage() {
  const { dropId = '' } = useParams();
  const [searchParams, setSearchParams] = useSearchParams();
  const q = (searchParams.get('q') ?? '').trim();
  const size = sizeFromParam(searchParams.get('size'));

  const drop = useResource(`drop-${dropId}`, () => getDrop(dropId));
  const loaded = useResource(`listings-${dropId}-${q}-${size ?? ''}`, () =>
    listListings({ dropId, q: q || undefined, size: size ?? undefined }),
  );
  const { items } = useBrowseListings(loaded.status === 'ready' ? loaded.data : []);
  const listings = loaded.status === 'ready' ? { ...loaded, data: items } : loaded;

  // Filters live in the query string so they survive a refresh. Replace the
  // history entry so typing does not fill the back stack.
  const handleFilterChange = useCallback(
    (next: DropFilterValues) => {
      setSearchParams(
        (current) => {
          const params = new URLSearchParams(current);
          if (next.q) params.set('q', next.q);
          else params.delete('q');
          if (next.size) params.set('size', next.size);
          else params.delete('size');
          return params;
        },
        { replace: true },
      );
    },
    [setSearchParams],
  );

  const clearFilters = () => handleFilterChange({ q: '', size: null });

  if (drop.status === 'loading') {
    return (
      <div className="container storefront-page">
        <p className="visually-hidden" role="status">
          Loading drop
        </p>
        <div className="storefront-drop-header storefront-drop-header--skeleton" aria-hidden="true">
          <span className="storefront-skeleton storefront-skeleton--pill" />
          <span className="storefront-skeleton storefront-skeleton--heading" />
          <span className="storefront-skeleton storefront-skeleton--line storefront-skeleton--short" />
        </div>
      </div>
    );
  }

  if (drop.status === 'error') {
    const notFound = drop.error instanceof ApiError && drop.error.code === 'NOT_FOUND';
    return (
      <div className="container storefront-page">
        <PageHeader title={notFound ? 'Drop not found' : 'Could not load this drop'} />
        <EmptyState
          title={notFound ? 'We could not find that drop' : 'Something went wrong'}
          body={
            notFound
              ? 'The link may be wrong or the drop was removed. Browse the drops on the home page instead.'
              : 'Please try again in a moment.'
          }
          action={
            notFound ? (
              <Link to="/" className={buttonClassName('secondary')}>
                Back to home
              </Link>
            ) : (
              <Button variant="secondary" onClick={drop.retry}>
                Try again
              </Button>
            )
          }
        />
      </div>
    );
  }

  const current = drop.data;
  const isUpcoming = current.status === 'upcoming';
  const hasFilters = Boolean(q || size);

  return (
    <div className="container storefront-page">
      <p className="storefront-breadcrumb">
        <Link to="/">← All drops</Link>
      </p>
      <PageHeader
        eyebrow={<DropPills drop={current} />}
        title={current.name}
        description={<DropMeta drop={current} />}
      />

      {current.isPlaceholder && (
        <p className="storefront-placeholder-note">
          This is a placeholder drop for the demo. Its event details still need a real source.
        </p>
      )}

      {isUpcoming ? (
        <EmptyState
          title="Upcoming. Items appear after the event"
          body="Once the event happens, students can list what they picked up here. Check back after the drop."
          action={
            <Link to="/" className={buttonClassName('secondary')}>
              Browse past drops
            </Link>
          }
        />
      ) : (
        <section className="storefront-section" aria-labelledby="drop-items-heading">
          <h2 id="drop-items-heading" className="visually-hidden">
            Items from this drop
          </h2>
          <DropFilters q={q} size={size} onChange={handleFilterChange} />
          <div className="storefront-results-bar">
            <p className="storefront-results-count" role="status">
              {resultsText(listings, q, size)}
            </p>
            {hasFilters && (
              <button type="button" className="storefront-text-button" onClick={clearFilters}>
                Clear filters
              </button>
            )}
          </div>
          <ListingResults
            state={listings}
            onRetry={listings.retry}
            skeletonCount={8}
            errorTitle="Could not load items"
            empty={
              <EmptyState
                title={hasFilters ? 'No items match' : 'No items listed yet'}
                headingLevel={3}
                body={
                  hasFilters
                    ? 'Try another size or a shorter search.'
                    : 'Nothing from this drop is listed right now. Check back soon.'
                }
                action={
                  hasFilters ? (
                    <Button variant="secondary" onClick={clearFilters}>
                      Clear filters
                    </Button>
                  ) : undefined
                }
              />
            }
          />
        </section>
      )}
    </div>
  );
}

function DropPills({ drop }: { drop: Drop }) {
  return (
    <span className="storefront-pill-row">
      {drop.status === 'upcoming' ? (
        <StatusPill status="upcoming" />
      ) : (
        <StatusPill status="ended" label="Past drop" />
      )}
      {drop.isPlaceholder && <StatusPill status="demo" label="Placeholder, source needed" />}
    </span>
  );
}

function DropMeta({ drop }: { drop: Drop }) {
  return (
    <span className="storefront-drop-meta">
      <span>{formatDropDate(drop.date)}</span>
      {drop.details && <span>{drop.details}</span>}
      {drop.sourceUrl ? (
        <ExternalLink href={drop.sourceUrl}>Event source</ExternalLink>
      ) : (
        <span>No source yet</span>
      )}
    </span>
  );
}

function resultsText(
  listings: ResourceState<unknown[]>,
  q: string,
  size: Size | null,
): string {
  if (listings.status === 'loading') return 'Loading items…';
  if (listings.status === 'error') return 'Items could not be loaded.';
  const count = listings.data.length;
  const noun = count === 1 ? 'item' : 'items';
  const parts = [`${count} ${noun}`];
  if (q) parts.push(`matching “${q}”`);
  if (size) parts.push(`in size ${size}`);
  return parts.join(' ');
}
