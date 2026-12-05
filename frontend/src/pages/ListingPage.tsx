import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { getListing } from '../api/client';
import { buttonClassName } from '../components/buttonStyles';
import Button from '../components/Button';
import ListingPhoto from '../components/ListingPhoto';
import PageHeader from '../components/PageHeader';
import SizeBadge from '../components/SizeBadge';
import StatusPill from '../components/StatusPill';
import BidPanel from '../components/listing/BidPanel';
import ClaimPanel from '../components/listing/ClaimPanel';
import '../components/listing/listing.css';
import { formatDropDate, formatWindow } from '../format';
import { useAuth } from '../auth/AuthContext';
import { ApiError, type ListingDetails } from '../types';

type LoadResult =
  | { id: string; kind: 'loaded'; details: ListingDetails }
  | { id: string; kind: 'not-found' }
  | { id: string; kind: 'error' };

const MODE_LABELS = {
  free: 'Free claim',
  fixed: 'Fixed price',
  auction: 'Auction',
} as const;

function capitalize(text: string): string {
  return text.charAt(0).toUpperCase() + text.slice(1);
}

export default function ListingPage() {
  const { listingId = '' } = useParams();
  const { profile } = useAuth();
  const [result, setResult] = useState<LoadResult | null>(null);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let cancelled = false;
    getListing(listingId)
      .then((details) => {
        if (!cancelled) setResult({ id: listingId, kind: 'loaded', details });
      })
      .catch((caught: unknown) => {
        if (cancelled) return;
        const notFound = caught instanceof ApiError && caught.code === 'NOT_FOUND';
        setResult({ id: listingId, kind: notFound ? 'not-found' : 'error' });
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
        <PageHeader title="Could not load this listing" description="Check your connection and try again." />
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
  const pickupWindow = formatWindow(listing.pickupWindowStart, listing.pickupWindowEnd);

  const eyebrow = drop ? (
    <Link to={`/drops/${drop.id}`} className="listing-page-drop-link">
      {drop.name}
      <span className="listing-page-drop-date"> · {formatDropDate(drop.date)}</span>
    </Link>
  ) : (
    'Not tied to a drop'
  );

  return (
    <div className="container listing-page">
      <div className="listing-page-layout">
        <div className="listing-page-head">
          <PageHeader eyebrow={eyebrow} title={listing.title} />
          <ul className="listing-page-tags" aria-label="Listing details">
            <li>
              <SizeBadge size={listing.size} />
            </li>
            <li className="listing-page-tag">{capitalize(listing.condition)}</li>
            <li className="listing-page-tag">{MODE_LABELS[listing.mode]}</li>
            {listing.isDemo && (
              <li>
                <StatusPill status="demo" label="Demo listing" />
              </li>
            )}
          </ul>
        </div>

        <div className="listing-page-media">
          <ListingPhoto listing={listing} loading="eager" />
        </div>

        <div className="listing-page-facts">
          {listing.description && <p className="listing-page-description">{listing.description}</p>}
          <dl className="listing-page-dl">
            <div>
              <dt>Seller</dt>
              <dd>{seller.name}</dd>
            </div>
            <div>
              <dt>Pickup spot</dt>
              <dd>{listing.pickupLocation}</dd>
            </div>
            <div>
              <dt>Pickup window</dt>
              <dd>{pickupWindow}</dd>
            </div>
            <div>
              <dt>Size</dt>
              <dd>{listing.size ?? 'No size'}</dd>
            </div>
            <div>
              <dt>Condition</dt>
              <dd>{capitalize(listing.condition)}</dd>
            </div>
            <div>
              <dt>Drop</dt>
              <dd>{drop ? drop.name : 'Not tied to a drop'}</dd>
            </div>
          </dl>
          <p className="listing-page-footnote muted">
            Pickup is at a public campus spot. Any payment happens in person at pickup.
          </p>
        </div>

        <div className="listing-page-action">
          {!profile ? (
            <section className="bid-panel listing-page-claim">
              <p>Sign in to reserve, claim, or bid on this listing.</p>
              <Link
                to="/account"
                state={{ from: `/listings/${listing.id}` }}
                className={buttonClassName('primary')}
              >
                Sign in
              </Link>
            </section>
          ) : !listing.commerceId ? (
            <section className="bid-panel listing-page-claim">
              <p>This legacy listing is visible, but marketplace actions are unavailable.</p>
            </section>
          ) : listing.mode === 'auction' ? (
            <BidPanel
              key={listing.commerceId ?? listing.id}
              listingId={listing.commerceId}
              sellerId={listing.sellerId}
              userId={profile.id}
              initialAuction={auction}
            />
          ) : (
            <ClaimPanel key={listing.id} listing={listing} userId={profile.id} pickupId={pickupId} />
          )}
        </div>
      </div>
    </div>
  );
}
