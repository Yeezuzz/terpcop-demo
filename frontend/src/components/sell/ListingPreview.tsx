import { isLiveDemo } from '../../api/mode';
import { capitalize, formatDropDate, formatMoney } from '../../format';
import type { Drop } from '../../types';
import ListingGallery from '../ListingGallery';
import ListingFacts from '../listing/ListingFacts';
import '../listing/listing.css';
import { DURATION_OPTIONS, draftPickupWindow, listingDescription, parsePrice, type SellFormValues } from './sellForm';
import type { useListingPhotos } from './useListingPhotos';

interface ListingPreviewProps {
  values: SellFormValues;
  priceText: string;
  gallery: Pick<ReturnType<typeof useListingPhotos>, 'ready' | 'selectedIndex' | 'select'>;
  sellerName: string;
  drop?: Drop;
}

export default function ListingPreview({ values, priceText, gallery, sellerName, drop }: ListingPreviewProps) {
  const title = values.title.trim() || 'Listing title';
  const amount = parsePrice(priceText);
  const auction = values.mode === 'auction';
  const duration = auction && DURATION_OPTIONS.find((option) => option.minutes === values.durationMinutes)?.duration;
  const category = drop ? `${drop.name} · ${formatDropDate(drop.date)}` : values.category;
  const pickupLocation = isLiveDemo ? null : values.pickupLocation.trim();
  const pickupWindow = pickupLocation ? draftPickupWindow(values) : undefined;

  return (
    <aside className="sell-preview" aria-labelledby="sell-preview-title">
      <h2 id="sell-preview-title" tabIndex={-1}>Marketplace preview</h2>
      <div className="sell-preview__body">
        <ListingGallery listing={{ id: 'preview', title, photos: gallery.ready.map((photo) => photo.url) }}
          thumbnailIds={gallery.ready.map((photo) => photo.id)} selectedIndex={gallery.selectedIndex}
          onSelect={(index) => gallery.select(gallery.ready[index].id)} />
        <div className="sell-preview__details">
          <header>
            <h3>{title}</h3>
            <p className="sell-preview__price">
              {auction && <span>Starting bid </span>}
              <strong>{amount === null ? 'Price pending' : formatMoney(amount)}</strong>
            </p>
            {duration && <p className="sell-preview__duration">Auction length · {duration}</p>}
          </header>
          <div className="sell-preview__meta">
            {category && <p className="page-header__eyebrow">{category}</p>}
            <ul className="listing-page-tags" aria-label="Listing details">
              <li className="listing-page-tag">{capitalize(values.condition)}</li>
              <li className="listing-page-tag">{auction ? 'Auction' : 'Fixed price'}</li>
            </ul>
          </div>
          <ListingFacts description={listingDescription(values)} sellerName={sellerName}
            pickupLocation={pickupLocation} pickupWindow={pickupWindow} />
        </div>
      </div>
    </aside>
  );
}
