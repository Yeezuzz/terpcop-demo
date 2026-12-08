import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { getPickup } from '../api/client';
import { isLiveDemo } from '../api/mode';
import Button from '../components/Button';
import { buttonClassName } from '../components/buttonStyles';
import ListingPhoto from '../components/ListingPhoto';
import PageHeader from '../components/PageHeader';
import SizeBadge from '../components/SizeBadge';
import { pickupMeetingLine, pickupModeLine, pickupRole } from '../components/pickups/pickupText';
import '../components/pickups/pickups.css';
import { formatWindow, initials } from '../format';
import { SHOP_PATH } from '../marketplaceRoutes';
import { useCurrentUser } from '../session';
import { ApiError, type PickupDetails, type Profile } from '../types';

type LoadState =
  | { status: 'loading' }
  | { status: 'not-found' }
  | { status: 'error'; message: string }
  | { status: 'ready'; details: PickupDetails };

function Person({ profile, role, isYou }: { profile: Profile; role: string; isYou: boolean }) {
  return (
    <li className="pickup-person">
      <span className="pickup-person__avatar" aria-hidden="true">
        {initials(profile.name) || '?'}
      </span>
      <span className="pickup-person__text">
        <span className="pickup-person__role">{role}</span>
        <span className="pickup-person__name">
          {profile.name}
          {isYou && <span className="pickup-person__you"> (you)</span>}
        </span>
      </span>
    </li>
  );
}

function DetailSkeleton() {
  return (
    <div className="pickup-detail" aria-hidden="true">
      <div className="pickup-detail__photo pickup-skeleton pickup-skeleton__photo" />
      <div className="pickup-detail__info">
        <div className="pickup-skeleton pickup-skeleton__line pickup-skeleton__line--title" />
        <div className="pickup-skeleton pickup-skeleton__line pickup-skeleton__line--wide" />
        <div className="pickup-skeleton pickup-skeleton__block" />
        <div className="pickup-skeleton pickup-skeleton__block" />
      </div>
    </div>
  );
}

export default function PickupDetailPage() {
  const { pickupId = '' } = useParams();
  const user = useCurrentUser();
  const [state, setState] = useState<LoadState>({ status: 'loading' });
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let cancelled = false;
    getPickup(pickupId)
      .then((details) => {
        if (!cancelled) setState({ status: 'ready', details });
      })
      .catch((error: unknown) => {
        if (cancelled) return;
        if (error instanceof ApiError && error.code === 'NOT_FOUND') {
          setState({ status: 'not-found' });
          return;
        }
        const message = error instanceof Error ? error.message : 'Something went wrong.';
        setState({ status: 'error', message });
      });
    return () => {
      cancelled = true;
    };
  }, [pickupId, attempt]);

  function retry() {
    setState({ status: 'loading' });
    setAttempt((count) => count + 1);
  }

  const backLink = (
    <Link to={isLiveDemo ? SHOP_PATH : '/pickups'} className={buttonClassName('secondary')}>
      {isLiveDemo ? 'Browse listings' : 'My pickups'}
    </Link>
  );

  if (state.status === 'loading') {
    return (
      <div className="container pickup-page">
        <PageHeader eyebrow="Pickup card" title="Loading pickup…" />
        <p role="status" className="visually-hidden">
          Loading pickup details
        </p>
        <DetailSkeleton />
      </div>
    );
  }

  if (state.status === 'not-found') {
    return (
      <div className="container pickup-page">
        <PageHeader
          eyebrow="Pickup card"
          title="Pickup not found"
          description={`This pickup does not exist, or ${user.name} is not one of its two participants. Pickup cards are visible only to the buyer and the seller.`}
          actions={backLink}
        />
      </div>
    );
  }

  if (state.status === 'error') {
    return (
      <div className="container pickup-page">
        <PageHeader eyebrow="Pickup card" title="Could not load this pickup" />
        <div className="pickup-error" role="alert">
          <p>{state.message}</p>
          <div className="pickup-actions">
            <Button variant="secondary" onClick={retry}>
              Try again
            </Button>
            <Link to={isLiveDemo ? SHOP_PATH : '/pickups'} className={buttonClassName('ghost')}>
              {isLiveDemo ? 'Browse listings' : 'My pickups'}
            </Link>
          </div>
        </div>
      </div>
    );
  }

  const { details } = state;
  const { pickup, listing, buyer, seller } = details;
  const role = pickupRole(details, user.id);

  return (
    <div className="container pickup-page">
      <PageHeader
        eyebrow="Pickup card"
        title={
          <span className="pickup-confirmed">
            <svg
              className="pickup-confirmed__icon"
              viewBox="0 0 24 24"
              aria-hidden="true"
              focusable="false"
            >
              <circle cx="12" cy="12" r="11" />
              <path d="M7 12.5l3.2 3.2L17 9" />
            </svg>
            Pickup confirmed
          </span>
        }
        description={<span className="pickup-meeting">{pickupMeetingLine(details, role)}</span>}
      />

      <article className="pickup-detail" aria-labelledby="pickup-item-title">
        <ListingPhoto listing={listing} loading="eager" className="pickup-detail__photo" />

        <div className="pickup-detail__info">
          <div className="pickup-detail__item">
            <h2 id="pickup-item-title" className="pickup-detail__title">
              {listing.title}
            </h2>
            <div className="pickup-detail__tags">
              <SizeBadge size={listing.size} />
            </div>
            <p className="pickup-detail__mode">{pickupModeLine(details, role)}</p>
          </div>

          <dl className="pickup-detail__facts">
            <div className="pickup-fact">
              <dt>Where</dt>
              <dd>{pickup.location}</dd>
            </div>
            <div className="pickup-fact">
              <dt>When</dt>
              <dd>
                <time dateTime={pickup.windowStart}>
                  {formatWindow(pickup.windowStart, pickup.windowEnd)}
                </time>
              </dd>
            </div>
          </dl>

          <p className="pickup-detail__payment">Payment happens in person at pickup.</p>

          <section aria-labelledby="pickup-people-heading">
            <h3 id="pickup-people-heading" className="visually-hidden">
              Who is meeting
            </h3>
            <ul className="pickup-people">
              <Person profile={buyer} role="Picking up" isYou={role === 'buyer'} />
              <Person profile={seller} role="Handing off" isYou={role === 'seller'} />
            </ul>
          </section>

          <div className="pickup-actions">
            <Link to={`/listings/${listing.id}`} className={buttonClassName('secondary')}>
              View listing
            </Link>
            {!isLiveDemo && <Link to="/pickups" className={buttonClassName('ghost')}>
              All my pickups
            </Link>}
          </div>
        </div>
      </article>
    </div>
  );
}
