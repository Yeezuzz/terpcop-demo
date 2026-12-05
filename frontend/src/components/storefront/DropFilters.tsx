import { useEffect, useId, useState, type FormEvent } from 'react';
import { SIZES, type Size } from '../../types';

export interface DropFilterValues {
  q: string;
  size: Size | null;
}

interface DropFiltersProps extends DropFilterValues {
  onChange: (next: DropFilterValues) => void;
}

const DEBOUNCE_MS = 350;

// Keyword search (debounced while typing, immediate on Enter) and a size
// filter. The values come from the URL; this component only reports changes.
export default function DropFilters({ q, size, onChange }: DropFiltersProps) {
  const searchId = useId();
  const sizeId = useId();
  const [draft, setDraft] = useState(q);
  const [syncedQ, setSyncedQ] = useState(q);

  // Follow URL changes made elsewhere (back/forward, "Clear filters").
  if (q !== syncedQ) {
    setSyncedQ(q);
    setDraft(q);
  }

  useEffect(() => {
    if (draft.trim() === q) return undefined;
    const timer = window.setTimeout(() => onChange({ q: draft.trim(), size }), DEBOUNCE_MS);
    return () => window.clearTimeout(timer);
  }, [draft, q, size, onChange]);

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (draft.trim() !== q) onChange({ q: draft.trim(), size });
  }

  return (
    <form className="storefront-filters" role="search" onSubmit={handleSubmit}>
      <div className="field storefront-filters__search">
        <label className="field-label" htmlFor={searchId}>
          Search this drop
        </label>
        <input
          id={searchId}
          className="input"
          type="search"
          name="q"
          value={draft}
          placeholder="Try “shirt” or “gold”"
          autoComplete="off"
          enterKeyHint="search"
          onChange={(event) => setDraft(event.target.value)}
        />
      </div>
      <div className="field storefront-filters__size">
        <label className="field-label" htmlFor={sizeId}>
          Size
        </label>
        <select
          id={sizeId}
          className="select"
          name="size"
          value={size ?? ''}
          onChange={(event) =>
            onChange({ q: draft.trim(), size: parseSize(event.target.value) })
          }
        >
          <option value="">Any</option>
          {SIZES.map((option) => (
            <option key={option} value={option}>
              {option}
            </option>
          ))}
        </select>
      </div>
    </form>
  );
}

function parseSize(value: string): Size | null {
  return SIZES.find((option) => option === value) ?? null;
}
