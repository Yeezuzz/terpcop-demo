import { useEffect, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { listListings } from '../api/client';
import Button from '../components/Button';
import EmptyState from '../components/EmptyState';
import ListingCard from '../components/ListingCard';
import { useResource } from '../components/storefront/useResource';
import { CATEGORY_GROUP_LIST, groupForSlug, type CategoryGroupName } from '../categories';
import { browseListings } from '../browse';
import type { ListingSummary } from '../types';
import './home.css';

const icons: Record<CategoryGroupName | 'All', string> = {
  All: 'M3 3h7v7H3zM14 3h7v7h-7zM3 14h7v7H3zM14 14h7v7h-7z',
  'Home & Garden': 'M2 11 12 3l10 8M5 9v12h5v-7h4v7h5V9',
  Entertainment: 'M12 6Q8 3 2 5v14q6-2 10 1 4-3 10-1V5q-6-2-10 1v14',
  'Clothing & Accessories': 'M8 3q4 6 8 0l6 3-2 6-3-1v10H7V11l-3 1-2-6Z',
  Family: 'M12 21 3.5 12C-2 5 7 0 12 7 17 0 26 5 20.5 12Z',
  Electronics: 'M4 16V5h16v11M2 16h20l-1 3H3Z',
  Hobbies: 'M21 12a9 9 0 1 1-18 0 9 9 0 1 1 18 0M12 3v18M3 12h18M6 5q7 7 0 14M18 5q-7 7 0 14',
  Classifieds: 'M3 3h9l10 10-9 9L3 12ZM8 7a1 1 0 1 1 0 2 1 1 0 1 1 0-2',
};

function Categories() {
  const [params] = useSearchParams();
  const selected = groupForSlug(params.get('category'));
  const bar = useRef<HTMLElement>(null);
  useEffect(() => {
    bar.current?.querySelector('[aria-current]')?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  }, [selected]);
  return (
    <nav ref={bar} className="categories" aria-label="Categories">
      {[null, ...CATEGORY_GROUP_LIST].map((group) => {
        const next = new URLSearchParams(params);
        if (group) next.set('category', group.slug);
        else next.delete('category');
        const name = group?.name ?? 'All';
        return (
          <Link key={name} aria-current={selected === group ? 'page' : undefined}
            to={{ pathname: '/', search: next.toString() }}>
            <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round">
              <path d={icons[name]} />
            </svg>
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
    <div className="container home">
      <Categories />
      <div className="feed-head">
        <div className="feed-heading">
          <h1>{selected?.name ?? (query ? 'Search results' : 'Campus marketplace')}</h1>
          {listings.status === 'ready' && <span role="status">{items.length} {items.length === 1 ? 'item' : 'items'}</span>}
        </div>
        <label className="feed-sort">
          <svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2" fill="none">
            <path d="M7 20V4L3 8m8 8h10m-10-5h7m-7-5h4" />
          </svg>
          <select value={sort} aria-label="Sort listings" onChange={(event) => {
            if (event.target.value) params.set('sort', event.target.value);
            else params.delete('sort');
            setParams(params);
          }}>
            <option value="">Newest first</option>
            <option value="low">Lowest price</option>
            <option value="high">Highest price</option>
          </select>
        </label>
        {(selected || query) && <div className="feed-filters">
          {query && <span>Matching “{query}”</span>}<Link to="/">Clear filters</Link>
        </div>}
      </div>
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
  );
}
