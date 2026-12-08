import { formatMoney } from '../../format';
import type { LivePriceQuote } from '../../types';

interface LivePricingProps {
  quote: LivePriceQuote;
  amount: number | null;
}

export default function LivePricing({
  quote, amount,
}: LivePricingProps) {
  const used = quote.sources.filter((source) => source.type !== 'new retail');
  const retail = quote.sources.filter((source) => source.type === 'new retail');

  function sourceList(sources: LivePriceQuote['sources']) {
    return (
      <ul>
        {sources.map((source) => (
          <li key={source.url}>
            <a href={source.url} target="_blank" rel="noreferrer">{source.label}</a>
            {' · '}{formatMoney(source.cents / 100)} USD · {source.type} · {source.condition} · {source.date}
          </li>
        ))}
      </ul>
    );
  }

  return (
    <div className="sell-notice">
      <p>
        <strong>{amount === null ? 'No verified retail offer' : 'Suggested amount ' + formatMoney(amount) + ' USD'}</strong>
      </p>
      {quote.basis !== 'new retail' && quote.lowCents !== null && quote.highCents !== null && (
        <p>{formatMoney(quote.lowCents / 100)}–{formatMoney(quote.highCents / 100)} observed · {quote.sampleCount} {quote.basis} prices</p>
      )}
      <p>Checked {quote.checkedOn} (UTC)</p>
      {quote.retailUsd != null && <p>Verified new retail baseline · {formatMoney(quote.retailUsd)} USD</p>}
      {quote.limitation && <p>{quote.limitation}</p>}
      {used.length > 0 && sourceList(used)}
      {retail.length > 0 && <div><strong>Retail {retail.length === 1 ? 'source' : 'sources'}</strong>{sourceList(retail)}</div>}
      {quote.searchSuggestions.length > 0 && (
        <div>
          <strong>Google Search suggestions</strong>
          <ul>
            {quote.searchSuggestions.map((item) => (
              <li key={item.url}><a href={item.url} target="_blank" rel="noreferrer">{item.label}</a></li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}
