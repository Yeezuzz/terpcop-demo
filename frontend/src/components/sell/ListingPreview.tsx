import { isLiveDemo } from '../../api/mode';
import { formatMoney } from '../../format';
import ListingGallery from '../ListingGallery';
import { listingDescription, parsePrice, type SellFormValues } from './sellForm';
import type { useListingPhotos } from './useListingPhotos';

interface ListingPreviewProps {
  values: SellFormValues;
  priceText: string;
  gallery: ReturnType<typeof useListingPhotos>;
}

export default function ListingPreview({ values, priceText, gallery }: ListingPreviewProps) {
  const price = parsePrice(priceText);
  const title = values.title.trim() || 'Listing title';
  const photos = gallery.ready.map((photo) => photo.url);
  return (
    <aside className="sell-preview" aria-labelledby="sell-preview-title">
      <h2 id="sell-preview-title">Listing preview</h2>
      <div className="sell-preview__listing">
        {photos.length ? (
          <ListingGallery listing={{ id: 'preview', title, photos }}
            selectedIndex={gallery.selectedIndex}
            onSelect={(index) => gallery.select(gallery.ready[index].id)} />
        ) : <div className="sell-preview__empty">Your photos will appear here</div>}
        <div className="sell-preview__copy">
          {values.category && <p className="sell-preview__category">{values.category}</p>}
          <h3>{title}</h3>
          <p className="sell-preview__price">
            {values.mode === 'auction' && 'Starting bid · '}
            {price === null ? 'Price pending' : formatMoney(price)}
          </p>
          <dl className="sell-summary">
            <div><dt>Condition</dt><dd>{values.condition}</dd></div>
            {values.pickupLocation && <div><dt>Pickup</dt><dd>{values.pickupLocation}</dd></div>}
          </dl>
          <p className="sell-description">{listingDescription(values)}</p>
        </div>
      </div>
      {isLiveDemo && <p className="field-hint">These photos are a local preview. Live listings display a generic image until photo storage is connected.</p>}
    </aside>
  );
}
