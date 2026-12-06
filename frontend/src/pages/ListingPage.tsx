import { useEffect, useState } from 'react';
import { Link, useLocation, useParams } from 'react-router-dom';
import { deleteListing, deleteListingPhoto, getListing } from '../api/client';
import { buttonClassName } from '../components/buttonStyles';
import Button from '../components/Button';
import ListingGallery from '../components/ListingGallery';
import PageHeader from '../components/PageHeader';
import SizeBadge from '../components/SizeBadge';
import StatusPill from '../components/StatusPill';
import BidPanel from '../components/listing/BidPanel';
import ClaimPanel from '../components/listing/ClaimPanel';
import '../components/listing/listing.css';
import { formatDropDate, formatWindow } from '../format';
import { isAuthInitialized, useCurrentUser } from '../session';
import { isLiveDemo } from '../api/mode';
import { signInHref } from '../signInRedirect';
import { ApiError, type ListingDetails } from '../types';

type LoadResult =
  | { id: string; kind: 'loaded'; details: ListingDetails }
  | { id: string; kind: 'not-found' }
  | { id: string; kind: 'error'; message: string };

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
  const user = useCurrentUser();
  const location = useLocation();
  const [result, setResult] = useState<LoadResult | null>(null);
  const [attempt, setAttempt] = useState(0);
  const [manageError, setManageError] = useState('');
  const [deletion, setDeletion] = useState<'deleted' | 'archived' | null>(null);
  const [deleting, setDeleting] = useState(false);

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
  const isSeller = user.id === listing.sellerId;
  const pickupWindow = formatWindow(listing.pickupWindowStart, listing.pickupWindowEnd);

  async function removePhoto(photoId: string) {
    setManageError('');
    try {
      await deleteListingPhoto(listing.id, photoId);
      setAttempt((value) => value + 1);
    } catch (caught) {
      setManageError(caught instanceof Error ? caught.message : 'Could not delete that photo.');
    }
  }

  async function removeListing() {
    setDeleting(true);
    setManageError('');
    try {
      setDeletion(await deleteListing(listing.id));
    } catch (caught) {
      setManageError(caught instanceof Error ? caught.message : 'Could not delete this listing.');
    } finally {
      setDeleting(false);
    }
  }

  if (deletion) {
    return (
      <div className="container listing-page">
        <PageHeader title={deletion === 'archived' ? 'Listing archived' : 'Listing deleted'}
          description={deletion === 'archived' ? 'This listing is hidden from browse. Its offers, bids, pickup, and photos are retained.' : 'The listing and its photos were removed.'} />
        <Link to="/" className={buttonClassName('secondary')}>Browse listings</Link>
      </div>
    );
  }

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
          {isLiveDemo && isSeller && listing.photoItems?.length ? (
            <section className="listing-photo-management" aria-label="Manage listing photos">
              <h2>Manage photos</h2>
              {listing.photoItems.map((photo, index) => (
                <div className="listing-photo-management__row" key={photo.id}>
                  <span>Photo {index + 1}</span>
                  <Button variant="secondary" onClick={() => void removePhoto(photo.id)}>Remove photo</Button>
                </div>
              ))}
            </section>
          ) : null}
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
              <dd>{listing.pickupLocation || 'Shared in the pickup card'}</dd>
            </div>
            <div>
              <dt>Pickup window</dt>
              <dd>{listing.pickupWindowStart ? pickupWindow : 'Shared in the pickup card'}</dd>
            </div>
            <div><dt>Category</dt><dd>{capitalize(listing.category)}</dd></div>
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
          {listing.commerceListingId === null ? (
            <p className="muted">Live commerce is unavailable for this catalog listing.</p>
          ) : isLiveDemo && !isAuthInitialized() ? (
            <p className="muted" role="status">Restoring your Supabase session…</p>
          ) : user.id === 'signed-out' || user.id === 'profile-required' ? (
            // Browsing stays public; acting requires an Auth session and
            // marketplace profile. Return here after sign-in/onboarding.
            <div className="listing-page-sign-in">
              <p className="muted">
                {user.id === 'profile-required' ? 'Complete your profile to ' : 'Sign in to '}
                {listing.mode === 'auction' ? 'bid on' : listing.mode === 'free' ? 'claim' : 'buy'} this item.
              </p>
              <Link
                to={signInHref(`${location.pathname}${location.search}`)}
                className={buttonClassName('primary', true)}
              >
                {user.id === 'profile-required'
                  ? listing.mode === 'auction' ? 'Set up profile to bid' : listing.mode === 'free' ? 'Set up profile to claim' : 'Set up profile to buy'
                  : listing.mode === 'auction' ? 'Sign in to bid' : listing.mode === 'free' ? 'Sign in to claim' : 'Sign in to buy'}
              </Link>
            </div>
          ) : listing.mode === 'auction' ? (
            <BidPanel
              key={listing.id}
              listingId={listing.id}
              sellerId={listing.sellerId}
              userId={user.id}
              initialAuction={auction}
            />
          ) : (
            <ClaimPanel key={listing.id} listing={listing} userId={user.id} pickupId={pickupId} />
          )}
        </div>
        {isLiveDemo && isSeller && (
          <section className="listing-manage" aria-label="Manage listing">
            <Button variant="secondary" loading={deleting} loadingLabel="Removing listing…" onClick={() => void removeListing()}>
              Delete listing
            </Button>
            {manageError && <p className="field-error" role="alert">{manageError}</p>}
          </section>
        )}
      </div>
    </div>
  );
}
