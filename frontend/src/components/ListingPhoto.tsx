import type { ReactNode } from 'react';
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
}

// The listing's first photo, or a neutral block with the item's initials.
// Always 4:5 so grids do not shift while images load.
export default function ListingPhoto({
  listing,
  loading = 'lazy',
  photoIndex = 0,
  className,
  decorative = false,
  children,
}: ListingPhotoProps) {
  const photo = listing.photos[photoIndex];
  return (
    <div className={['listing-photo', className].filter(Boolean).join(' ')}>
      {photo ? (
        <img src={photo} alt={decorative ? '' : listing.title} loading={loading} decoding="async" />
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
