import { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { listMyListings, listMyOrders } from '../api/client';
import Button from '../components/Button';
import { buttonClassName } from '../components/buttonStyles';
import EmptyState from '../components/EmptyState';
import ListingPhoto from '../components/ListingPhoto';
import PageHeader from '../components/PageHeader';
import '../components/pickups/pickups.css';
import '../components/history.css';
import { formatMoney, formatWindow, priceText } from '../format';
import { useCurrentUser } from '../session';
import type { BuyerOrder, ListingSummary } from '../types';
import { historyListingHref } from '../listingNavigation';

type Tab = 'selling' | 'buying';
type Load<T> = { status: 'loading' } | { status: 'error'; message: string } | { status: 'ready'; items: T[] };
type ListingState = 'Available' | 'Sold' | 'Ended';

// Loads once per attempt; retry() starts another attempt.
function useHistory<T>(fetch: () => Promise<T[]>) {
  const [state, setState] = useState<Load<T>>({ status: 'loading' });
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    let cancelled = false;
    fetch()
      .then((items) => {
        if (!cancelled) setState({ status: 'ready', items });
      })
      .catch((error: unknown) => {
        if (!cancelled) setState({ status: 'error', message: error instanceof Error ? error.message : 'Something went wrong.' });
      });
    return () => {
      cancelled = true;
    };
  }, [fetch, attempt]);
  return {
    state,
    retry: () => {
      setState({ status: 'loading' });
      setAttempt((count) => count + 1);
    },
  };
}

function listingState({ listing, auction }: ListingSummary): ListingState {
  if (listing.catalogStatus) {
    if (listing.catalogStatus === 'Sold') return 'Sold';
    if (listing.catalogStatus !== 'Available') return 'Ended';
    return auction && new Date(auction.deadline).getTime() <= Date.now() ? 'Ended' : 'Available';
  }
  if (listing.status === 'active') return 'Available';
  if (listing.status === 'claimed' || listing.status === 'reserved') return 'Sold';
  return auction?.leaderId ? 'Sold' : 'Ended';
}

function sellingPrice(item: ListingSummary, state: ListingState): string {
  const { listing, auction } = item;
  if (listing.mode !== 'auction' || state === 'Available') return priceText(listing, auction);
  return auction?.currentHighBid != null ? `Winning bid ${formatMoney(auction.currentHighBid)}` : 'No bids';
}

const ORDER_KIND: Record<BuyerOrder['source'], string> = {
  fixed: 'Bought',
  claim: 'Claimed',
  auction: 'Won at auction',
};

function postedDate(iso: string): string {
  const date = new Date(iso);
  return Number.isNaN(date.getTime())
    ? 'Date unknown'
    : date.toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' });
}

function SkeletonRows() {
  return (
    <ul className="pickup-list" aria-hidden="true">
      {[0, 1].map((index) => (
        <li key={index} className="pickup-row pickup-row--skeleton">
          <div className="pickup-row__photo pickup-skeleton" />
          <div className="pickup-row__body">
            <div className="pickup-skeleton pickup-skeleton__line pickup-skeleton__line--wide" />
            <div className="pickup-skeleton pickup-skeleton__line" />
          </div>
        </li>
      ))}
    </ul>
  );
}

function Status<T>({ state, retry, what }: { state: Load<T>; retry: () => void; what: string }) {
  if (state.status === 'loading') {
    return (
      <>
        <p role="status" className="visually-hidden">Loading your {what}</p>
        <SkeletonRows />
      </>
    );
  }
  if (state.status === 'error') {
    return (
      <div className="pickup-error" role="alert">
        <h3 className="pickup-error__title">Could not load your {what}</h3>
        <p>{state.message}</p>
        <Button variant="secondary" onClick={retry}>Try again</Button>
      </div>
    );
  }
  return null;
}

function SellingRow({ item }: { item: ListingSummary }) {
  const state = listingState(item);
  const href = historyListingHref(item);
  const body = (
    <>
        <ListingPhoto listing={item.listing} className="pickup-row__photo" decorative />
        <div className="pickup-row__body">
          <h3 className="pickup-row__title">{item.listing.title}</h3>
          <p className="pickup-row__mode">{sellingPrice(item, state)}</p>
          <dl className="pickup-row__facts">
            <div>
              <dt>Posted</dt>
              <dd><time dateTime={item.listing.createdAt}>{postedDate(item.listing.createdAt)}</time></dd>
            </div>
          </dl>
          <span className={`history-status history-status--${state.toLowerCase()}`}>{state}</span>
        </div>
        {href && <span className="pickup-row__chevron" aria-hidden="true">›</span>}
    </>
  );
  return (
    <li>{href ? <Link to={href} className="pickup-row">{body}</Link>
      : <div className="pickup-row">{body}</div>}</li>
  );
}

