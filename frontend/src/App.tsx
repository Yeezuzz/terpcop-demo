import { lazy, Suspense, useEffect, useState } from 'react';
import { BrowserRouter, Link, NavLink, Route, Routes } from 'react-router-dom';
import './App.css';
import { resetDemoData } from './api/client';
import { PROFILES, setCurrentUser, useCurrentUser } from './session';

const HomePage = lazy(() => import('./pages/HomePage'));
const DropPage = lazy(() => import('./pages/DropPage'));
const ListingPage = lazy(() => import('./pages/ListingPage'));
const SellPage = lazy(() => import('./pages/SellPage'));
const PickupsPage = lazy(() => import('./pages/PickupsPage'));
const PickupDetailPage = lazy(() => import('./pages/PickupDetailPage'));
const NotFoundPage = lazy(() => import('./pages/NotFoundPage'));

// Temporary acting-user control. Replaced by components/UserSwitcher.tsx
// during integration.
function ActingUserSelect() {
  const user = useCurrentUser();
  return (
    <label className="acting-user">
      <span className="visually-hidden">Demo accounts: acting as</span>
      <select
        className="select acting-user__select"
        value={user.id}
        onChange={(event) => setCurrentUser(event.target.value)}
      >
        {PROFILES.map((profile) => (
          <option key={profile.id} value={profile.id}>
            {profile.name} ({profile.roleLabel})
          </option>
        ))}
      </select>
    </label>
  );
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
    offline: 'Backend offline (demo uses mock data)',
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
        <p className="muted">Demo data. Payment happens in person at pickup.</p>
        <div className="site-footer__tools">
          <DbStatusDot />
          <button type="button" className="btn btn--ghost site-footer__reset" onClick={handleReset}>
            Reset demo data
          </button>
        </div>
      </div>
    </footer>
  );
}

function TopBar() {
  const navClass = ({ isActive }: { isActive: boolean }) =>
    isActive ? 'top-bar__link top-bar__link--active' : 'top-bar__link';

  return (
    <header className="top-bar">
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
          <NavLink to="/pickups" className={navClass}>
            My pickups
          </NavLink>
        </nav>
        <ActingUserSelect />
      </div>
    </header>
  );
}

function AppRoutes() {
  const user = useCurrentUser();
  // Keyed by the acting user so switching accounts remounts the page and
  // reloads its data.
  return (
    <main id="main" className="site-main" key={user.id}>
      <Suspense fallback={<p className="container page-loading">Loading…</p>}>
        <Routes>
          <Route path="/" element={<HomePage />} />
          <Route path="/drops/:dropId" element={<DropPage />} />
          <Route path="/listings/:listingId" element={<ListingPage />} />
          <Route path="/sell" element={<SellPage />} />
          <Route path="/pickups" element={<PickupsPage />} />
          <Route path="/pickups/:pickupId" element={<PickupDetailPage />} />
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
