import { CATEGORY_GROUPS, SIZES } from '../../types';
import type { Drop, SellerCategory } from '../../types';
import { isLiveDemo } from '../../api/mode';
import ItemFactsFields from './ItemFactsFields';
import SellField from './SellField';
import { sizeRequired, type FieldErrors, type SellFormValues } from './sellForm';

interface DetailsFieldsProps {
  values: SellFormValues;
  errors: FieldErrors;
  drops: Drop[];
  suggestedDropId: string | null;
  draftSource: 'live' | 'saved' | null;
  showItemFacts: boolean;
  assessmentChange: string;
  // True when the example contains no size.
  draftSizeMissing: boolean;
  onChange: (patch: Partial<SellFormValues>) => void;
}

export default function DetailsFields({
  values,
  errors,
  drops,
  suggestedDropId,
  draftSource,
  draftSizeMissing,
  showItemFacts,
  assessmentChange,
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
          <strong>Saved example draft</strong>
          <span>Replace the example details with your own item information.</span>
        </p>
      ) : draftSource === 'live' ? (
        <p className="sell-notice" role="status">
          <strong>{isLiveDemo ? 'Gemini draft' : 'Demo draft'}</strong>
          <span>{isLiveDemo ? 'Review the details against your item before publishing.' : 'This example uses the cover filename. Check the details against your item.'}</span>
        </p>
      ) : null}

      {assessmentChange && <p role="status">{assessmentChange}</p>}
      {showItemFacts && <ItemFactsFields values={values} errors={errors} onChange={onChange} />}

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
              required
              value={values.category}
              onChange={(event) => onChange({ category: event.target.value as SellerCategory })}
            >
              <option value="" disabled>Choose a subcategory</option>
              {Object.entries(CATEGORY_GROUPS).map(([group, options]) => (
                <optgroup key={group} label={group}>
                  {options.map((option) => <option key={option}>{option}</option>)}
                </optgroup>
              ))}
            </select>
          )}
        </SellField>

        {sizeNeeded && (
          <SellField
            name="size"
            label="Size"
            error={errors.size}
            hint={
              draftSizeMissing && values.size === '' ? 'Choose the size on your item’s label.' : undefined
            }
          >
            {(control) => (
              <>
                <input {...control} className="input" list="sell-size-options" required
                  maxLength={32} value={values.size} placeholder="e.g. M or US 9"
                  onChange={(event) => onChange({ size: event.target.value })} />
                <datalist id="sell-size-options">
                  {SIZES.map((size) => <option key={size} value={size} />)}
                </datalist>
              </>
            )}
          </SellField>

        )}
      </div>

      <div className="sell-grid">
        {(['color', 'brand'] as const).map((name) => (
          <SellField key={name} name={name} label={name === 'color' ? 'Color (optional)' : 'Brand (optional)'}>
            {(control) => <input {...control} className="input" value={values[name]} maxLength={80}
              onChange={(event) => onChange({ [name]: event.target.value })} />}
          </SellField>
        ))}
      </div>

      {!isLiveDemo && dropOptions.length > 0 && (
        <details>
          <summary>Associate with a campus event (optional)</summary>
          <SellField
            name="dropId"
            label="Matched drop"
            error={errors.dropId}
            labelAside={isSuggestedDrop ? <span className="sell-tag">Suggested match</span> : null}
            hint="Choose an event if it is relevant to your item."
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
        </details>
      )}
    </div>
  );
}
