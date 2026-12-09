import { formatMoney } from '../format';
import type { RetailOffer } from '../types';
import './retail-comparison.css';

export default function RetailComparison({ offer, showSource = false }: { offer: RetailOffer; showSource?: boolean }) {
  const checked = showSource ? new Date(`${offer.checkedOn}T00:00:00Z`).toLocaleDateString(undefined, {
    month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC',
  }) : null;

  return (
    <span className="retail-comparison">
      <span className="retail-comparison__amount">New retail <s>{formatMoney(offer.amountCents / 100)}</s></span>
      {checked && <span className="retail-comparison__source">
        <a href={offer.sourceUrl} target="_blank" rel="noopener noreferrer">{offer.sourceLabel}</a>
        {' · Checked '}<time dateTime={offer.checkedOn}>{checked}</time>
      </span>}
    </span>
  );
}
