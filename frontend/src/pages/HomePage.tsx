import { Link } from 'react-router-dom';
import { listDrops, listListings } from '../api/client';
import { isLiveDemo } from '../api/mode';
import Button from '../components/Button';
import { buttonClassName } from '../components/buttonStyles';
import EmptyState from '../components/EmptyState';
import DropCard, { DropCardSkeleton } from '../components/storefront/DropCard';
import FeaturedDrop, { FeaturedDropSkeleton } from '../components/storefront/FeaturedDrop';
import ListingResults from '../components/storefront/ListingResults';
import { useResource } from '../components/storefront/useResource';
import '../components/storefront/storefront.css';

const RECENT_LIMIT = 8;

export default function HomePage() {
  const drops = useResource('drops', listDrops);
  const recent = useResource(`recent-${RECENT_LIMIT}`, () =>
    listListings({ limit: RECENT_LIMIT }),
  );

  const featured = drops.status === 'ready' ? drops.data.find((d) => d.status === 'upcoming') : null;
  const pastDrops = drops.status === 'ready' ? drops.data.filter((d) => d.status === 'past') : [];

  return (
    <div className="container storefront-page">
      <div className="storefront-intro">
        <h1 className="storefront-intro__title">{isLiveDemo ? 'The UMD student marketplace' : 'Find the UMD merch you missed.'}</h1>
        <p className="muted">
          {isLiveDemo
            ? 'Browse electronics, textbooks, furniture, and clothing. Buy, bid, or claim and meet on campus.'
            : 'Shop by the campus event it came from. Claim, reserve, or bid, then pick it up on campus and pay in person.'}
        </p>
      </div>

      {drops.status === 'loading' && <FeaturedDropSkeleton />}
      {featured && <FeaturedDrop drop={featured} />}

      {!isLiveDemo && <section className="storefront-section" aria-labelledby="past-drops-heading">
        <h2 id="past-drops-heading" className="storefront-section__title">
          Past drops
        </h2>
        {drops.status === 'loading' && (
          <ul className="storefront-drop-list" aria-hidden="true">
            {[0, 1].map((index) => (
              <li key={index}>
                <DropCardSkeleton />
              </li>
            ))}
          </ul>
        )}
        {drops.status === 'error' && (
          <div role="alert">
            <EmptyState
              title="Could not load drops"
              headingLevel={3}
              body="Something went wrong while loading. Please try again."
              action={
                <Button variant="secondary" onClick={drops.retry}>
                  Try again
                </Button>
              }
            />
          </div>
        )}
        {drops.status === 'ready' &&
          (pastDrops.length > 0 ? (
            <ul className="storefront-drop-list">
              {pastDrops.map((drop) => (
                <li key={drop.id}>
                  <DropCard drop={drop} />
                </li>
              ))}
            </ul>
          ) : (
            <EmptyState title="No past drops yet" headingLevel={3} />
          ))}
      </section>}

      <section className="storefront-section" aria-labelledby="recent-heading">
        <div className="storefront-section__head">
          <h2 id="recent-heading" className="storefront-section__title">
            Recent listings
          </h2>
          <p className="visually-hidden" role="status">
            {recent.status === 'ready'
              ? `${recent.data.length} recent ${recent.data.length === 1 ? 'listing' : 'listings'} loaded`
              : ''}
          </p>
        </div>
        <ListingResults
          state={recent}
          onRetry={recent.retry}
          skeletonCount={RECENT_LIMIT}
          errorTitle="Could not load listings"
          empty={
            <EmptyState
              title="Nothing listed right now"
              headingLevel={3}
              body={isLiveDemo ? 'Have an item to sell or give away? List it for a classmate.' : 'Have UMD merch you no longer wear? List it for a classmate.'}
              action={
                <Link to="/sell" className={buttonClassName('secondary')}>
                  Sell an item
                </Link>
              }
            />
          }
        />
      </section>
    </div>
  );
}
