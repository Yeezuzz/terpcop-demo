import { useEffect, useRef, useState, type KeyboardEvent } from 'react';
import type { Listing } from '../types';
import ListingPhoto from './ListingPhoto';

interface ListingGalleryProps {
  listing: Pick<Listing, 'id' | 'title' | 'photos'>;
  // Editor photos have stable IDs even while the seller changes their order.
  thumbnailIds?: string[];
  selectedIndex?: number;
  onSelect?: (index: number) => void;
}

export default function ListingGallery({ listing, thumbnailIds, selectedIndex, onSelect }: ListingGalleryProps) {
  const [localIndex, setLocalIndex] = useState(0);
  const strip = useRef<HTMLDivElement>(null);
  const touch = useRef<{ x: number; y: number } | null>(null);
  const count = listing.photos.length;
  const index = Math.min(selectedIndex ?? localIndex, Math.max(0, count - 1));
  const select = onSelect ?? setLocalIndex;
  const photoId = thumbnailIds?.[index];

  // Reveal the active thumbnail without scrolling the editor or moving focus.
  useEffect(() => {
    const row = strip.current;
    const thumb = row?.children[index] as HTMLButtonElement | undefined;
    if (!row || !thumb) return;
    if (thumb.offsetLeft < row.scrollLeft) row.scrollLeft = thumb.offsetLeft;
    else if (thumb.offsetLeft + thumb.offsetWidth > row.scrollLeft + row.clientWidth) {
      row.scrollLeft = thumb.offsetLeft + thumb.offsetWidth - row.clientWidth;
    }
  }, [index, photoId, count]);

  function step(delta: number) {
    const next = (index + delta + count) % count;
    select(next);
    return next;
  }

  function onKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    if (count < 2 || event.altKey || event.ctrlKey || event.metaKey) return;
    if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
    event.preventDefault();
    const next = step(event.key === 'ArrowLeft' ? -1 : 1);
    if (strip.current?.contains(event.target as Node)) {
      (strip.current.children[next] as HTMLButtonElement).focus({ preventScroll: true });
    }
  }

  return (
    <div className="gallery-stage" role="group" aria-label="Listing photos"
      tabIndex={count > 1 ? 0 : undefined} onKeyDown={onKeyDown}>
      <div className="gallery-image"
        onTouchStart={(event) => {
          const point = event.touches[0];
          touch.current = event.touches.length === 1 ? { x: point.clientX, y: point.clientY } : null;
        }}
        onTouchCancel={() => { touch.current = null; }}
        onTouchEnd={(event) => {
          const start = touch.current;
          touch.current = null;
          if (!start || count < 2 || event.touches.length) return;
          const dx = event.changedTouches[0].clientX - start.x;
          const dy = event.changedTouches[0].clientY - start.y;
          if (Math.abs(dx) >= 40 && Math.abs(dx) > Math.abs(dy) * 1.3) step(dx < 0 ? 1 : -1);
        }}>
        <ListingPhoto key={photoId} listing={listing} photoIndex={index} loading="eager" className="listing-gallery" />
      </div>
      {count > 1 && (
        <div className={thumbnailIds ? 'preview-gallery-controls' : 'gallery-controls'}>
          <button type="button" className="gallery-prev" aria-label="Previous photo" onClick={() => step(-1)}>‹</button>
          <span className={thumbnailIds ? 'visually-hidden' : undefined} aria-live="polite" aria-atomic="true">
            {thumbnailIds ? `Photo ${index + 1} of ${count}` : `${index + 1} / ${count}`}
          </span>
          <button type="button" className="gallery-next" aria-label="Next photo" onClick={() => step(1)}>›</button>
          {thumbnailIds && (
            <div className="preview-thumbnails" ref={strip} role="group" aria-label="Photo thumbnails">
              {thumbnailIds.map((id, i) => (
                <button key={id} type="button" aria-label={`Show photo ${i + 1} of ${count}`}
                  aria-pressed={i === index} tabIndex={i === index ? 0 : -1} onClick={() => select(i)}>
                  <img src={listing.photos[i]} alt="" draggable={false} />
                </button>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
