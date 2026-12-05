import { lazy, Suspense, useEffect, useState } from 'react';
import type { ReactNode } from 'react';
import { BrowserRouter, Link, Navigate, NavLink, Route, Routes, useLocation } from 'react-router-dom';
import './App.css';
import AccountControls from './components/AccountControls';
import { AuthProvider, useAuth } from './auth/AuthContext';

const HomePage = lazy(() => import('./pages/HomePage'));
const DropPage = lazy(() => import('./pages/DropPage'));
const ListingPage = lazy(() => import('./pages/ListingPage'));
const SellPage = lazy(() => import('./pages/SellPage'));
const PickupsPage = lazy(() => import('./pages/PickupsPage'));
const PickupDetailPage = lazy(() => import('./pages/PickupDetailPage'));
const NotFoundPage = lazy(() => import('./pages/NotFoundPage'));
const AccountPage = lazy(() => import('./pages/AccountPage'));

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
  return (
    <footer className="site-footer">
      <div className="container site-footer__inner">
        <p className="muted">Payment happens in person at pickup.</p>
        <div className="site-footer__tools">
          <DbStatusDot />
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
        <AccountControls />
      </div>
    </header>
  );
}

function AppRoutes() {
  const { profile } = useAuth();
  const user = profile?.id ?? 'public';
  return (
    <main id="main" className="site-main" key={user}>
      <Suspense fallback={<p className="container page-loading">Loading…</p>}>
        <Routes>
          <Route path="/" element={<HomePage />} />
          <Route path="/drops/:dropId" element={<DropPage />} />
          <Route path="/listings/:listingId" element={<ListingPage />} />
          <Route path="/account" element={<AccountPage />} />
          <Route path="/sell" element={<RequireProfile><SellPage /></RequireProfile>} />
          <Route path="/pickups" element={<RequireProfile><PickupsPage /></RequireProfile>} />
          <Route path="/pickups/:pickupId" element={<RequireProfile><PickupDetailPage /></RequireProfile>} />
          <Route path="*" element={<NotFoundPage />} />
        </Routes>
      </Suspense>
    </main>
  );
}

function RequireProfile({ children }: { children: ReactNode }) {
  const { status } = useAuth();
  const location = useLocation();
  if (status === 'loading') return <p className="container page-loading" role="status">Checking account…</p>;
  if (status !== 'authenticated') {
    return <Navigate to="/account" replace state={{ from: `${location.pathname}${location.search}` }} />;
  }
  return children;
}

export default function App() {
  return (
    <BrowserRouter>
      <a className="skip-link" href="#main">
        Skip to content
      </a>
      <AuthProvider>
        <div className="site">
          <TopBar />
          <AppRoutes />
          <Footer />
        </div>
      </AuthProvider>
    </BrowserRouter>
  );
}
