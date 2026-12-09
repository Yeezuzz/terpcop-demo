import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { listListings } from '../api/client';
import { buttonClassName } from '../components/buttonStyles';
import ListingCard from '../components/ListingCard';
import { useResource } from '../components/storefront/useResource';
import { useBrowseListings } from '../hooks/useBrowseListings';
import { PICKUP_SPOTS } from '../types';
import './welcome.css';

const FEATURED_COUNT = 4;

const STEPS = [
  {
    title: 'List it in a minute',
    body: 'Add a photo, pick a category and set a price, a starting bid, or give it away free.',
    icon: (
      <path d="M4 7h3l1.5-2h7L17 7h3v12H4V7Zm8 9.5a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7Z" />
    ),
  },
  {
    title: 'Buy, bid or claim',
    body: 'Classmates browse by category, buy at your price, bid on auctions, or claim free items.',
    icon: <path d="M4 5h2l2.4 10.2a1 1 0 0 0 1 .8h8.2a1 1 0 0 0 1-.8L20 8H7M10 20h.01M17 20h.01" />,
  },
  {
    title: 'Meet on campus',
    body: 'You both get the same pickup card with a public campus spot and a time window. Pay in person.',
    icon: <path d="M12 21s-6.5-5.6-6.5-11a6.5 6.5 0 0 1 13 0c0 5.4-6.5 11-6.5 11Zm0-8.5a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5Z" />,
  },
];

const SAFETY_POINTS = [
  {
    title: 'Public pickup spots',
    body: 'Sellers choose a busy public spot on campus for the handoff, such as Stamp or McKeldin.',
  },
  {
    title: 'Payment in person',
    body: 'No cards or bank details in the app. Pay at pickup once you have seen the item.',
  },
  {
    title: 'Only the two of you',
    body: 'A pickup card is visible only to the buyer and the seller of that item.',
  },
  {
    title: 'Made for Terps',
    body: 'Built by UMD students for the campus community, around the school year.',
  },
];

function StepIcon({ children }: { children: ReactNode }) {
  return (
    <svg viewBox="0 0 24 24" width="24" height="24" aria-hidden="true" focusable="false">
      <g fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
        {children}
      </g>
    </svg>
  );
}

function FeaturedListings() {
  const featured = useResource('welcome-featured', listListings);
  const { items } = useBrowseListings(featured.status === 'ready' ? featured.data : []);

  if (featured.status === 'error') {
    return (
      <p className="welcome-featured__note">
        Listings are not loading right now. <Link to="/">Open the marketplace</Link> to try again.
      </p>
    );
  }

  if (featured.status === 'loading') {
    return (
      <ul className="welcome-featured__grid" aria-hidden="true">
        {Array.from({ length: FEATURED_COUNT }, (_, index) => (
          <li key={index}>
            <div className="welcome-featured__skeleton" />
          </li>
        ))}
      </ul>
    );
  }

  if (items.length === 0) {
    return (
      <p className="welcome-featured__note">
        Nothing is listed yet. <Link to="/sell">Be the first to sell an item.</Link>
      </p>
    );
  }

  return (
    <ul className="welcome-featured__grid">
      {items.slice(0, FEATURED_COUNT).map((summary) => (
        <li key={summary.listing.id}>
          <ListingCard summary={summary} />
        </li>
      ))}
    </ul>
  );
}

// Landing page for first-time visitors and the pitch. The marketplace itself
// stays at "/" so everyone can browse first.
export default function WelcomePage() {
  return (
    <div className="welcome">
      <section className="welcome-hero" aria-labelledby="welcome-title">
        <div className="welcome-hero__inner">
          <p className="welcome-hero__eyebrow">The UMD student marketplace</p>
          <h1 id="welcome-title" className="welcome-hero__title">
            Buy, sell and pass it on, <span className="welcome-hero__accent">Terp to Terp.</span>
          </h1>
          <span className="welcome-hero__rule" aria-hidden="true" />
          <p className="welcome-hero__lede">
            Textbooks, furniture, electronics and clothing from students at College Park. Meet at a
            public spot on campus and pay in person.
          </p>
          <div className="welcome-hero__actions">
            <Link to="/" className={buttonClassName('primary')}>
              Browse listings
            </Link>
            <Link to="/sell" className="btn welcome-hero__secondary">
              Sell an item
            </Link>
          </div>
        </div>
      </section>

      <section className="welcome-section" aria-labelledby="how-heading">
        <div className="welcome-section__inner">
          <h2 id="how-heading" className="welcome-section__title">
            How it works
          </h2>
          <ol className="welcome-steps">
            {STEPS.map((step, index) => (
              <li key={step.title} className="welcome-step">
                <span className="welcome-step__icon">
                  <StepIcon>{step.icon}</StepIcon>
                </span>
                <span className="welcome-step__number" aria-hidden="true">
                  {String(index + 1).padStart(2, '0')}
                </span>
                <h3 className="welcome-step__title">{step.title}</h3>
                <p className="welcome-step__body">{step.body}</p>
              </li>
            ))}
          </ol>
        </div>
      </section>

      <section className="welcome-section welcome-section--tint" aria-labelledby="featured-heading">
        <div className="welcome-section__inner">
          <div className="welcome-section__head">
            <h2 id="featured-heading" className="welcome-section__title">
              Fresh on campus
            </h2>
            <Link to="/" className="welcome-section__link">
              See everything
            </Link>
          </div>
          <FeaturedListings />
        </div>
      </section>

      <section className="welcome-section" aria-labelledby="safety-heading">
        <div className="welcome-section__inner welcome-safety">
          <div>
            <h2 id="safety-heading" className="welcome-section__title">
              Safe, simple pickup
            </h2>
            <ul className="welcome-safety__list">
              {SAFETY_POINTS.map((point) => (
                <li key={point.title}>
                  <h3 className="welcome-safety__title">{point.title}</h3>
                  <p>{point.body}</p>
                </li>
              ))}
            </ul>
          </div>
          <aside className="welcome-spots" aria-labelledby="spots-heading">
            <h3 id="spots-heading" className="welcome-spots__title">
              Popular pickup spots
            </h3>
            <ul className="welcome-spots__list">
              {PICKUP_SPOTS.map((spot) => (
                <li key={spot}>{spot}</li>
              ))}
            </ul>
          </aside>
        </div>
      </section>

      <section className="welcome-cta" aria-labelledby="cta-heading">
        <div className="welcome-cta__inner">
          <h2 id="cta-heading" className="welcome-cta__title">
            Got something you are not using?
          </h2>
          <div className="welcome-hero__actions">
            <Link to="/sell" className={buttonClassName('primary')}>
              Sell an item
            </Link>
            <Link to="/" className="btn welcome-hero__secondary">
              Browse listings
            </Link>
          </div>
        </div>
      </section>
    </div>
  );
}
