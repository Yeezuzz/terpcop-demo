import type { ReactNode } from 'react';
import { formatMoney } from '../format';
import type { RetailOffer } from '../types';
import './retail-comparison.css';

export default function RetailComparison({ offer, children, showSource = false }: {
  offer: RetailOffer;
  children: ReactNode;
  showSource?: boolean;
}) {
  const checked = showSource ? new Date(`${offer.checkedOn}T00:00:00Z`).toLocaleDateString(undefined, {
    month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC',
  }) : null;

  return (
    <span className="retail-comparison">
      <span className="retail-comparison__row">
        <span className="retail-comparison__pair">
          {children}
          <s className="retail-comparison__amount">{formatMoney(offer.amountCents / 100)}</s>
        </span>
        <span className="retail-comparison__label">New retail</span>
      </span>
      {checked && <span className="retail-comparison__source">
        <a href={offer.sourceUrl} target="_blank" rel="noopener noreferrer">{offer.sourceLabel}</a>
        {' · Checked '}<time dateTime={offer.checkedOn}>{checked}</time>
      </span>}
    </span>
  );
}
