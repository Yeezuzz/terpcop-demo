import { lazy, Suspense, useEffect, useState, type ReactNode } from 'react';
import { BrowserRouter, Link, Navigate, Route, Routes, useLocation, useSearchParams } from 'react-router-dom';
import './App.css';
import './styles/campus.css';
import { resetDemoData } from './api/client';
import { isLiveDemo } from './api/mode';
import MarketplaceHeader from './components/MarketplaceHeader';
import HomePage from './pages/HomePage';
import DemoSignIn from './pages/DemoSignIn';
import { hasLegacyShopFilters, SHOP_PATH } from './marketplaceRoutes';
import { useCurrentUser } from './session';
import { safeNextPath, SIGN_IN_PATH, signInHref } from './signInRedirect';

const WelcomePage = lazy(() => import('./pages/WelcomePage'));
const WelcomeScreen = lazy(() => import('./pages/WelcomeScreen'));
const DropPage = lazy(() => import('./pages/DropPage'));
const ListingPage = lazy(() => import('./pages/ListingPage'));
const SellPage = lazy(() => import('./pages/SellPage'));
const PickupsPage = lazy(() => import('./pages/PickupsPage'));
const PickupDetailPage = lazy(() => import('./pages/PickupDetailPage'));
const NotFoundPage = lazy(() => import('./pages/NotFoundPage'));

type DbStatus = 'checking' | 'connected' | 'offline';

function DbStatusDot() {
  const [status, setStatus] = useState<DbStatus>('checking');

  useEffect(() => {
    let cancelled = false;
    fetch('/api/db/ping')
      .then((response) => {
        if (!cancelled) setStatus(response.ok ? 'connected' : 'offline');
      })
      .catch(() => {
        if (!cancelled) setStatus('offline');
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const label = {
    checking: 'Checking backend…',
    connected: 'Backend connected',
    offline: 'Backend offline',
  }[status];

  return (
    <span className="db-status">
      <span className={`db-status__dot db-status__dot--${status}`} aria-hidden="true" />
      {label}
    </span>
  );
}

function Footer() {
  function handleReset() {
    resetDemoData();
    window.location.reload();
  }

  return (
    <footer className="site-footer">
      <div className="container site-footer__inner">
        <p className="muted">
          {isLiveDemo ? 'Live demo' : 'Mock demo data'} · Payment happens in person at pickup ·{' '}
          <Link to="/welcome">About TerpCop</Link>
        </p>
        <div className="site-footer__tools">
          <DbStatusDot />
          {!isLiveDemo && <button type="button" className="btn btn--ghost site-footer__reset" onClick={handleReset}>
            Reset demo data
          </button>}
        </div>
      </div>
    </footer>
  );
}

// Live mode: pages that act for a person (selling, pickups) need sign-in.
// Browsing stays public. Mock mode always has an acting demo account.
function RequireSignIn({ children }: { children: ReactNode }) {
  const user = useCurrentUser();
  const location = useLocation();
  if (isLiveDemo && user.id === 'signed-out') {
    return <Navigate to={signInHref(`${location.pathname}${location.search}`)} replace />;
  }
  return <>{children}</>;
}

// Shows sign-in, then returns to the page in ?next= once a session exists.
function SignInRoute() {
  const user = useCurrentUser();
  const [params] = useSearchParams();
  const next = safeNextPath(params.get('next'));
  if (!isLiveDemo || user.id !== 'signed-out') return <Navigate to={next} replace />;
  return <DemoSignIn />;
}

function WelcomeRoute() {
  const user = useCurrentUser();
  const { search, hash, state } = useLocation();
  const [params] = useSearchParams();
  if (user.id !== 'signed-out' || hasLegacyShopFilters(params)) {
    return <Navigate to={{ pathname: SHOP_PATH, search, hash }} state={state} replace />;
  }
  return <WelcomeScreen />;
}

function AppRoutes() {
  const user = useCurrentUser();
  // Keyed by the acting user so switching accounts remounts the page and
  // reloads its data.
  return (
    <main id="main" className="site-main site-main--campus" key={user.id}>
      <Suspense fallback={<p className="container page-loading">Loading…</p>}>
        <Routes>
          <Route path="/" element={<WelcomeRoute />} />
          <Route path={SHOP_PATH} element={<HomePage />} />
          <Route path="/welcome" element={<WelcomePage />} />
          <Route path="/drops/:dropId" element={<DropPage />} />
          <Route path="/listings/:listingId" element={<ListingPage />} />
          <Route path={SIGN_IN_PATH} element={<SignInRoute />} />
          <Route path="/sell" element={<RequireSignIn><SellPage /></RequireSignIn>} />
          <Route path="/pickups" element={<RequireSignIn><PickupsPage /></RequireSignIn>} />
          <Route path="/pickups/:pickupId" element={<RequireSignIn><PickupDetailPage /></RequireSignIn>} />
          <Route path="*" element={<NotFoundPage />} />
        </Routes>
      </Suspense>
    </main>
  );
}

export default function App() {
  return (
    <BrowserRouter useTransitions={false}>
      <a className="skip-link" href="#main">
        Skip to content
      </a>
      <div className="site">
        <MarketplaceHeader />
        <AppRoutes />
        <Footer />
      </div>
    </BrowserRouter>
  );
}
