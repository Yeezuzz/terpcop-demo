import { useState } from 'react';
import type { Listing } from '../types';
import ListingPhoto from './ListingPhoto';

interface ListingGalleryProps {
  listing: Pick<Listing, 'id' | 'title' | 'photos'>;
  selectedIndex?: number;
  onSelect?: (index: number) => void;
}

export default function ListingGallery({ listing, selectedIndex, onSelect }: ListingGalleryProps) {
  const [localIndex, setLocalIndex] = useState(0);
  const count = listing.photos.length;
  const index = Math.min(selectedIndex ?? localIndex, Math.max(0, count - 1));
  const select = onSelect ?? setLocalIndex;
  return (
    <ListingPhoto listing={listing} photoIndex={index} loading="eager" className="listing-gallery">
      {count > 1 && (
        <div className="gallery-controls" role="group" aria-label="Listing photos">
          <button type="button" aria-label="Previous photo"
            onClick={() => select((index + count - 1) % count)}>‹</button>
          <span aria-live="polite">{index + 1} / {count}</span>
          <button type="button" aria-label="Next photo"
            onClick={() => select((index + 1) % count)}>›</button>
        </div>
      )}
    </ListingPhoto>
  );
}
