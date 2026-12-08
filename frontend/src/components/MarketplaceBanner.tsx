import { useEffect, useState } from 'react';
import { useReducedMotion } from 'motion/react';
import { Link, useLocation } from 'react-router-dom';
import { formatMoney } from '../format';
import { SHOP_PATH } from '../marketplaceRoutes';
import type { ListingSummary } from '../types';
import './marketplace-banner.css';

const captions = [
  { heading: 'Find it on campus', body: 'Shop secondhand from the UMD community.', link: 'Browse listings', to: SHOP_PATH },
  { heading: 'Snap a photo. Draft a listing.', body: 'Start with a photo, then set your own price.', link: 'Sell an item', to: '/sell' },
] as const;

export default function MarketplaceBanner({ listings }: { listings: ListingSummary[] }) {
  const location = useLocation();
  const reduceMotion = useReducedMotion();
  const [frame, setFrame] = useState(0);
  const [paused, setPaused] = useState(false);
  const [focusing, setFocusing] = useState(false);
  const [hovering, setHovering] = useState(false);
  const active = reduceMotion ? 0 : frame;
  const caption = captions[active];
  const photos = listings.filter(({ listing }) => listing.status === 'active' && listing.photos.length > 0).slice(0, 6);
  const selected = photos.slice(active * 3, active * 3 + 3);

  useEffect(() => {
    if (reduceMotion || paused || focusing || hovering) return;
    const timer = window.setInterval(() => setFrame((current) => (current + 1) % captions.length), 5500);
    return () => window.clearInterval(timer);
  }, [reduceMotion, paused, focusing, hovering]);

  return (
    <section className="market-banner" aria-label="TerpCop marketplace highlights" data-frame={active}
      onMouseEnter={() => setHovering(true)} onMouseLeave={() => setHovering(false)}>
      <div className="market-banner__copy" onFocus={() => setFocusing(true)} onBlur={() => setFocusing(false)}>
        <h2 key={caption.heading}>{caption.heading}</h2>
        <p>{caption.body}</p>
        <Link to={active === 0 ? { pathname: SHOP_PATH, search: location.search } : caption.to}
          state={active === 0 ? { showFeed: true, focusFeed: true } : undefined}>
          {caption.link} <span aria-hidden="true">↗</span>
        </Link>
      </div>
      <div className="market-banner__strip" key={active}
        onFocus={() => setFocusing(true)} onBlur={(event) => {
          if (!event.currentTarget.contains(event.relatedTarget)) setFocusing(false);
        }}>
        {(selected.length === 3 ? selected : photos.slice(0, 3)).map(({ listing }) => (
          <Link to={`/listings/${listing.id}`} state={{ browse: location.pathname + location.search, browseKey: location.key }}
            className="market-banner__item" key={listing.id}
            aria-label={`${listing.title}, ${listing.price === null ? 'free' : formatMoney(listing.price)}${listing.isDemo ? ', demo listing' : ''}`}>
            <img src={listing.photos[0]} alt="" width="220" height="180" decoding="async" />
            <span>{listing.price === null ? 'Free' : formatMoney(listing.price)}{listing.isDemo && <small>Demo</small>}</span>
          </Link>
        ))}
      </div>
      {!reduceMotion && <button type="button" className="market-banner__pause"
        aria-label={paused ? 'Resume banner animation' : 'Pause banner animation'} onClick={() => setPaused((value) => !value)}>
        {paused ? <svg aria-hidden="true" width="15" height="15" viewBox="0 0 16 16" fill="currentColor"><path d="m5 3 8 5-8 5z" /></svg>
          : <svg aria-hidden="true" width="15" height="15" viewBox="0 0 16 16" fill="currentColor"><path d="M4 3h3v10H4zm5 0h3v10H9z" /></svg>}
      </button>}
    </section>
  );
}
