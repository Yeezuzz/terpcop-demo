import { formatMoney, formatWindow } from '../../format';
import type { Drop } from '../../types';
import Button from '../Button';
import ListingCard from '../ListingCard';
import {
  DURATION_OPTIONS,
  MODE_OPTIONS,
  parseLocalInput,
  parsePrice,
  previewSummary,
  type SellFormValues,
} from './sellForm';

interface ReviewPanelProps {
  values: SellFormValues;
  priceText: string;
  photoUrl: string | null;
  drops: Drop[];
  sellerName: string;
  publishing: boolean;
  formError: string | null;
}

// The listing as buyers will see it, a plain summary, and the Publish button.
export default function ReviewPanel({
  values,
  priceText,
  photoUrl,
  drops,
  sellerName,
  publishing,
  formError,
}: ReviewPanelProps) {
  const summary = previewSummary(values, priceText, photoUrl);
  const drop = drops.find((item) => item.id === values.dropId);
  const modeLabel = MODE_OPTIONS.find((option) => option.mode === values.mode)?.label ?? '';
  const price = parsePrice(priceText);
  const duration = DURATION_OPTIONS.find((option) => option.minutes === values.durationMinutes);
  const start = parseLocalInput(values.pickupWindowStart);
  const end = parseLocalInput(values.pickupWindowEnd);

  let priceLine = 'Free';
  if (values.mode !== 'free') {
    const amount = price !== null ? formatMoney(price) : 'Not set';
    priceLine = values.mode === 'auction' ? `Starting bid ${amount}` : amount;
  }

  return (
    <div className="sell-review">
      <div className="sell-review__card">
        <p className="field-label" id="sell-preview-label">
          Buyers will see
        </p>
        {/* A visual preview only: inert so it is not a link to a page that does not exist yet. */}
        <div className="sell-review__preview" inert aria-hidden="true">
          <ListingCard summary={summary} />
        </div>
      </div>

      <div className="sell-review__details">
        <dl className="sell-summary">
          <div>
            <dt>Item</dt>
            <dd>{values.title.trim() || 'Not set'}</dd>
          </div>
          <div>
            <dt>Size</dt>
            <dd>{values.size || 'No size'}</dd>
          </div>
          <div>
            <dt>Drop</dt>
            <dd>{drop ? drop.name : 'Not from a drop'}</dd>
          </div>
          <div>
            <dt>Format</dt>
            <dd>
              {modeLabel}
              {values.mode === 'auction' && duration ? `, ${duration.label}` : ''}
            </dd>
          </div>
          <div>
            <dt>Price</dt>
            <dd>{priceLine}</dd>
          </div>
          <div>
            <dt>Pickup</dt>
            <dd>
              {values.pickupLocation || 'Spot not set'}
              <br />
              {start && end ? formatWindow(start.toISOString(), end.toISOString()) : 'Time not set'}
            </dd>
          </div>
        </dl>

        <p className="muted sell-review__seller">
          Listing as <strong>{sellerName}</strong>. No payment happens here; the buyer pays you
          in person at pickup.
        </p>

        {formError && (
          <p className="sell-form-error" role="alert">
            {formError}
          </p>
        )}

        <Button type="submit" variant="primary" block loading={publishing} loadingLabel="Publishing">
          Publish listing
        </Button>
      </div>
    </div>
  );
}