function OrderRow({ order }: { order: BuyerOrder }) {
  const body = (
    <>
      <ListingPhoto listing={{ id: order.listingId ?? order.id, title: order.title, photos: order.photos }}
        className="pickup-row__photo" decorative />
      <div className="pickup-row__body">
        <h3 className="pickup-row__title">{order.title}</h3>
        <p className="pickup-row__mode">
          {ORDER_KIND[order.source]} · {order.amount > 0 ? formatMoney(order.amount) : '$0'}
        </p>
        <dl className="pickup-row__facts">
          <div><dt>From</dt><dd>{order.sellerName}</dd></div>
          <div><dt>Where</dt><dd>{order.location}</dd></div>
          <div>
            <dt>When</dt>
            <dd><time dateTime={order.windowStart}>{formatWindow(order.windowStart, order.windowEnd)}</time></dd>
          </div>
        </dl>
        <span className="history-status">{order.status}</span>
      </div>
    </>
  );
  return (
    <li>
      {order.pickupId ? (
        <Link to={`/pickups/${order.pickupId}`} className="pickup-row">
          {body}
          <span className="pickup-row__chevron" aria-hidden="true">›</span>
        </Link>
      ) : (
        <div className="pickup-row">{body}</div>
      )}
    </li>
  );
}

export default function HistoryPage() {
  const user = useCurrentUser();
  const [params, setParams] = useSearchParams();
  const tab: Tab = params.get('tab') === 'buying' ? 'buying' : 'selling';
  const selling = useHistory(listMyListings);
  const buying = useHistory(listMyOrders);

  function choose(next: Tab) {
    setParams(next === 'selling' ? {} : { tab: next }, { replace: true });
  }

  const tabs: Array<{ id: Tab; label: string; count: number | null }> = [
    { id: 'selling', label: 'Selling', count: selling.state.status === 'ready' ? selling.state.items.length : null },
    { id: 'buying', label: 'Buying', count: buying.state.status === 'ready' ? buying.state.items.length : null },
  ];

  return (
    <div className="container pickup-page">
      <PageHeader
        eyebrow={user.name}
        title="History"
        description="What you've posted and what you've bought, claimed or won."
      />

      <div className="history-tabs" role="tablist" aria-label="History">
        {tabs.map(({ id, label, count }) => (
          <button key={id} id={`history-tab-${id}`} type="button" role="tab" className="history-tab"
            aria-selected={tab === id} aria-controls={`history-panel-${id}`} tabIndex={tab === id ? 0 : -1}
            onClick={() => choose(id)}
            onKeyDown={(event) => {
              if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
              const next: Tab = id === 'selling' ? 'buying' : 'selling';
              choose(next);
              document.getElementById(`history-tab-${next}`)?.focus();
            }}>
            {label}
            {count !== null && <span className="pickup-section__count">{count}</span>}
          </button>
        ))}
      </div>

      <section id="history-panel-selling" role="tabpanel" aria-labelledby="history-tab-selling"
        className="pickup-section history-panel" hidden={tab !== 'selling'}>
        <Status state={selling.state} retry={selling.retry} what="listings" />
        {selling.state.status === 'ready' && (selling.state.items.length > 0 ? (
          <ul className="pickup-list">
            {selling.state.items.map((item) => <SellingRow key={item.listing.id} item={item} />)}
          </ul>
        ) : (
          <EmptyState headingLevel={3} title="You haven't posted anything yet"
            body="Your listings show up here with their price and status."
            action={<Link to="/sell" className={buttonClassName('secondary')}>Sell an item</Link>} />
        ))}
      </section>

      <section id="history-panel-buying" role="tabpanel" aria-labelledby="history-tab-buying"
        className="pickup-section history-panel" hidden={tab !== 'buying'}>
        <Status state={buying.state} retry={buying.retry} what="orders" />
        {buying.state.status === 'ready' && (buying.state.items.length > 0 ? (
          <ul className="pickup-list">
            {buying.state.items.map((order) => <OrderRow key={order.id} order={order} />)}
          </ul>
        ) : (
          <EmptyState headingLevel={3} title="No orders yet"
            body="Items you buy, claim or win show up here with their pickup details."
            action={<Link to="/" className={buttonClassName('secondary')}>Browse listings</Link>} />
        ))}
      </section>
    </div>
  );
}
