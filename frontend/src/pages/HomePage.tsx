import { useEffect, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { listListings } from '../api/client';
import Button from '../components/Button';
import EmptyState from '../components/EmptyState';
import ListingCard from '../components/ListingCard';
import MarketplaceBanner from '../components/MarketplaceBanner';
import { useResource } from '../components/storefront/useResource';
import { CATEGORY_GROUP_LIST, categoryLabel, categorySearch, groupForSlug } from '../categories';
import { browseListings } from '../browse';
import type { ListingSummary } from '../types';
import { useBrowsePosition } from '../hooks/useBrowsePosition';
import { SHOP_PATH } from '../marketplaceRoutes';
import './home.css';

function Categories() {
  const [params] = useSearchParams();
  const selected = groupForSlug(params.get('category'));
  const bar = useRef<HTMLElement>(null);
  useEffect(() => {
    const row = bar.current;
    const tab = row?.querySelector('[aria-current]');
    if (!row || !tab) return;
    // Reveal the tab horizontally without moving the document or the hero.
    const bounds = row.getBoundingClientRect();
    const active = tab.getBoundingClientRect();
    if (active.left < bounds.left) row.scrollLeft += active.left - bounds.left;
    if (active.right > bounds.right) row.scrollLeft += active.right - bounds.right;
  }, [selected]);
  return (
    <nav ref={bar} className="categories" aria-label="Categories">
      {[null, ...CATEGORY_GROUP_LIST].map((group) => {
        const name = categoryLabel(group);
        return (
          <Link key={name} aria-current={selected === group ? 'page' : undefined}
            to={{ pathname: SHOP_PATH, search: categorySearch(params, group) }}
            state={{ focusFeed: true }}>
            {!group && <svg aria-hidden="true" width="15" height="15" viewBox="0 0 20 20" fill="currentColor">
              <path d="m8 2 2 5.5 5.5 2L10 12l-2 5.5L5.8 12 .5 9.5 5.8 7.5 8 2ZM16 0l1.1 2.7L20 4l-2.9 1.1L16 8l-1.2-2.9L12 4l2.8-1.3Z" />
            </svg>}
            {name}
          </Link>
        );
      })}
    </nav>
  );
}

function Grid({ items }: { items: ListingSummary[] }) {
  return (
    <ul className="home-grid">
      {items.map((summary) => (
        <li key={summary.listing.id}><ListingCard summary={summary} /></li>
      ))}
    </ul>
  );
}

export default function HomePage() {
  const [params, setParams] = useSearchParams();
  const selected = groupForSlug(params.get('category'));
  const query = params.get('q')?.trim() ?? '';
  const sort = params.get('sort') ?? '';
  const listings = useResource(query, () => listListings({ q: query }));
  const feed = useBrowsePosition(listings.status === 'loading');
  const [now, setNow] = useState(Date.now);
  const { items, ending, nextChange } = browseListings(
    listings.status === 'ready' ? listings.data : [], selected, sort, now,
  );
  // Individual countdowns tick locally. Only regroup when an auction enters
  // the last hour or expires, including on return from a background tab.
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
  }, [nextChange]);

  return (
    <>
      {!query && !selected && <MarketplaceBanner listings={listings.status === 'ready' ? listings.data : []} />}
      <div className="home" ref={feed}>
        <div className="feed-head">
          <div className="feed-heading">
            <h1 tabIndex={-1}>{query ? 'Search results' : selected ? categoryLabel(selected) : 'Campus marketplace'}</h1>
            {listings.status === 'ready' && <span role="status">{items.length} {items.length === 1 ? 'listing' : 'listings'}</span>}
          </div>
          <label className="feed-sort">
            <svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2" fill="none">
              <path d="M7 20V4L3 8m8 8h10m-10-5h7m-7-5h4" />
            </svg>
            <select value={sort} aria-label="Sort listings" onChange={(event) => {
              const next = new URLSearchParams(params);
              if (event.target.value) next.set('sort', event.target.value);
              else next.delete('sort');
              setParams(next, { state: { showFeed: true } });
            }}>
              <option value="">Newest first</option>
              <option value="low">Lowest price</option>
              <option value="high">Highest price</option>
            </select>
          </label>
          {(selected || query) && <div className="feed-filters">
            {query && <span>Matching “{query}”</span>}<Link to={SHOP_PATH} state={{ focusFeed: true }}>Clear filters</Link>
          </div>}
        </div>
        <Categories />
        {listings.status === 'loading' ? <p role="status">Loading listings…</p>
          : listings.status === 'error' ? (
            <div role="alert"><EmptyState title="Could not load listings"
              action={<Button variant="secondary" onClick={listings.retry}>Try again</Button>} /></div>
          ) : items.length ? <Grid items={items} /> : (
            <EmptyState title={query || selected ? 'No matching listings' : 'Nothing listed yet'}
              body={query || selected ? 'Try a different search or clear the filters.' : 'Be the first to list something on campus.'} />
          )}
        {ending.length > 0 && (
          <section className="ending">
            <h2>Ending soon</h2>
            <Grid items={ending} />
          </section>
        )}
      </div>
    </>
  );
}
