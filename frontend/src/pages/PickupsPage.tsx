import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { listMyPickups } from '../api/client';
import Button from '../components/Button';
import { buttonClassName } from '../components/buttonStyles';
import EmptyState from '../components/EmptyState';
import PageHeader from '../components/PageHeader';
import PickupListItem from '../components/pickups/PickupListItem';
import '../components/pickups/pickups.css';
import { SHOP_PATH } from '../marketplaceRoutes';
import { useCurrentUser } from '../session';
import type { PickupDetails } from '../types';

type LoadState =
  | { status: 'loading' }
  | { status: 'error'; message: string }
  | { status: 'ready'; pickups: PickupDetails[] };

function SkeletonRows() {
  return (
    <ul className="pickup-list" aria-hidden="true">
      {[0, 1].map((index) => (
        <li key={index} className="pickup-row pickup-row--skeleton">
          <div className="pickup-row__photo pickup-skeleton" />
          <div className="pickup-row__body">
            <div className="pickup-skeleton pickup-skeleton__line pickup-skeleton__line--wide" />
            <div className="pickup-skeleton pickup-skeleton__line" />
            <div className="pickup-skeleton pickup-skeleton__line" />
          </div>
        </li>
      ))}
    </ul>
  );
}

export default function PickupsPage() {
  const user = useCurrentUser();
  const [state, setState] = useState<LoadState>({ status: 'loading' });
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let cancelled = false;
    listMyPickups()
      .then((pickups) => {
        if (!cancelled) setState({ status: 'ready', pickups });
      })
      .catch((error: unknown) => {
        if (cancelled) return;
        const message = error instanceof Error ? error.message : 'Something went wrong.';
        setState({ status: 'error', message });
      });
    return () => {
      cancelled = true;
    };
  }, [attempt]);

  function retry() {
    setState({ status: 'loading' });
    setAttempt((count) => count + 1);
  }

  const pickingUp =
    state.status === 'ready'
      ? state.pickups.filter((details) => details.pickup.buyerId === user.id)
      : [];
  const handingOff =
    state.status === 'ready'
      ? state.pickups.filter((details) => details.pickup.sellerId === user.id)
      : [];

  return (
    <div className="container pickup-page">
      <PageHeader
        eyebrow={`Acting as ${user.name} · ${user.roleLabel}`}
        title="My pickups"
        description="Meet at a public campus spot during the time window. Payment happens in person at pickup."
      />

      {state.status === 'loading' && (
        <>
          <p role="status" className="visually-hidden">
            Loading your pickups
          </p>
          <section className="pickup-section" aria-hidden="true">
            <div className="pickup-skeleton pickup-skeleton__heading" />
            <SkeletonRows />
          </section>
        </>
      )}

      {state.status === 'error' && (
        <div className="pickup-error" role="alert">
          <h2 className="pickup-error__title">Could not load your pickups</h2>
          <p>{state.message}</p>
          <Button variant="secondary" onClick={retry}>
            Try again
          </Button>
        </div>
      )}

      {state.status === 'ready' && (
        <>
          <section className="pickup-section" aria-labelledby="picking-up-heading">
            <h2 id="picking-up-heading" className="pickup-section__heading">
              Picking up <span className="pickup-section__count">{pickingUp.length}</span>
            </h2>
            {pickingUp.length > 0 ? (
              <ul className="pickup-list">
                {pickingUp.map((details) => (
                  <PickupListItem key={details.pickup.id} details={details} role="buyer" />
                ))}
              </ul>
            ) : (
              <EmptyState
                headingLevel={3}
                title="Nothing to pick up yet"
                body="Claim a free item, reserve one, or win an auction. Your pickup card shows up here."
                action={
                  <Link to={SHOP_PATH} className={buttonClassName('secondary')}>
                    Browse listings
                  </Link>
                }
              />
            )}
          </section>

          <section className="pickup-section" aria-labelledby="handing-off-heading">
            <h2 id="handing-off-heading" className="pickup-section__heading">
              Handing off <span className="pickup-section__count">{handingOff.length}</span>
            </h2>
            {handingOff.length > 0 ? (
              <ul className="pickup-list">
                {handingOff.map((details) => (
                  <PickupListItem key={details.pickup.id} details={details} role="seller" />
                ))}
              </ul>
            ) : (
              <EmptyState
                headingLevel={3}
                title="Nothing to hand off yet"
                body="When someone claims, reserves, or wins one of your listings, the pickup appears here."
                action={
                  <Link to="/sell" className={buttonClassName('secondary')}>
                    Sell an item
                  </Link>
                }
              />
            )}
          </section>
        </>
      )}
    </div>
  );
}
