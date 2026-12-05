import type { ReactNode } from 'react';
import { describedBy, errorId, fieldId, type FieldName } from './sellForm';

export interface ControlProps {
  id: string;
  'aria-describedby': string | undefined;
  'aria-invalid': true | undefined;
}

interface SellFieldProps {
  name: FieldName;
  label: ReactNode;
  hint?: ReactNode;
  error?: string;
  // Extra content beside the label, e.g. a "Suggested match" tag.
  labelAside?: ReactNode;
  children: (control: ControlProps) => ReactNode;
}

// A labeled control with its hint and error tied to it by id.
export default function SellField({
  name,
  label,
  hint,
  error,
  labelAside,
  children,
}: SellFieldProps) {
  const id = fieldId(name);
  const hintId = `${id}-hint`;
  return (
    <div className="field">
      <div className="sell-label-row">
        <label className="field-label" htmlFor={id}>
          {label}
        </label>
        {labelAside}
      </div>
      {children({
        id,
        'aria-describedby': describedBy(hint ? hintId : null, error ? errorId(name) : null),
        'aria-invalid': error ? true : undefined,
      })}
      {hint && (
        <p className="field-hint" id={hintId}>
          {hint}
        </p>
      )}
      {error && (
        <p className="field-error" id={errorId(name)}>
          {error}
        </p>
      )}
    </div>
  );
}
