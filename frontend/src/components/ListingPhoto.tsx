import { useState, type ReactNode } from 'react';
import { initials } from '../format';
import type { Listing } from '../types';

const PLACEHOLDER_FILLS = [
  'var(--placeholder-1)',
  'var(--placeholder-2)',
  'var(--placeholder-3)',
  'var(--placeholder-4)',
];

function fillFor(id: string): string {
  let hash = 0;
  for (const char of id) hash = (hash * 31 + char.charCodeAt(0)) >>> 0;
  return PLACEHOLDER_FILLS[hash % PLACEHOLDER_FILLS.length];
}

interface ListingPhotoProps {
  listing: Pick<Listing, 'id' | 'title' | 'photos'>;
  // Use 'eager' for the main photo on a detail page.
  photoIndex?: number;
  loading?: 'lazy' | 'eager';
  className?: string;
  // Set when the item's title is already shown next to the photo (cards),
  // so screen readers do not hear the title twice.
  decorative?: boolean;
  // Overlay content, e.g. a StatusPill in the corner.
  children?: ReactNode;
  // 'initials' (default) shows the item's initials on a muted fill; 'icon'
  // shows a neutral grey panel with a small item icon (homepage cards).
  placeholder?: 'initials' | 'icon';
}

function ItemIcon() {
  return (
    <svg className="listing-photo__icon" viewBox="0 0 24 24" width="32" height="32" aria-hidden="true" focusable="false">
      <path
        d="M3.5 7.5 12 3l8.5 4.5v9L12 21l-8.5-4.5v-9Zm0 0L12 12m0 0 8.5-4.5M12 12v9"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.5"
        strokeLinejoin="round"
      />
    </svg>
  );
}

// The listing's first photo, or a neutral placeholder when there is no photo
// or the image fails to load. Fixed ratio so grids do not shift.
export default function ListingPhoto({
  listing,
  loading = 'lazy',
  photoIndex = 0,
  className,
  decorative = false,
  children,
  placeholder = 'initials',
}: ListingPhotoProps) {
  const photo = listing.photos[photoIndex];
  // Remember which URL failed, so a different photo gets its own chance.
  const [failedSrc, setFailedSrc] = useState<string | null>(null);
  const showPhoto = photo && photo !== failedSrc;
  return (
    <div className={['listing-photo', className].filter(Boolean).join(' ')}>
      {showPhoto ? (
        <img
          src={photo}
          alt={decorative ? '' : listing.title}
          loading={loading}
          decoding="async"
          onError={() => setFailedSrc(photo)}
        />
      ) : placeholder === 'icon' ? (
        <div
          className="listing-photo__placeholder listing-photo__placeholder--icon"
          role={decorative ? undefined : 'img'}
          aria-label={decorative ? undefined : `No photo for ${listing.title}`}
          aria-hidden={decorative || undefined}
        >
          <ItemIcon />
        </div>
      ) : (
        <div
          className="listing-photo__placeholder"
          style={{ background: fillFor(listing.id) }}
          role={decorative ? undefined : 'img'}
          aria-label={decorative ? undefined : `No photo for ${listing.title}`}
          aria-hidden={decorative || undefined}
        >
          <span aria-hidden="true">{initials(listing.title) || '?'}</span>
        </div>
      )}
      {children}
    </div>
  );
}
