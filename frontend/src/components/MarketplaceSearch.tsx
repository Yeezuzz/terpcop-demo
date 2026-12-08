import { useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import { useLocation, useMatch, useNavigate, useSearchParams } from 'react-router-dom';
import { listListings } from '../api/client';
import { browseListings } from '../browse';
import { CATEGORY_GROUP_LIST, categoryLabel, categorySearch, groupForSlug, type CategoryGroup } from '../categories';
import { formatMoney } from '../format';
import { SHOP_PATH } from '../marketplaceRoutes';
import type { ListingSummary } from '../types';
import ListingPhoto from './ListingPhoto';
import StatusPill from './StatusPill';
import './marketplace-search.css';

type Result = { query: string; listings: ListingSummary[] | null; checkedAt: number };
type Suggestion = { category: CategoryGroup } | { product: ListingSummary };

export default function MarketplaceSearch() {
  const location = useLocation();
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const inShop = Boolean(useMatch(SHOP_PATH));
  const [value, setValue] = useState(inShop ? params.get('q') ?? '' : '');
  const [expanded, setExpanded] = useState(false);
  const [active, setActive] = useState(-1);
  const [result, setResult] = useState<Result | null>(null);
  const form = useRef<HTMLFormElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  const listId = useId();
  const keyword = value.trim();
  const selected = inShop ? groupForSlug(params.get('category')) : null;
  const sort = inShop ? params.get('sort') ?? '' : '';

  useEffect(() => {
    if (!expanded) return;
    const controller = new AbortController();
    const timer = window.setTimeout(async () => {
      try {
        const listings = await listListings({ q: keyword }, controller.signal);
        if (!controller.signal.aborted) setResult({ query: keyword, listings, checkedAt: Date.now() });
      } catch {
        if (!controller.signal.aborted) setResult({ query: keyword, listings: null, checkedAt: Date.now() });
      }
    }, keyword ? 180 : 0);
    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [expanded, keyword]);

  useEffect(() => {
    if (!expanded) return;
    function dismiss(event: PointerEvent) {
      if (!form.current?.contains(event.target as Node)) {
        setExpanded(false);
        setActive(-1);
      }
    }
    document.addEventListener('pointerdown', dismiss);
    return () => document.removeEventListener('pointerdown', dismiss);
  }, [expanded]);

  useLayoutEffect(() => {
    if (!expanded) return;
    const overlay = panel.current;
    if (!overlay) return;
    function fit() {
      if (!overlay || !form.current) return;
      const { top, bottom } = form.current.getBoundingClientRect();
      const remaining = window.innerHeight - bottom;
      const above = remaining < 220 && top > remaining;
      overlay.dataset.above = String(above);
      overlay.style.maxHeight = `${Math.min(400, Math.max(90, (above ? top : remaining) - 18))}px`;
    }
    fit();
    window.addEventListener('resize', fit);
    window.addEventListener('scroll', fit, { passive: true });
    return () => {
      window.removeEventListener('resize', fit);
      window.removeEventListener('scroll', fit);
    };
  }, [expanded]);

  const current = result?.query === keyword ? result : null;
  const products = current?.listings ? browseListings(current.listings, selected, sort, current.checkedAt).items : [];
  const shortcuts = keyword ? [] : CATEGORY_GROUP_LIST.slice(0, 4).map((category): Suggestion => ({ category }));
  const suggestions = [...shortcuts, ...products.slice(0, 5).map((product): Suggestion => ({ product }))];
  const highlighted = expanded && active >= 0 && active < suggestions.length ? active : -1;

  useEffect(() => {
    if (highlighted >= 0) panel.current?.querySelector('[aria-selected="true"]')?.scrollIntoView({ block: 'nearest' });
  }, [highlighted]);

  function close() {
    setExpanded(false);
    setActive(-1);
  }

  function search(text: string) {
    const next = new URLSearchParams(inShop ? params : undefined);
    if (text.trim()) next.set('q', text.trim());
    else next.delete('q');
    close();
    navigate({ pathname: SHOP_PATH, search: next.toString() }, { state: { focusFeed: true } });
  }

  function open(suggestion: Suggestion) {
    close();
    if ('category' in suggestion) {
      const next = new URLSearchParams(inShop ? params : undefined);
      next.delete('q');
      navigate({ pathname: SHOP_PATH, search: categorySearch(next, suggestion.category) }, { state: { focusFeed: true } });
    } else {
      const next = new URLSearchParams(inShop ? params : undefined);
      if (keyword) next.set('q', keyword);
      else next.delete('q');
      const query = next.toString();
      const browse = query ? `${SHOP_PATH}?${query}` : SHOP_PATH;
      const browseKey = browse === location.pathname + location.search ? location.key : undefined;
      navigate(`/listings/${suggestion.product.listing.id}`, { state: { browse, browseKey } });
    }
  }

  const message = !current ? 'Loading products…'
    : current.listings === null ? 'Could not load product suggestions. Press Enter to search the marketplace.'
      : products.length === 0 ? 'No matching products.' : '';

  return (
    <form ref={form} className="market-search" role="search" onSubmit={(event) => {
      event.preventDefault();
      search(value);
    }} onBlur={(event) => {
      if (!event.currentTarget.contains(event.relatedTarget)) close();
    }}>
      <svg className="market-search__icon" width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
        <circle cx="10.5" cy="10.5" r="6.8" /><path d="m16 16 5 5" strokeLinecap="round" />
      </svg>
      <input role="combobox" type="search" name="q" enterKeyHint="search" value={value} autoComplete="off"
        aria-label="Search marketplace" placeholder="Find Anything" aria-autocomplete="list"
        aria-expanded={expanded} aria-controls={expanded ? listId : undefined}
        aria-activedescendant={highlighted >= 0 ? `${listId}-${highlighted}` : undefined}
        onFocus={() => setExpanded(true)} onClick={() => setExpanded(true)}
        onChange={(event) => {
          const next = event.target.value;
          setValue(next);
          if (next.trim() !== keyword) setResult(null);
          setActive(-1);
          setExpanded(true);
          if (!next && inShop && params.has('q')) search('');
        }}
        onKeyDown={(event) => {
          if (event.nativeEvent.isComposing) return;
          if (event.key === 'Escape' && expanded) {
            event.preventDefault();
            close();
          } else if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
            event.preventDefault();
            setExpanded(true);
            if (!suggestions.length) return;
            const delta = event.key === 'ArrowDown' ? 1 : -1;
            const start = highlighted < 0 ? (delta === 1 ? -1 : 0) : highlighted;
            setActive((start + delta + suggestions.length) % suggestions.length);
          } else if (event.key === 'Enter' && highlighted >= 0) {
            event.preventDefault();
            open(suggestions[highlighted]);
          }
        }} />
      <button type="submit" aria-label="Submit search">
        <svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="M20 5v7a2 2 0 0 1-2 2H5m5-5-5 5 5 5" />
        </svg>
      </button>
      {expanded && <div className="market-search__panel" ref={panel}>
        {!keyword && <p className="market-search__caption">Browse categories and recent listings</p>}
        <ul id={listId} role="listbox" aria-label="Marketplace suggestions" className="market-search__options">
          {suggestions.map((option, index) => {
            const props = {
              id: `${listId}-${index}`, role: 'option', 'aria-selected': index === highlighted,
              onMouseDown: (event: React.MouseEvent) => event.preventDefault(),
              onClick: () => open(option),
            };
            if ('category' in option) return (
              <li {...props} key={option.category.slug} className="market-search__category">
                <span>{categoryLabel(option.category)}</span><span aria-hidden="true">↗</span>
              </li>
            );
            const { listing, auction } = option.product;
            return <li {...props} key={listing.id} className="market-search__product">
              <ListingPhoto listing={listing} decorative placeholder="icon" />
              <span className="market-search__product-copy">
                <strong>{listing.title}</strong>
                <span>{listing.mode === 'free' ? 'Free'
                  : listing.price === null ? 'Price unavailable'
                    : `${auction ? 'From ' : ''}${formatMoney(auction?.currentHighBid ?? listing.price)}`}</span>
              </span>
              {listing.isDemo && <StatusPill status="demo" label="Demo" />}
            </li>;
          })}
        </ul>
        <p className="market-search__message" role="status">{message || (keyword ? `${products.length} matching listings. Enter to view all.` : '')}</p>
      </div>}
    </form>
  );
}
