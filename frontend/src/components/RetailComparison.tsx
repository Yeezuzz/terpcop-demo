import type { ReactNode } from 'react';
import { formatMoney } from '../format';
import type { DisplayRetailOffer } from '../types';
import './retail-comparison.css';

export default function RetailComparison({ offer, children, showSource = false }: {
  offer: DisplayRetailOffer;
  children: ReactNode;
  showSource?: boolean;
}) {
  const verified = 'sample' in offer ? null : offer;
  const checked = showSource && verified ? new Date(`${verified.checkedOn}T00:00:00Z`).toLocaleDateString(undefined, {
    month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC',
  }) : null;

  return (
    <span className="retail-comparison">
      <span className="retail-comparison__row">
        <span className="retail-comparison__pair">
          {children}
          <s className="retail-comparison__amount">{formatMoney(offer.amountCents / 100)}</s>
        </span>
        <span className="retail-comparison__label">{verified ? 'New retail' : 'Sample retail'}</span>
      </span>
      {showSource && !verified && <span className="retail-comparison__source">Illustrative price for this demo listing</span>}
      {checked && verified && <span className="retail-comparison__source">
        <a href={verified.sourceUrl} target="_blank" rel="noopener noreferrer">{verified.sourceLabel}</a>
        {' · Checked '}<time dateTime={verified.checkedOn}>{checked}</time>
      </span>}
    </span>
  );
}
