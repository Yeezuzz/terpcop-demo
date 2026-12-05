import { CATEGORIES, CONDITIONS, SIZES } from '../../types';
import type { Category, Condition, Drop, Size } from '../../types';
import SellField from './SellField';
import { sizeRequired, type FieldErrors, type SellFormValues } from './sellForm';

interface DetailsFieldsProps {
  values: SellFormValues;
  errors: FieldErrors;
  drops: Drop[];
  suggestedDropId: string | null;
  draftSource: 'live' | 'saved' | null;
  // True when the draft could not read a size from the photo.
  draftSizeMissing: boolean;
  onChange: (patch: Partial<SellFormValues>) => void;
}

function capitalize(text: string): string {
  return text.charAt(0).toUpperCase() + text.slice(1);
}

// The editable AI draft: title, description, category, drop, size, condition.
export default function DetailsFields({
  values,
  errors,
  drops,
  suggestedDropId,
  draftSource,
  draftSizeMissing,
  onChange,
}: DetailsFieldsProps) {
  // Past drops, plus the suggested one even if it is not past.
  const dropOptions = drops.filter((drop) => drop.status === 'past' || drop.id === suggestedDropId);
  const isSuggestedDrop = suggestedDropId !== null && values.dropId === suggestedDropId;
  const sizeNeeded = sizeRequired(values.category);

  return (
    <div className="sell-fields">
      {draftSource === 'saved' ? (
        <p className="sell-notice sell-notice--warning" role="status">
          <strong>Saved draft (live AI unavailable)</strong>
          <span>We filled in a saved draft instead. Check every field.</span>
        </p>
      ) : (
        <p className="sell-notice" role="status">
          <strong>AI draft from your photo</strong>
          <span>Check every field and fix anything that is off.</span>
        </p>
      )}

      <SellField name="title" label="Title" error={errors.title}>
        {(control) => (
          <input
            {...control}
            className="input"
            type="text"
            autoComplete="off"
            maxLength={80}
            value={values.title}
            onChange={(event) => onChange({ title: event.target.value })}
          />
        )}
      </SellField>

      <SellField name="description" label="Description" error={errors.description}>
        {(control) => (
          <textarea
            {...control}
            className="textarea"
            rows={3}
            maxLength={500}
            value={values.description}
            onChange={(event) => onChange({ description: event.target.value })}
          />
        )}
      </SellField>

      <div className="sell-grid">
        <SellField name="category" label="Category" error={errors.category}>
          {(control) => (
            <select
              {...control}
              className="select"
              value={values.category}
              onChange={(event) => onChange({ category: event.target.value as Category })}
            >
              {CATEGORIES.map((category) => (
                <option key={category} value={category}>
                  {capitalize(category)}
                </option>
              ))}
            </select>
          )}
        </SellField>

        <SellField
          name="size"
          label="Size"
          error={errors.size}
          hint={
            draftSizeMissing && values.size === '' ? 'Tag unreadable. Pick a size.' : undefined
          }
        >
          {(control) => (
            <select
              {...control}
              className="select"
              value={values.size}
              required={sizeNeeded}
              onChange={(event) => onChange({ size: event.target.value as Size | '' })}
            >
              <option value="">{sizeNeeded ? 'Pick a size' : 'No size'}</option>
              {SIZES.map((size) => (
                <option key={size} value={size}>
                  {size}
                </option>
              ))}
            </select>
          )}
        </SellField>

        <SellField name="condition" label="Condition" error={errors.condition}>
          {(control) => (
            <select
              {...control}
              className="select"
              value={values.condition}
              onChange={(event) => onChange({ condition: event.target.value as Condition })}
            >
              {CONDITIONS.map((condition) => (
                <option key={condition} value={condition}>
                  {capitalize(condition)}
                </option>
              ))}
            </select>
          )}
        </SellField>
      </div>

      <SellField
        name="dropId"
        label="Matched drop"
        error={errors.dropId}
        labelAside={isSuggestedDrop ? <span className="sell-tag">Suggested match</span> : null}
        hint="The campus event this item came from. Buyers browse by drop."
      >
        {(control) => (
          <select
            {...control}
            className="select"
            value={values.dropId}
            onChange={(event) => onChange({ dropId: event.target.value })}
          >
            <option value="">Not from a drop</option>
            {dropOptions.map((drop) => (
              <option key={drop.id} value={drop.id}>
                {drop.id === suggestedDropId ? `${drop.name} (Suggested match)` : drop.name}
              </option>
            ))}
          </select>
        )}
      </SellField>
    </div>
  );
}
