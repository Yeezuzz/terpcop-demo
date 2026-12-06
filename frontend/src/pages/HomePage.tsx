import { useId, useMemo, useState, type ChangeEvent, type FormEvent } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { listListings } from '../api/client';
import Button from '../components/Button';
import { buttonClassName } from '../components/buttonStyles';
import EmptyState from '../components/EmptyState';
import ListingCard from '../components/ListingCard';
import { useResource } from '../components/storefront/useResource';
import { CATEGORY_GROUP_LIST, groupForCategory, groupForSlug, type CategoryGroup } from '../categories';
import type { ListingSummary } from '../types';
import '../components/storefront/storefront.css';
import './home.css';

// Fetch the whole active list, filter by group on the client, then cap what
// renders. Filtering after a small limit would make categories look empty.
const FETCH_LIMIT = 100;
const RENDER_LIMIT = 48;
const SKELETON_COUNT = 8;

function itemCount(count: number): string {
  return `${count} ${count === 1 ? 'item' : 'items'}`;
}

function newestFirst(a: ListingSummary, b: ListingSummary): number {
  return b.listing.createdAt.localeCompare(a.listing.createdAt);
}

function SearchIcon() {
  return (
    <svg className="home-search__icon" viewBox="0 0 24 24" width="20" height="20" aria-hidden="true" focusable="false">
      <circle cx="11" cy="11" r="6.5" fill="none" stroke="currentColor" strokeWidth="2" />
      <path d="m16 16 4.5 4.5" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
    </svg>
  );
}

interface HeroProps {
  query: string;
  onQueryChange: (value: string) => void;
}

// Keyword search is deferred: the field accepts text, but neither typing nor
// Enter changes the feed, the URL, or the scroll position yet.
function HomeHero({ query, onQueryChange }: HeroProps) {
  const inputId = useId();
  return (
    <section className="home-hero" aria-labelledby="home-wordmark">
      <div className="home-hero__inner">
        <h1 id="home-wordmark" className="home-hero__wordmark">TerpCop</h1>
        <span className="home-hero__rule" aria-hidden="true" />
        <form
          role="search"
          className="home-search"
          onSubmit={(event: FormEvent<HTMLFormElement>) => event.preventDefault()}
        >
          <label htmlFor={inputId} className="visually-hidden">
            Search for items
          </label>
          <SearchIcon />
          <input
            id={inputId}
            className="home-search__input"
            type="search"
            placeholder="Search for items"
            autoComplete="off"
            value={query}
            onChange={(event: ChangeEvent<HTMLInputElement>) => onQueryChange(event.target.value)}
          />
        </form>
      </div>
    </section>
  );
}

function categoryHref(group: CategoryGroup | null): string {
  return group ? `/?category=${group.slug}` : '/';
}

interface CategoryNavProps {
  selected: CategoryGroup | null;
}

function CategorySidebar({ selected }: CategoryNavProps) {
  const options: (CategoryGroup | null)[] = [null, ...CATEGORY_GROUP_LIST];
  return (
    <nav className="home-categories" aria-label="Categories">
      <ul className="home-categories__list">
        {options.map((group) => {
          const active = (group?.slug ?? null) === (selected?.slug ?? null);
          return (
            <li key={group?.slug ?? 'for-you'}>
              <Link
                to={categoryHref(group)}
                className={active ? 'home-categories__link home-categories__link--active' : 'home-categories__link'}
                aria-current={active ? 'page' : undefined}
              >
                {group?.name ?? 'For You'}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}

function CategoryPicker({ selected }: CategoryNavProps) {
  const [, setSearchParams] = useSearchParams();
  const selectId = useId();
  return (
    <div className="home-picker">
      <label htmlFor={selectId} className="home-picker__label">
        Category
      </label>
      <select
        id={selectId}
        className="select home-picker__select"
        value={selected?.slug ?? ''}
        onChange={(event) => {
          const slug = event.target.value;
          setSearchParams(slug ? { category: slug } : {});
        }}
      >
        <option value="">For You</option>
        {CATEGORY_GROUP_LIST.map((group) => (
          <option key={group.slug} value={group.slug}>
            {group.name}
          </option>
        ))}
      </select>
    </div>
  );
}

function CardSkeleton() {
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

export default function HomePage() {
  const [searchParams] = useSearchParams();
  // An unknown slug falls back to For You.
  const selected = groupForSlug(searchParams.get('category'));
  // Held above the feed so it survives category changes and retries.
  const [query, setQuery] = useState('');

  // One request for every category: switching groups re-filters on the
  // client, so the hero and navigation never flash a loading state.
  const listings = useResource('home-listings', () => listListings({ limit: FETCH_LIMIT }));

  const visible = useMemo(() => {
    if (listings.status !== 'ready') return [];
    return listings.data
      .filter((summary) => summary.listing.status === 'active')
      .filter((summary) => !selected || groupForCategory(summary.listing.category) === selected.name)
      .sort(newestFirst);
  }, [listings, selected]);

  const heading = selected?.name ?? 'For You';

  let feed;
  if (listings.status === 'loading') {
    feed = (
      <ul className="home-grid" aria-hidden="true">
        {Array.from({ length: SKELETON_COUNT }, (_, index) => (
          <li key={index}>
            <CardSkeleton />
          </li>
        ))}
      </ul>
    );
  } else if (listings.status === 'error') {
    feed = (
      <div role="alert">
        <EmptyState
          title="Could not load listings"
          headingLevel={3}
          body="Something went wrong while loading. Please try again."
          action={
            <Button variant="secondary" onClick={listings.retry}>
              Try again
            </Button>
          }
        />
      </div>
    );
  } else if (visible.length === 0) {
    feed = selected ? (
      <EmptyState
        title={`No items in ${selected.name} yet`}
        headingLevel={3}
        action={
          <Link to="/" className={buttonClassName('secondary')}>
            Back to For You
          </Link>
        }
      />
    ) : (
      <EmptyState
        title="Nothing listed right now"
        headingLevel={3}
        body="Have an item to sell or give away? List it for a classmate."
        action={
          <Link to="/sell" className={buttonClassName('secondary')}>
            Sell an item
          </Link>
        }
      />
    );
  } else {
    feed = (
      <ul className="home-grid">
        {visible.slice(0, RENDER_LIMIT).map((summary) => (
          <li key={summary.listing.id}>
            <ListingCard summary={summary} />
          </li>
        ))}
      </ul>
    );
  }

  return (
    <div className="home">
      <HomeHero query={query} onQueryChange={setQuery} />
      <div className="home-browse">
        <CategorySidebar selected={selected} />
        <section className="home-feed" aria-labelledby="home-feed-heading">
          <div className="home-feed__head">
            <h2 id="home-feed-heading" className="home-feed__title">
              {heading}
            </h2>
            <p className="home-feed__count" role="status">
              {listings.status === 'ready' ? itemCount(visible.length) : ''}
            </p>
          </div>
          <CategoryPicker selected={selected} />
          {feed}
        </section>
      </div>
    </div>
  );
}
