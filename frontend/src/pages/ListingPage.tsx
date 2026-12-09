import { useCallback, useEffect, useState } from 'react';
import { Link, Navigate, useLocation, useParams } from 'react-router-dom';
import { getListing } from '../api/client';
import { buttonClassName } from '../components/buttonStyles';
import Button from '../components/Button';
import ListingFacts from '../components/listing/ListingFacts';
import ListingGallery from '../components/ListingGallery';
import PageHeader from '../components/PageHeader';
import Price from '../components/Price';
import Countdown from '../components/Countdown';
import SizeBadge from '../components/SizeBadge';
import StatusPill from '../components/StatusPill';
import BidPanel from '../components/listing/BidPanel';
import ClaimPanel from '../components/listing/ClaimPanel';
import '../components/listing/listing.css';
import { capitalize, formatDropDate, formatWindow } from '../format';
import { useCurrentUser } from '../session';
import { signInHref } from '../signInRedirect';
import { ApiError, type ListingDetails } from '../types';
import { isSoldListing } from '../listingNavigation';

type LoadResult =
  | { id: string; kind: 'loaded'; details: ListingDetails }
  | { id: string; kind: 'not-found' }
  | { id: string; kind: 'error'; message: string };

const MODE_LABELS = {
  free: 'Free claim',
  fixed: 'Fixed price',
  auction: 'Auction',
} as const;

export default function ListingPage() {
  const [expiredAuction, setExpiredAuction] = useState<string | null>(null);
  const { listingId = '' } = useParams();
  const user = useCurrentUser();
  const location = useLocation();
  const [result, setResult] = useState<LoadResult | null>(null);
  const [attempt, setAttempt] = useState(0);
  const handleSold = useCallback((pickupId: string | null) => {
    setResult((current) => current?.kind === 'loaded' ? { ...current, details: {
      ...current.details, pickupId,
      listing: { ...current.details.listing, catalogStatus: 'Sold' },
    } } : current);
  }, []);

  useEffect(() => {
    let cancelled = false;
    getListing(listingId)
      .then((details) => {
        if (!cancelled) setResult({ id: listingId, kind: 'loaded', details });
      })
      .catch((caught: unknown) => {
        if (cancelled) return;
        const notFound = caught instanceof ApiError && caught.code === 'NOT_FOUND';
        setResult(notFound ? { id: listingId, kind: 'not-found' } : {
          id: listingId, kind: 'error',
          message: caught instanceof Error ? caught.message : 'Check your connection and try again.',
        });
      });
    return () => {
      cancelled = true;
    };
  }, [listingId, attempt]);

  // A result for a different listing id means the new one is still loading.
  const current = result && result.id === listingId ? result : null;

  if (!current) {
    return (
      <div className="container listing-page">
        <p className="listing-page-loading muted" role="status">
          Loading listing…
        </p>
      </div>
    );
  }

  if (current.kind === 'not-found') {
    return (
      <div className="container listing-page">
        <PageHeader
          title="Listing not found"
          description="It may have been removed, or the link is wrong."
        />
        <Link to="/" className={buttonClassName('secondary')}>
          Back to home
        </Link>
      </div>
    );
  }

  if (current.kind === 'error') {
    return (
      <div className="container listing-page">
        <PageHeader title="Could not load this listing" description={current.message} />
        <Button
          variant="secondary"
          onClick={() => {
            setResult(null);
            setAttempt((value) => value + 1);
          }}
        >
          Try again
        </Button>
      </div>
    );
  }

  const { listing, auction, drop, seller, pickupId } = current.details;
  if (isSoldListing(current.details)) {
    if (pickupId) return <Navigate to={`/pickups/${pickupId}`} replace />;
    return (
      <div className="container listing-page">
        <PageHeader title="This item has been sold"
          description="The listing is no longer available. The buyer and seller can find their pickup card in History." />
        <Link to={user.id === 'signed-out' ? signInHref('/history') : '/history'} className={buttonClassName('secondary')}>
          {user.id === 'signed-out' ? 'Sign in to view History' : 'View History'}
        </Link>
      </div>
    );
  }
  const pickupWindow = formatWindow(listing.pickupWindowStart, listing.pickupWindowEnd);

  const eyebrow = drop ? (
    <Link to={`/drops/${drop.id}`} className="listing-page-drop-link">
      {drop.name}
      <span className="listing-page-drop-date"> · {formatDropDate(drop.date)}</span>
    </Link>
  ) : (
    capitalize(listing.category)
  );

  return (
    <div className="container listing-page">
      <Link className="back-market" to={location.state?.browse ?? '/'} state={{ browseKey: location.state?.browseKey }}>← Back to marketplace</Link>
      <div className="listing-page-layout">
        <div className="listing-page-head">
          <PageHeader eyebrow={eyebrow} title={listing.title} />
          <ul className="listing-page-tags" aria-label="Listing details">
            {listing.size && <li><SizeBadge size={listing.size} /></li>}
            <li className="listing-page-tag">{capitalize(listing.condition)}</li>
            <li className="listing-page-tag">{MODE_LABELS[listing.mode]}</li>
            {listing.catalogStatus && <li className="listing-page-tag">{listing.catalogStatus}</li>}
            {listing.isDemo && (
              <li>
                <StatusPill status="demo" label="Demo listing" />
              </li>
            )}
          </ul>
        </div>

        <div className="listing-page-media">
          <ListingGallery key={listing.id} listing={listing} />
        </div>

        <div className="listing-page-facts">
          <ListingFacts description={listing.description} sellerName={seller.name}
            pickupLocation={listing.pickupLocation || null} pickupWindow={listing.pickupWindowStart && pickupWindow} />
          <p className="listing-page-footnote muted">Meet in a public place on campus. {listing.mode !== 'free' && 'Pay in person at pickup.'}</p>
        </div>

        <div className="listing-page-action">
          {(listing.commerceListingId === null || user.id === 'signed-out') && (
            <div className="public-price">
              {auction ? <>
                <span>{auction.currentHighBid === null ? 'Starting bid' : 'Current bid'}</span>
                <Price auction={auction} listing={auction.closed || expiredAuction === auction.listingId
                  ? { ...listing, retailComparison: null } : listing} />
                <Countdown deadline={auction.deadline} className="bid-panel-countdown"
                  onEnd={() => setExpiredAuction(auction.listingId)} />
              </>
                : <Price listing={listing} />}
            </div>
          )}
          {listing.commerceListingId === null ? (
            <p className="muted">Live commerce is unavailable for this catalog listing.</p>
          ) : user.id === 'signed-out' ? (
            // Signed-out visitors can browse; acting needs an account. After
            // sign-in they return here and still have to click to act.
            <div className="listing-page-sign-in">
              <Link
                to={signInHref(`${location.pathname}${location.search}`)}
                className={buttonClassName('primary', true)}
              >
                {listing.mode === 'auction' ? 'Sign in to bid' : listing.mode === 'free' ? 'Sign in to claim' : 'Sign in to buy'}
              </Link>
            </div>
          ) : listing.mode === 'auction' ? (
            <BidPanel
              key={listing.id}
              listingId={listing.id}
              sellerId={listing.sellerId}
              userId={user.id}
              initialAuction={auction}
              retailOffer={listing.retailComparison}
              onSold={handleSold}
            />
          ) : (
            <ClaimPanel key={listing.id} listing={listing} userId={user.id} pickupId={pickupId} onSold={handleSold} />
          )}
        </div>
      </div>
    </div>
  );
}
