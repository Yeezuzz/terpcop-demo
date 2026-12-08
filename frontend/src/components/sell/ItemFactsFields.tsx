import { CONDITIONS, type Condition } from '../../types';
import SellField from './SellField';
import type { FieldErrors, SellFormValues } from './sellForm';

interface ItemFactsFieldsProps {
  values: SellFormValues;
  errors: FieldErrors;
  onChange: (patch: Partial<SellFormValues>) => void;
}

export default function ItemFactsFields({
  values, errors, onChange,
}: ItemFactsFieldsProps) {
  return (
    <div className="sell-fields">
      <h3>Condition and wear</h3>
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
    </div>
  );
}
