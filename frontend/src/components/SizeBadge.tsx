import type { Size } from '../types';

interface SizeBadgeProps {
  size: Size | null;
}

export default function SizeBadge({ size }: SizeBadgeProps) {
  return (
    <span className="size-badge">
      {size ? (
        <>
          <span className="visually-hidden">Size </span>
          {size}
        </>
      ) : (
        'No size'
      )}
    </span>
  );
}
