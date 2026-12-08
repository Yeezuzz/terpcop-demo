import { useLayoutEffect, useRef } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { isLiveDemo } from '../api/mode';
import { signOutDemo, useCurrentUser } from '../session';
import { SIGN_IN_PATH, signInHref } from '../signInRedirect';
import UserSwitcher from './UserSwitcher';
import MarketplaceShelf from './MarketplaceShelf';
import MarketplaceSearch from './MarketplaceSearch';
import './marketplace-header.css';

function ProfileIcon() {
  return (
    <svg width="24" height="24" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
      <circle cx="12" cy="8" r="4" /><path d="M4 20a8 8 0 0 1 16 0c-4 2-12 2-16 0Z" />
    </svg>
  );
}

function Account() {
  const user = useCurrentUser();
  const location = useLocation();
  if (!isLiveDemo) return <UserSwitcher />;
  if (user.id === 'signed-out') {
    const href = location.pathname === SIGN_IN_PATH
      ? location.pathname + location.search : signInHref(location.pathname + location.search);
    return <Link className="profile-icon" to={href} aria-label="Sign in to your account"><ProfileIcon /></Link>;
  }
  return (
    <details className="account" onKeyDown={(event) => {
      if (event.key === 'Escape') {
        event.currentTarget.open = false;
        event.currentTarget.querySelector('summary')?.focus();
      }
    }} onBlur={(event) => {
      if (!event.currentTarget.contains(event.relatedTarget)) event.currentTarget.open = false;
    }}>
      <summary className="profile-icon" aria-label={`Account for ${user.name}`}><ProfileIcon /></summary>
      <div className="account__menu">
        <strong>{user.name}</strong>
        <button type="button" onClick={signOutDemo}>Sign out</button>
      </div>
    </details>
  );
}

export default function MarketplaceHeader() {
  const location = useLocation();
  const home = location.pathname === '/';
  const header = useRef<HTMLElement>(null);
  const spacer = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    if (!home) {
      window.scrollTo(0, 0);
      return;
    }
    const bar = header.current!;
    const space = spacer.current!;
    const motion = window.matchMedia('(prefers-reduced-motion: reduce)');
    const compactDistance = () => window.innerWidth <= 700
      ? Math.min(space.offsetHeight, window.innerHeight * .27) : space.offsetHeight;
    let distance = compactDistance();
    function draw() {
      const progress = Math.min(1, Math.max(0, window.scrollY / Math.max(distance, 1)));
      // Dock the logo first so the narrowing search never travels through it.
      // With reduced motion, scroll the hero normally, then switch layouts
      // before its controls enter the right-hand actions' row.
      const reducedOpen = Number(progress < .22);
      const logo = motion.matches ? reducedOpen : Math.max(0, 1 - 1.55 * progress);
      const search = motion.matches ? reducedOpen : 1 - progress;
      bar.style.setProperty('--logo-open', String(logo));
      bar.style.setProperty('--search-open', String(search));
      bar.style.setProperty('--natural-scroll', motion.matches && reducedOpen ? `${window.scrollY}px` : '0px');
    }
    const resize = new ResizeObserver(() => {
      distance = compactDistance();
      draw();
    });
    resize.observe(space);
    draw();
    window.addEventListener('scroll', draw, { passive: true });
    motion.addEventListener('change', draw);
    return () => {
      resize.disconnect();
      window.removeEventListener('scroll', draw);
      motion.removeEventListener('change', draw);
      bar.removeAttribute('style');
    };
  }, [home, location.pathname]);

  return (
    <>
      <header ref={header} className={`market-header${home ? ' market-header--home' : ''}`}>
        <div className="market-header__inner">
          {home && <svg className="campus-turtle" viewBox="0 0 52 46" aria-hidden="true">
            <g stroke="#262720" strokeWidth="1.65" strokeLinejoin="round" strokeLinecap="round">
              <path fill="#ffdc40" d="m11 29-3 7q0 2 4 1l5-6m12-1 4 6q4 1 4-2l-1-7M7 24l-5 2 6 3m26-8 5-5q5-5 10-2 4 4 0 8-3 3-8 2l-7 6z" />
              <path fill="#ffdc40" d="M6 27c1-11 8-19 19-19 10 0 15 8 15 16-9 7-24 10-34 3z" />
              <path fill="none" d="M7 24q13 6 32-4m-26 5 3-9 7-4 8 3 2 7m-17-6-5-1m12-3 1-4m7 7 5-2m-18 4 4 6 8-2" />
              <circle fill="#262720" stroke="none" cx="46.3" cy="16.7" r="1.3" />
            </g>
          </svg>}
          <Link to="/" className="market-logo wordmark" aria-label="TerpCop home">Terp<span>Cop</span></Link>
          <MarketplaceSearch key={location.key} />
          <nav aria-label="Main" className="market-actions">
            <Link to="/sell" className="btn btn--primary market-sell">
              <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true"><path d="M8 2v12M2 8h12" /></svg>Sell
            </Link>
            <Account key={location.key} />
          </nav>
        </div>
      </header>
      {home && <div ref={spacer} className="market-hero-space">
        <div className="market-hero-inner">
          <MarketplaceShelf />
          <Link className="browse-link" replace={false} to={{ pathname: '/', search: location.search }} state={{ showFeed: true, focusFeed: true }}>
            Browse listings <span aria-hidden="true">↓</span>
          </Link>
        </div>
      </div>}
    </>
  );
}
