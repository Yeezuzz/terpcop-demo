import { CONDITIONS, type Condition } from '../../types';
import SellField from './SellField';
import type { FieldErrors, SellFormValues } from './sellForm';

interface ItemFactsFieldsProps {
  values: SellFormValues;
  errors: FieldErrors;
  onChange: (patch: Partial<SellFormValues>) => void;
  conditionConfirmed?: boolean;
  onConditionConfirmed?: (value: boolean) => void;
  visibleWear?: string;
  onVisibleWear?: (value: string) => void;
}

export default function ItemFactsFields({
  values, errors, onChange, conditionConfirmed, onConditionConfirmed, visibleWear, onVisibleWear,
}: ItemFactsFieldsProps) {
  return (
    <div className="sell-fields">
      <h3>Condition and wear</h3>
      <div className="sell-grid">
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
                  {condition.charAt(0).toUpperCase() + condition.slice(1)}
                </option>
              ))}
            </select>
          )}
        </SellField>

        <SellField name="yearsOwned" label="Years owned (optional)" error={errors.yearsOwned}>
          {(control) => (
            <input
              {...control}
              className="input"
              type="text"
              inputMode="decimal"
              value={values.yearsOwned}
              maxLength={6}
              onChange={(event) => onChange({ yearsOwned: event.target.value })}
            />
          )}
        </SellField>

        <SellField
          name="originalPrice"
          label="Original price (optional)"
          error={errors.originalPrice}
          hint="What you originally paid, in dollars."
        >
          {(control) => (
            <input
              {...control}
              className="input"
              type="text"
              inputMode="decimal"
              value={values.originalPrice}
              maxLength={12}
              onChange={(event) => onChange({ originalPrice: event.target.value })}
            />
          )}
        </SellField>
      </div>

      {onVisibleWear && (
        <label className="field-label">
          Visible marks in the photo
          <textarea className="textarea" rows={2} maxLength={500} value={visibleWear}
            onChange={(event) => onVisibleWear(event.target.value)} />
          <span className="field-hint">Review these observations. Enter anything you confirm under Known damage.</span>
        </label>
      )}

      <SellField
        name="damage"
        label="Known damage"
        error={errors.damage}
        hint="Describe wear, defects, or missing parts. Enter “None” if there is no known damage."
      >
        {(control) => (
          <textarea
            {...control}
            className="textarea"
            required
            rows={3}
            maxLength={500}
            value={values.damage}
            onChange={(event) => onChange({ damage: event.target.value })}
          />
        )}
      </SellField>
      {onConditionConfirmed && (
        <label>
          <input type="checkbox" checked={conditionConfirmed}
            onChange={(event) => onConditionConfirmed(event.target.checked)} />
          {' '}I confirm the condition and known damage for pricing
        </label>
      )}
      <details className="sell-more">
        <summary>More details</summary>
        <div className="sell-fields">
          {(['color', 'brand'] as const).map((name) => (
            <SellField key={name} name={name} label={name === 'color' ? 'Color' : 'Brand'}>
              {(control) => <input {...control} className="input" value={values[name]} maxLength={80}
                onChange={(event) => onChange({ [name]: event.target.value })} />}
            </SellField>
          ))}
        </div>
      </details>
    </div>
  );
}
