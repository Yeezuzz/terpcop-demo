import Button from '../Button';
import { formatMoney } from '../../format';
import type { LivePriceQuote } from '../../types';

interface LivePricingProps {
  identity: string;
  onIdentity: (value: string) => void;
  ready: boolean;
  busy: boolean;
  stale: boolean;
  quote: LivePriceQuote | null;
  error: string | null;
  fixedPrice: boolean;
  onRefresh: () => void;
  onUse: (amount: number) => void;
}

export default function LivePricing({
  identity, onIdentity, ready, busy, stale, quote, error, fixedPrice, onRefresh, onUse,
}: LivePricingProps) {
  const amount = quote?.amount ?? null;
  const used = quote?.sources.filter((source) => source.type !== 'new retail') ?? [];
  const retail = quote?.sources.filter((source) => source.type === 'new retail') ?? [];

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
    <div className="sell-fields">
      <label className="field-label">
        Exact item for price matching
        <input className="input" value={identity} maxLength={200}
          placeholder="e.g. Owala FreeSip, 24 oz"
          onChange={(event) => onIdentity(event.target.value)} />
      </label>
      <p className="field-hint">Gemini looks up the current retail price for this model, size, or ISBN. Your item's condition determines the suggested asking price.</p>
      {!ready && <p className="field-hint">Enter the exact item and fill in Known damage to check prices.</p>}
      <div className="sell-draft-actions">
        <Button variant="secondary" disabled={!ready || busy} onClick={onRefresh}>
          {busy ? 'Checking prices…' : quote || stale ? 'Refresh pricing' : 'Check current prices'}
        </Button>
      </div>
      {stale && <p role="status">The item or condition changed. Refresh pricing for a new estimate.</p>}
      {error && <p className="field-error" role="alert">{error}</p>}
      {quote && (
        <div className="sell-notice">
          <p>
            <strong>{quote.amount === null ? 'No recommendation' : 'Suggested asking price ' + formatMoney(quote.amount) + ' USD'}</strong>
          </p>
          {quote.basis !== 'new retail' && quote.lowCents !== null && quote.highCents !== null && (
            <p>{formatMoney(quote.lowCents / 100)}–{formatMoney(quote.highCents / 100)} observed · {quote.sampleCount} {quote.basis} prices</p>
          )}
          <p>Checked {quote.checkedOn} (UTC)</p>
          {quote.wearExplanation && <p>{quote.wearExplanation}</p>}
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
          {fixedPrice && amount !== null && (
            <Button variant="secondary" onClick={() => onUse(amount)}>Use price</Button>
          )}
        </div>
      )}
    </div>
  );
}
