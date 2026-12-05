import { formatMoney, priceText as listingPriceText } from '../../format';
import type { ListingMode, ListingSummary, PriceSuggestion } from '../../types';
import ListingPhoto from '../ListingPhoto';
import SizeBadge from '../SizeBadge';
import SellField from './SellField';
import {
  DURATION_OPTIONS,
  MODE_OPTIONS,
  errorId,
  fieldId,
  type FieldErrors,
  type SellFormValues,
} from './sellForm';

export interface SuggestionView {
  data: PriceSuggestion | null;
  samples: ListingSummary[];
  failed: boolean;
}

interface PriceFieldsProps {
  values: SellFormValues;
  errors: FieldErrors;
  // The text shown in the price field (typed, or the prefilled suggestion).
  priceText: string;
  suggestion: SuggestionView | null;
  suggestionLoading: boolean;
  onChange: (patch: Partial<SellFormValues>) => void;
  onPriceInput: (text: string) => void;
  onUseSuggested: () => void;
}

function SuggestionLine({
  suggestion,
  loading,
}: {
  suggestion: SuggestionView | null;
  loading: boolean;
}) {
  if (loading || !suggestion) {
    return <p className="sell-suggestion__line muted">Checking similar listings…</p>;
  }
  if (suggestion.failed || !suggestion.data) {
    return (
      <p className="sell-suggestion__line muted">
        Price suggestion unavailable. Set your own price.
      </p>
    );
  }
  const { amount, sampleCount } = suggestion.data;
  if (amount === null) {
    return (
      <p className="sell-suggestion__line">Not enough similar listings. Set your own price.</p>
    );
  }
  return (
    <p className="sell-suggestion__line">
      <strong>{formatMoney(amount)} suggested</strong> · {sampleCount} sample{' '}
      {sampleCount === 1 ? 'listing' : 'listings'}
    </p>
  );
}

// Listing mode, price with the AI suggestion, and auction length.
export default function PriceFields({
  values,
  errors,
  priceText,
  suggestion,
  suggestionLoading,
  onChange,
  onPriceInput,
  onUseSuggested,
}: PriceFieldsProps) {
  const needsPrice = values.mode !== 'free';
  const suggestedAmount = suggestion?.data?.amount ?? null;
  const showUseSuggested =
    !suggestionLoading &&
    suggestedAmount !== null &&
    values.priceTouched &&
    priceText.trim() !== String(suggestedAmount);
  const samples = suggestion?.samples ?? [];

  return (
    <div className="sell-fields">
      <fieldset className="sell-fieldset" id={fieldId('mode')}>
        <legend className="field-label">How do you want to sell it?</legend>
        <div className="sell-options sell-options--modes">
          {MODE_OPTIONS.map((option) => {
            const id = `${fieldId('mode')}-${option.mode}`;
            return (
              <div className="sell-option" key={option.mode}>
                <input
                  className="sell-option__input"
                  type="radio"
                  id={id}
                  name="sell-mode"
                  value={option.mode}
                  checked={values.mode === option.mode}
                  aria-describedby={`${id}-hint`}
                  onChange={() => onChange({ mode: option.mode as ListingMode })}
                />
                <label className="sell-option__label" htmlFor={id}>
                  <span className="sell-option__title">{option.label}</span>
                  <span className="sell-option__hint muted" id={`${id}-hint`}>
                    {option.hint}
                  </span>
                </label>
              </div>
            );
          })}
        </div>
      </fieldset>

      {needsPrice && (
        <>
          <div className="sell-suggestion" aria-live="polite">
            <SuggestionLine suggestion={suggestion} loading={suggestionLoading} />
            {!suggestionLoading && samples.length > 0 && (
              <details className="sell-samples">
                <summary>
                  Show the {samples.length} sample{' '}
                  {samples.length === 1 ? 'listing' : 'listings'}
                </summary>
                <ul className="sell-samples__list">
                  {samples.map(({ listing, auction }) => (
                    <li className="sell-sample" key={listing.id}>
                      <ListingPhoto listing={listing} className="sell-sample__photo" />
                      <span className="sell-sample__title">{listing.title}</span>
                      <span className="sell-sample__meta">
                        <SizeBadge size={listing.size} />
                        <span>{listingPriceText(listing, auction)}</span>
                        {listing.status !== 'active' && (
                          <span className="muted">({listing.status})</span>
                        )}
                      </span>
                    </li>
                  ))}
                </ul>
              </details>
            )}
          </div>

          <div className="sell-grid">
            <SellField
              name="price"
              label={values.mode === 'auction' ? 'Starting price' : 'Price'}
              error={errors.price}
              hint="Whole dollars. Paid in person at pickup."
            >
              {(control) => (
                <div className="sell-money">
                  <span className="sell-money__prefix" aria-hidden="true">
                    $
                  </span>
                  <input
                    {...control}
                    className="input sell-money__input"
                    type="text"
                    inputMode="numeric"
                    autoComplete="off"
                    value={priceText}
                    onChange={(event) => onPriceInput(event.target.value)}
                  />
                </div>
              )}
            </SellField>
            {showUseSuggested && (
              <div className="sell-use-suggested">
                <button type="button" className="sell-link-button" onClick={onUseSuggested}>
                  Use suggested {formatMoney(suggestedAmount)}
                </button>
              </div>
            )}
          </div>
        </>
      )}

      {values.mode === 'auction' && (
        <fieldset
          className="sell-fieldset"
          id={fieldId('durationMinutes')}
          aria-describedby={errors.durationMinutes ? errorId('durationMinutes') : undefined}
        >
          <legend className="field-label">Auction length</legend>
          <div className="sell-options sell-options--inline">
            {DURATION_OPTIONS.map((option) => {
              const id = `${fieldId('durationMinutes')}-${option.minutes}`;
              return (
                <div className="sell-option sell-option--compact" key={option.minutes}>
                  <input
                    className="sell-option__input"
                    type="radio"
                    id={id}
                    name="sell-duration"
                    value={option.minutes}
                    checked={values.durationMinutes === option.minutes}
                    onChange={() => onChange({ durationMinutes: option.minutes })}
                  />
                  <label className="sell-option__label" htmlFor={id}>
                    <span className="sell-option__title">{option.label}</span>
                  </label>
                </div>
              );
            })}
          </div>
          {errors.durationMinutes && (
            <p className="field-error" id={errorId('durationMinutes')}>
              {errors.durationMinutes}
            </p>
          )}
        </fieldset>
      )}
    </div>
  );
}
