import { lazy, Suspense, useEffect, useState, type ReactNode } from 'react';
import { BrowserRouter, Link, Navigate, useNavigate, Route, Routes, useLocation, useSearchParams } from 'react-router-dom';
import './App.css';
import './styles/campus.css';
import { resetDemoData } from './api/client';
import { isLiveDemo } from './api/mode';
import UserSwitcher from './components/UserSwitcher';
import DemoSignIn from './pages/DemoSignIn';
import { signOutDemo, useCurrentUser } from './session';
import { safeNextPath, SIGN_IN_PATH, signInHref } from './signInRedirect';

const HomePage = lazy(() => import('./pages/HomePage'));
const WelcomePage = lazy(() => import('./pages/WelcomePage'));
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

function TopBar() {
  const user = useCurrentUser();
  const location = useLocation();
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const query = params.get('q') ?? '';
  const home = location.pathname === '/';
  useEffect(() => {
    window.scrollTo(0, 0);
  }, [location.pathname]);

  function search(value: string) {
    const next = new URLSearchParams(home ? params : undefined);
    if (value.trim()) next.set('q', value.trim());
    else next.delete('q');
    navigate({ pathname: '/', search: next.toString() });
    window.scrollTo(0, 0);
  }

  return (
    <header className="top-bar">
      <div className="container top-bar__inner">
        <Link to="/" className="top-bar__wordmark" aria-label="TerpCop home">
          <svg aria-hidden="true" width="36" height="38" viewBox="0 0 36 38" fill="none">
            <path d="M11 12V9a7 7 0 0 1 14 0v3" stroke="currentColor" strokeWidth="3.4" />
            <path d="M3 12q.3-3 3-3h24q2.7 0 3 3l2 20q.4 4-4 4H5q-4.4 0-4-4Z" fill="var(--color-primary)" />
            <g stroke="white" strokeWidth="1.8" strokeLinejoin="round">
              <path d="m18 14 8 4.5v9L18 32l-8-4.5v-9Z" />
              <path d="m18 18 4.5 3.3-1.7 5.2h-5.6l-1.7-5.2ZM18 14v4m-8 .5 3.5 2.8m9 0 3.5-2.8M15.2 26.5 13 29m7.8-2.5L23 29" />
            </g>
          </svg>
          TerpCop
        </Link>
        <form className="market-search" role="search" onSubmit={(event) => {
          event.preventDefault();
          search(String(new FormData(event.currentTarget).get('q')));
        }}>
          <svg aria-hidden="true" width="21" height="21" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
            <circle cx="10" cy="10" r="7" /><path d="m15 15 6 6" />
          </svg>
          <input key={query} type="search" name="q" defaultValue={query} aria-label="Search marketplace"
            placeholder="Search the UMD marketplace" onChange={(event) => {
              if (!event.target.value && query) search('');
            }} />
          <button aria-label="Search" type="submit">
            <svg aria-hidden="true" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
              <path d="M4 12h16m-7-7 7 7-7 7" />
            </svg>
          </button>
        </form>
        <nav aria-label="Main" className="top-bar__nav">
          {!isLiveDemo && <Link to="/pickups">My pickups</Link>}
          <Link to="/sell" className="btn btn--primary top-bar__sell">
            <svg aria-hidden="true" width="18" height="18" viewBox="0 0 18 18" stroke="currentColor" strokeWidth="2"><path d="M9 2v14M2 9h14" /></svg>
            Sell
          </Link>
          {!isLiveDemo ? <UserSwitcher /> : user.id !== 'signed-out' ? (
            <details className="account" key={location.key} onKeyDown={(event) => {
              if (event.key === 'Escape') {
                event.currentTarget.open = false;
                event.currentTarget.querySelector('summary')?.focus();
              }
            }} onBlur={(event) => {
              if (!event.currentTarget.contains(event.relatedTarget)) event.currentTarget.open = false;
            }}>
              <summary aria-label="Account">
                <svg aria-hidden="true" width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8">
                  <circle cx="12" cy="8" r="4" /><path d="M4 21a8 7 0 0 1 16 0" />
                </svg>
              </summary>
              <div><strong>{user.name}</strong><button type="button" onClick={signOutDemo}>Sign out</button></div>
            </details>
          ) : location.pathname !== SIGN_IN_PATH && (
            <Link to={signInHref(location.pathname + location.search)}>Sign in</Link>
          )}
        </nav>
      </div>
    </header>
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

function AppRoutes() {
  const user = useCurrentUser();
  // Keyed by the acting user so switching accounts remounts the page and
  // reloads its data.
  return (
    <main id="main" className="site-main site-main--campus" key={user.id}>
      <Suspense fallback={<p className="container page-loading">Loading…</p>}>
        <Routes>
          <Route path="/" element={<HomePage />} />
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
