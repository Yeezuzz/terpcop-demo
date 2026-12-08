import { useEffect, useState, type CSSProperties, type ReactNode } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { categoryLabel, categorySearch, groupForSlug } from '../categories';
import { SHOP_PATH } from '../marketplaceRoutes';
import { Backpack, Headphones, Hoodie, Lamp, Laptop, Mug, Plant, Stool, Textbooks } from './ShelfObjects';
import './marketplace-shelf.css';

const interval = 2000;
const lastStep = 7;
const storageKey = 'terpcop.shelf.started';
let visitStart: number | undefined;

function shelfStart() {
  if (visitStart !== undefined) return visitStart;
  const now = Date.now();
  visitStart = now;
  try {
    const saved = Number(sessionStorage.getItem(storageKey));
    if (saved > 0 && saved <= now) visitStart = saved;
    else sessionStorage.setItem(storageKey, String(now));
  } catch { /* Keep the timeline in memory when storage is unavailable. */ }
  return visitStart;
}

function elapsedStep(start: number) {
  return Math.max(0, Math.min(lastStep, Math.floor((Date.now() - start) / interval)));
}

function useShelfSequence() {
  const [start] = useState(shelfStart);
  const [initial] = useState(() => matchMedia('(prefers-reduced-motion: reduce)').matches
    ? lastStep : elapsedStep(start));
  const [step, setStep] = useState(initial);
  useEffect(() => {
    const motion = matchMedia('(prefers-reduced-motion: reduce)');
    let timer: number;
    function sync() {
      window.clearTimeout(timer);
      if (motion.matches) {
        // Keep the finished state on later visits if this preference changes.
        visitStart = Math.min(start, Date.now() - lastStep * interval);
        try { sessionStorage.setItem(storageKey, String(visitStart)); } catch { /* In-memory fallback. */ }
      }
      const origin = visitStart ?? start;
      const current = elapsedStep(origin);
      setStep(current);
      if (current < lastStep) timer = window.setTimeout(sync, origin + (current + 1) * interval - Date.now());
    }
    sync();
    motion.addEventListener('change', sync);
    document.addEventListener('visibilitychange', sync);
    return () => {
      window.clearTimeout(timer);
      motion.removeEventListener('change', sync);
      document.removeEventListener('visibilitychange', sync);
    };
  }, [start]);
  return { step, initial };
}

// Parallel shelf edges share the same two projected axes on every level.
function Board({ drop, half = false }: { drop: number; half?: boolean }) {
  const run = half ? 201 : 402;
  const rise = half ? 86 : 172;
  return (
    <g transform={`translate(0 ${drop})`}>
      <path fill="#fff" d={`M69 230l${run} -${rise} 80 42-${run} ${rise}z`} />
      <path fill="#efefeb" d="m69 230 80 42v4l-80-42z" />
      <path fill="#e3e4dd" d={`m149 272 ${run}-${rise}v4l-${run} ${rise}z`} />
      <path stroke="#bbbbb2" strokeWidth=".65" d={`m154 273 ${run - 10} -${rise - 4}`} />
    </g>
  );
}

function Upright({ x, y }: { x: number; y: number }) {
  return (
    <g transform={`translate(${x} ${y})`}>
      <path fill="#f3f4ef" d="M-2-16q2-2 4 0V263q-2 2-4 0z" />
      <path className="shelf-detail" d="M.6-14V261" stroke="#b9bbb1" />
      <ellipse cy="-16" rx="2" ry="1.15" fill="#fff" strokeWidth=".8" />
      <path d="M-2 261q2 1 4 0" strokeWidth=".8" />
      {[7, 126, 237].map((y) => <circle key={y} cx="-.4" cy={y} r=".75" fill="#56574f" stroke="none" />)}
    </g>
  );
}

const destinations = [
  { slug: 'textbooks', at: 0, x: 84, y: 164, w: 125, h: 97 },
  { slug: 'home-and-garden', at: 5, x: 361, y: 17, w: 108, h: 111 },
  { slug: 'electronics', at: 2, x: 465, y: 123, w: 83, h: 104 },
  { slug: 'clothing-and-accessories', at: 4, x: 40, y: 293, w: 143, h: 186 },
  { slug: 'furniture', at: 6, x: 379, y: 303, w: 107, h: 119 },
];

export default function MarketplaceShelf() {
  const [params] = useSearchParams();
  const { initial, step } = useShelfSequence();
  function item(at: number, x: number, y: number, drawing: ReactNode) {
    if (step < at) return null;
    return (
      <g transform={`translate(${x} ${y})`} className={at > initial ? 'shelf-arrival' : undefined}>
        <g className="shelf-object">{drawing}</g>
      </g>
    );
  }
  return (
    <nav className="shelf" aria-label="Browse the campus shelf">
      <svg className="shelf__drawing" aria-hidden="true" viewBox="0 0 584 550"
        stroke="#53564e" strokeWidth="1.15" strokeLinecap="round" strokeLinejoin="round">
        <g>
          <Upright x={69} y={230} /><Upright x={270} y={144} /><Upright x={471} y={58} />
          <Board drop={224} half />
          {item(6, 429, 327, <Stool />)}
          <Board drop={119} />
          {item(0, 258, 312, <Laptop />)}
          {item(3, 392, 254, <Mug />)}
          <Board drop={0} />
          {item(0, 146, 238, <Textbooks />)}
          {item(1, 275, 183, <Lamp />)}
          {item(5, 407, 122, <Plant />)}
          <Upright x={149} y={272} /><Upright x={350} y={186} /><Upright x={551} y={100} />
          {item(2, 497, 124, <Headphones />)}
          {item(4, 113, 254, <Hoodie />)}
          {item(7, 228, 506, <Backpack />)}
        </g>
      </svg>
      {destinations.filter(({ at }) => step >= at).map(({ slug, at, x, y, w, h }) => {
        const group = groupForSlug(slug)!;
        const label = `Browse ${categoryLabel(group)}`;
        const style: CSSProperties = {
          left: `${x / 584 * 100}%`, top: `${y / 550 * 100}%`,
          width: `${w / 584 * 100}%`, height: `${h / 550 * 100}%`,
        };
        return (
          <Link key={slug} className={`shelf__link${at > initial ? ' shelf-arrival' : ''}`}
            style={style} data-category={slug} aria-label={label} to={{ pathname: SHOP_PATH, search: categorySearch(params, group) }}
            state={{ showFeed: true, focusFeed: true }}>
            <span className="shelf__marker" aria-hidden="true">
              <svg width="12" height="12" viewBox="0 0 12 12" fill="none" stroke="currentColor" strokeWidth="1.5"
                strokeLinecap="round" strokeLinejoin="round"><path d="M2.5 9.5l7-7m-5 0h5v5" /></svg>
            </span>
            <span className="shelf__label" aria-hidden="true">{label} →</span>
          </Link>
        );
      })}
    </nav>
  );
}
