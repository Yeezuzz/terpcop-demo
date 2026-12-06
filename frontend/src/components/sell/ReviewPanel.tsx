import { formatMoney, formatWindow } from '../../format';
import { isLiveDemo } from '../../api/mode';
import type { Drop } from '../../types';
import Button from '../Button';
import {
  DURATION_OPTIONS,
  MODE_OPTIONS,
  parseLocalInput,
  parsePrice,
  listingDescription,
  type SellFormValues,
} from './sellForm';

interface ReviewPanelProps {
  values: SellFormValues;
  priceText: string;
  drops: Drop[];
  sellerName: string;
  publishing: boolean;
  disabled: boolean;
  formError: string | null;
}

// Review the saved facts and terms before submitting.
export default function ReviewPanel({
  values,
  priceText,
  drops,
  sellerName,
  publishing,
  disabled,
  formError,
}: ReviewPanelProps) {
  const drop = drops.find((item) => item.id === values.dropId);
  const modeLabel = MODE_OPTIONS.find((option) => option.mode === values.mode)?.label ?? '';
  const price = parsePrice(priceText);
  const duration = DURATION_OPTIONS.find((option) => option.minutes === values.durationMinutes);
  const start = parseLocalInput(values.pickupWindowStart);
  const end = parseLocalInput(values.pickupWindowEnd);

  const amount = price !== null ? formatMoney(price) : 'Not set';
  const priceLine = values.mode === 'auction' ? `Starting bid ${amount}` : amount;

  return (
    <div className="sell-review__details">
      <dl className="sell-summary">
        <div>
          <dt>Item</dt>
          <dd>{values.title.trim() || 'Not set'}</dd>
        </div>
        <div><dt>Category</dt><dd>{values.category || 'Not set'}</dd></div>
        <div>
          <dt>Condition</dt>
          <dd>{values.condition}</dd>
        </div>
        {values.category && values.size && (
          <div>
            <dt>Size</dt>
            <dd>{values.size} (included in description)</dd>
          </div>
        )}
        {!isLiveDemo && (
          <div>
            <dt>Drop</dt>
            <dd>{drop ? drop.name : 'Not from a drop'}</dd>
          </div>
        )}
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

      <div>
        <p className="field-label">Published description</p>
        <p className="sell-description">{listingDescription(values) || 'No description added.'}</p>
      </div>
      {isLiveDemo && <p className="field-hint">Your published listing will use the generic image. Your photos stay in this browser.</p>}
      <p className="muted sell-review__seller">
        Listing as <strong>{sellerName}</strong>. No payment happens here; the buyer pays you
        in person at pickup.
      </p>

      {formError && (
        <p className="sell-form-error" role="alert">
          {formError}
        </p>
      )}

      <Button type="submit" variant="primary" block disabled={disabled} loading={publishing} loadingLabel="Publishing">
        Publish listing
      </Button>
    </div>
  );
}
