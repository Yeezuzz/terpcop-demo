import { formatWindow } from '../../format';
import SellField from './SellField';
import {
  PICKUP_SPOTS,
  parseLocalInput,
  type FieldErrors,
  type SellFormValues,
} from './sellForm';

interface PickupFieldsProps {
  values: SellFormValues;
  errors: FieldErrors;
  onChange: (patch: Partial<SellFormValues>) => void;
}

// Public campus pickup spot and a time window.
export default function PickupFields({ values, errors, onChange }: PickupFieldsProps) {
  const start = parseLocalInput(values.pickupWindowStart);
  const end = parseLocalInput(values.pickupWindowEnd);
  const windowText =
    start && end && end > start ? formatWindow(start.toISOString(), end.toISOString()) : null;

  return (
    <div className="sell-fields">
      <SellField
        name="pickupLocation"
        label="Pickup spot"
        error={errors.pickupLocation}
        hint="Choose a public meeting spot. Payment happens in person at pickup."
      >
        {(control) => (
          <>
            <input
              {...control}
              className="input"
              type="text"
              list="sell-pickup-spots"
              value={values.pickupLocation}
              maxLength={200}
              required
              placeholder="Choose a suggestion or enter a location"
              onChange={(event) => onChange({ pickupLocation: event.target.value })}
            />
            <datalist id="sell-pickup-spots">
              {PICKUP_SPOTS.map((spot) => <option key={spot} value={spot} />)}
            </datalist>
          </>
        )}
      </SellField>

      <fieldset className="sell-fieldset">
        <legend className="field-label">Pickup window</legend>
        <div className="sell-grid sell-grid--two">
          <SellField name="pickupWindowStart" label="Starts" error={errors.pickupWindowStart}>
            {(control) => (
              <input
                {...control}
                className="input"
                type="datetime-local"
                required
                value={values.pickupWindowStart}
                onChange={(event) => onChange({ pickupWindowStart: event.target.value })}
              />
            )}
          </SellField>
          <SellField name="pickupWindowEnd" label="Ends" error={errors.pickupWindowEnd}>
            {(control) => (
              <input
                {...control}
                className="input"
                type="datetime-local"
                required
                min={values.pickupWindowStart || undefined}
                value={values.pickupWindowEnd}
                onChange={(event) => onChange({ pickupWindowEnd: event.target.value })}
              />
            )}
          </SellField>
        </div>
        {windowText && <p className="field-hint">Buyers will see: {windowText}</p>}
      </fieldset>
    </div>
  );
}
