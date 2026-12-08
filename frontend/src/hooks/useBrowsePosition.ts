import { useLayoutEffect, useRef } from 'react';
import { useLocation, useNavigationType } from 'react-router-dom';

// Different visits to the same URL can have different reading positions.
const positions = new Map<string, number>();

export function useBrowsePosition(loading: boolean) {
  const feed = useRef<HTMLDivElement>(null);
  const location = useLocation();
  const navigation = useNavigationType();
  useLayoutEffect(() => {
    const node = feed.current!;
    const feedTop = node.getBoundingClientRect().top + window.scrollY;
    const headerHeight = document.querySelector('header')?.offsetHeight ?? 0;
    const origin = location.state?.browseKey;
    const saved = positions.get(navigation === 'POP' ? location.key : origin);
    const target = saved ?? (location.state?.showFeed || location.search ? feedTop - headerHeight : 0);

    // Reserve the missing rows while a returning catalog request is in flight.
    // Otherwise the browser clamps a deep scroll to the short loading screen.
    node.style.minHeight = `max(100svh - var(--topbar-height), ${Math.ceil(target + window.innerHeight - feedTop)}px)`;
    window.scrollTo(0, target);
    if (navigation !== 'POP' && location.state?.focusFeed) {
      node.querySelector('h1')?.focus({ preventScroll: true });
    }
    const save = () => positions.set(location.key, window.scrollY);
    save();
    window.addEventListener('scroll', save, { passive: true });
    return () => window.removeEventListener('scroll', save);
  }, [location, navigation]);
  useLayoutEffect(() => {
    if (!loading) feed.current?.style.removeProperty('min-height');
  }, [loading, location.key]);
  return feed;
}
