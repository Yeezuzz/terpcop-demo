import { lazy, Suspense, useEffect, useState, type ReactNode } from 'react';
import { BrowserRouter, Link, Navigate, NavLink, Route, Routes, useLocation, useSearchParams } from 'react-router-dom';
import './App.css';
import './styles/campus.css';
import { resetDemoData } from './api/client';
import { isLiveDemo } from './api/mode';
import UserSwitcher from './components/UserSwitcher';
import DemoSignIn from './pages/DemoSignIn';
import { initializeAuth, isAuthInitialized, signOutDemo, useCurrentUser } from './session';
import ProfileSetup from './pages/ProfileSetup';
import { safeNextPath, SIGN_IN_PATH, signInHref } from './signInRedirect';

const HomePage = lazy(() => import('./pages/HomePage'));
const DropPage = lazy(() => import('./pages/DropPage'));
const ListingPage = lazy(() => import('./pages/ListingPage'));
const SellPage = lazy(() => import('./pages/SellPage'));
const PickupsPage = lazy(() => import('./pages/PickupsPage'));
const PickupDetailPage = lazy(() => import('./pages/PickupDetailPage'));
const NotFoundPage = lazy(() => import('./pages/NotFoundPage'));

// Routes that use the black, white and yellow campus theme.
function isCampusPath(pathname: string): boolean {
  return pathname === '/' || pathname === '/sell' || pathname === '/pickups' || pathname.startsWith('/pickups/');
}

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
        <p className="muted">{isLiveDemo ? 'Live Supabase marketplace' : 'Mock demo data'} · Payment happens in person at pickup.</p>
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

function TopBar() {
  const user = useCurrentUser();
  const location = useLocation();
  const isHome = location.pathname === '/';
  const onSignIn = location.pathname === SIGN_IN_PATH;
  const navClass = ({ isActive }: { isActive: boolean }) =>
    isActive ? 'top-bar__link top-bar__link--active' : 'top-bar__link';

  return (
    <header
      className={['top-bar', isCampusPath(location.pathname) && 'top-bar--campus', isHome && 'top-bar--home']
        .filter(Boolean)
        .join(' ')}
    >
      <div className="container top-bar__inner">
        <Link to="/" className="top-bar__wordmark">
          TerpCop
        </Link>
        <nav aria-label="Main" className="top-bar__nav">
          <NavLink to="/" end className={navClass}>
            Home
          </NavLink>
          <NavLink to="/sell" className={navClass}>
            Sell
          </NavLink>
          {!isLiveDemo && <NavLink to="/pickups" className={navClass}>
            My pickups
          </NavLink>}
        </nav>
        {isLiveDemo ? (
          user.id === 'auth-loading' ? null : user.id !== 'signed-out' ? (
            <button type="button" className="btn btn--ghost top-bar__account" onClick={() => void signOutDemo()}>
              Sign out ({user.name})
            </button>
          ) : !onSignIn && (
            <Link
              to={signInHref(`${location.pathname}${location.search}`)}
              className="btn btn--secondary top-bar__sign-in"
            >
              Sign in
            </Link>
          )
        ) : <UserSwitcher />}
      </div>
    </header>
  );
}

// Live mode: pages that act for a person (selling, pickups) need sign-in.
// Browsing stays public. Mock mode always has an acting demo account.
function RequireSignIn({ children }: { children: ReactNode }) {
  const user = useCurrentUser();
  const location = useLocation();
  if (!isLiveDemo) return <>{children}</>;
  if (!isAuthInitialized()) {
    return <p className="container page-loading" role="status">Restoring your Supabase session…</p>;
  }
  if (user.id === 'signed-out' || user.id === 'profile-required') {
    return <Navigate to={signInHref(`${location.pathname}${location.search}`)} replace />;
  }
  return <>{children}</>;
}

// Sign in and profile setup return to the safe same-origin destination.
function SignInRoute() {
  const user = useCurrentUser();
  const [params] = useSearchParams();
  const next = safeNextPath(params.get('next'));
  if (!isLiveDemo) return <Navigate to={next} replace />;
  if (!isAuthInitialized()) {
    return <p className="container page-loading" role="status">Restoring your Supabase session…</p>;
  }
  if (user.id === 'signed-out') return <DemoSignIn />;
  if (user.id === 'profile-required') return <ProfileSetup nextPath={next} />;
  return <Navigate to={next} replace />;
}

function AppRoutes() {
  const user = useCurrentUser();
  const { pathname } = useLocation();
  return (
    <main id="main" className={isCampusPath(pathname) ? 'site-main site-main--campus' : 'site-main'} key={user.id}>
      <Suspense fallback={<p className="container page-loading">Loading…</p>}>
        <Routes>
          <Route path="/" element={<HomePage />} />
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
  useEffect(() => {
    void initializeAuth();
  }, []);

  return (
    <BrowserRouter>
      <a className="skip-link" href="#main">
        Skip to content
      </a>
      <div className="site">
        <TopBar />
        <AppRoutes />
        <Footer />
      </div>
    </BrowserRouter>
  );
}
