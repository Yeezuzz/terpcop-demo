import { useLayoutEffect } from 'react';
import { Link, useLocation, useMatch } from 'react-router-dom';
import { isLiveDemo } from '../api/mode';
import { SHOP_PATH } from '../marketplaceRoutes';
import { signOutDemo, useCurrentUser } from '../session';
import { SIGN_IN_PATH, signInHref } from '../signInRedirect';
import UserSwitcher from './UserSwitcher';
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
  const inShop = Boolean(useMatch(SHOP_PATH));
  useLayoutEffect(() => {
    if (!inShop) window.scrollTo(0, 0);
  }, [inShop, location.pathname]);

  return (
    <header className="market-header">
      <div className="market-header__inner">
        <Link to={SHOP_PATH} className="market-logo wordmark" aria-label="TerpCop marketplace">Terp<span>Cop</span></Link>
        <MarketplaceSearch key={location.key} />
        <nav aria-label="Main" className="market-actions">
          <Link to="/sell" className="btn btn--primary market-sell">
            <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true"><path d="M8 2v12M2 8h12" /></svg>Sell
          </Link>
          <Account key={location.key} />
        </nav>
      </div>
    </header>
  );
}
