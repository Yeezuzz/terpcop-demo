import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import { useEffect, useId, useState, type ChangeEvent, type FormEvent } from 'react';
import { closeAuction, placeBid } from '../../api/client';
import { isLiveDemo } from '../../api/mode';
import { formatMoney } from '../../format';
import { useAuctionState } from '../../hooks/useAuctionState';
import { eligibleRetailOffer } from '../../retailComparison';
import { ApiError, type Auction, type DisplayRetailOffer, type UserId } from '../../types';
import Button from '../Button';
import Countdown from '../Countdown';
import RetailComparison from '../RetailComparison';
import StatusPill from '../StatusPill';
import { currentBidAmount, statusSentence, viewerStatus } from './auctionStatus';
import PickupLink from './PickupLink';

interface BidPanelProps {
  listingId: string;
  sellerId: UserId;
  userId: UserId;
  // Auction from the listing response, shown until the first poll returns.
  initialAuction: Auction | null;
  retailOffer?: DisplayRetailOffer | null;
  onSold: (pickupId: string | null) => void;
}

function parseAmount(text: string): number | null {
  const cleaned = text.trim().replace(/^\$/, '').trim();
  if (!(isLiveDemo ? /^\d+(\.\d{1,2})?$/ : /^\d+$/).test(cleaned)) return null;
  return Number(cleaned);
}

function bidErrorMessage(error: unknown): string {
  if (!(error instanceof ApiError)) return 'Could not place your bid. Try again.';
  switch (error.code) {
    case 'BID_TOO_LOW':
      return `Bid at least ${formatMoney(error.details.minimumBid ?? 0)}. We filled in the new minimum.`;
    case 'AUCTION_ENDED':
      return 'Bidding has closed on this auction.';
    case 'SELLER_CANNOT_BID':
      return "You're the seller, so you can't bid on this listing.";
    case 'VALIDATION_ERROR':
      return error.message || 'Bid in whole dollars.';
    default:
      return error.message || 'Could not place your bid. Try again.';
  }
}

export default function BidPanel({ listingId, sellerId, userId, initialAuction, retailOffer, onSold }: BidPanelProps) {
  const { state, error: pollError, refresh, applyState } = useAuctionState(listingId);
  const reduceMotion = useReducedMotion();
  const inputId = useId();
  const hintId = useId();
  const errorId = useId();
  const titleId = useId();

  const [amountText, setAmountText] = useState('');
  const [edited, setEdited] = useState(false);
  const [focused, setFocused] = useState(false);
  const [seenMinimum, setSeenMinimum] = useState<number | null>(null);
  const [bidError, setBidError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [finalizing, setFinalizing] = useState(false);
  const [finalizeError, setFinalizeError] = useState<string | null>(null);

  const isSeller = sellerId === userId;
  const minimumBid = state?.minimumBid ?? null;

  // Prefill the input with the minimum, and follow it when it rises, unless
  // the user is typing or has typed an amount that is still high enough.
  if (minimumBid !== null && minimumBid !== seenMinimum) {
    setSeenMinimum(minimumBid);
    const typed = parseAmount(amountText);
    const keepTyped = edited && (focused || (typed !== null && typed >= minimumBid));
    if (!keepTyped) {
      setAmountText(String(minimumBid));
      setEdited(false);
    }
  }

  const status = state ? viewerStatus(state, userId) : null;
  const ended = state?.ended ?? false;
  const awaitingFinalization = state?.phase === 'expired';
  const sold = state?.auction.closed && state.auction.currentHighBid !== null;
  const pickupId = state?.pickupId ?? null;
  useEffect(() => {
    if (sold) onSold(pickupId);
  }, [sold, pickupId, onSold]);
  const auction = state?.auction ?? initialAuction;
  const shownBid = state
    ? currentBidAmount(state)
    : (auction?.currentHighBid ?? auction?.startingPrice ?? null);
  const offer = ended || auction?.closed ? null : eligibleRetailOffer('auction', shownBid, retailOffer);
  const hasBids = state ? state.auction.currentHighBid !== null : auction?.currentHighBid != null;
  const bidCount = state?.phase ? null : state?.bids.length ?? null;
  const announcement = [bidError, state ? statusSentence(state, status, isSeller) : '']
    .filter(Boolean)
    .join(' ');

  const fade = reduceMotion
    ? { initial: false as const, transition: { duration: 0 } }
    : {
        initial: { opacity: 0, y: -4 },
        animate: { opacity: 1, y: 0 },
        exit: { opacity: 0, y: 4 },
        transition: { duration: 0.18, ease: 'easeOut' as const },
      };

  function handleChange(event: ChangeEvent<HTMLInputElement>) {
    setAmountText(event.target.value);
    setEdited(true);
    setBidError(null);
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (submitting || !state) return;
    const amount = parseAmount(amountText);
    if (amount === null) {
      setBidError(
        isLiveDemo ? 'Enter a dollar amount with up to two decimal places.'
          : amountText.trim() === '' ? 'Enter a bid in whole dollars.' : 'Use whole dollars, like 35.',
      );
      return;
    }
    setSubmitting(true);
    setBidError(null);
    try {
      const next = await placeBid(listingId, amount);
      applyState(next);
      setSeenMinimum(next.minimumBid);
      setAmountText(String(next.minimumBid));
      setEdited(false);
    } catch (caught) {
      setBidError(bidErrorMessage(caught));
      if (caught instanceof ApiError && caught.code === 'BID_TOO_LOW') {
        const newMinimum = caught.details.minimumBid;
        if (newMinimum !== undefined) {
          setAmountText(String(newMinimum));
          setEdited(false);
        }
      }
      refresh();
    } finally {
      setSubmitting(false);
    }
  }

  async function handleFinalize() {
    setFinalizing(true);
    setFinalizeError(null);
    try {
      applyState(await closeAuction(listingId));
    } catch (caught) {
      setFinalizeError(caught instanceof Error ? caught.message : 'Could not finalize the auction.');
      refresh();
    } finally {
      setFinalizing(false);
    }
  }

  const panelClass = ['bid-panel', status ? `bid-panel--${status}` : ''].filter(Boolean).join(' ');
  const bidAmount = <span className="bid-panel-amount-value">
    <AnimatePresence mode="popLayout" initial={false}>
      <motion.span key={shownBid ?? 'none'} className={`bid-panel-amount-number${offer ? ' price--asking' : ''}`} {...fade}>
        {shownBid === null ? '—' : formatMoney(shownBid)}
      </motion.span>
    </AnimatePresence>
  </span>;

  return (
    <section className={panelClass} aria-labelledby={titleId}>
      <h2 id={titleId} className="visually-hidden">
        Auction
      </h2>

      <div className="bid-panel-summary">
        <div className="bid-panel-amount">
          <span className="bid-panel-label">
            {ended ? (hasBids ? 'Winning bid' : 'Starting price') : hasBids ? 'Current bid' : 'Starting bid'}
          </span>
          {offer ? <RetailComparison offer={offer} showSource>{bidAmount}</RetailComparison> : bidAmount}
        </div>

        <div className="bid-panel-status">
          <AnimatePresence mode="wait" initial={false}>
            {status && (
              <motion.span key={status} className="bid-panel-pill" {...fade}>
                <StatusPill status={status} label={sold && status === 'ended' ? 'Sold' : undefined} />
              </motion.span>
            )}
          </AnimatePresence>
          {auction && !ended && (
            <Countdown deadline={auction.deadline} onEnd={refresh} className="bid-panel-countdown" />
          )}
          {ended && !status && <StatusPill status="ended" label={awaitingFinalization ? 'Awaiting finalization' : undefined} />}
        </div>
      </div>

      {state && !ended && (
        <p className="bid-panel-meta">
          Minimum next bid <strong>{formatMoney(state.minimumBid)}</strong>
          {bidCount !== null && (
            <span className="bid-panel-count">
              {' · '}
              {bidCount === 1 ? '1 bid' : `${bidCount} bids`}
            </span>
          )}
        </p>
      )}

      {pollError ? (
        <p className="field-error" role="alert">{pollError.message}</p>
      ) : !state && (
        <p className="bid-panel-meta muted">
          Loading bids…
        </p>
      )}

      {awaitingFinalization && (
        <div className="bid-panel-note">
          <p>Bidding has ended. Finalize to confirm the result.</p>
          <Button onClick={handleFinalize} loading={finalizing} loadingLabel="Finalizing…">
            Finalize auction
          </Button>
          {finalizeError && <p role="alert" className="field-error">{finalizeError}</p>}
        </div>
      )}

      {state && isSeller && !awaitingFinalization && (
        <div className="bid-panel-note">
          <p>
            <strong>You're the seller.</strong>{' '}
            {ended
              ? hasBids
                ? 'Meet the winner at the pickup spot.'
                : 'No one bid on this item.'
              : 'Bids update here as buyers place them.'}
          </p>
          {state.pickupId && <PickupLink pickupId={state.pickupId} />}
        </div>
      )}

      {state && !isSeller && ended && !awaitingFinalization && (
        <div className="bid-panel-note">
          {status === 'won' ? (
            <p>
              <strong>You won.</strong> Pay {formatMoney(state.auction.currentHighBid ?? 0)} in person at
              pickup.
            </p>
          ) : (
            <p>
              <strong>Bidding has closed.</strong>{' '}
              {hasBids ? 'Another buyer won this item.' : 'This auction ended with no bids.'}
            </p>
          )}
          {state.pickupId && <PickupLink pickupId={state.pickupId} />}
        </div>
      )}

      {state && !isSeller && !ended && (
        <form className="bid-panel-form" onSubmit={handleSubmit} noValidate>
          {!status && <p className="bid-panel-prompt">Place a bid</p>}
          <div className="bid-panel-row">
            <div className="bid-panel-field">
              <label htmlFor={inputId} className="field-label">
                {isLiveDemo ? 'Your bid' : 'Your bid (whole dollars)'}
              </label>
              <div className="bid-panel-input-wrap">
                <span className="bid-panel-currency" aria-hidden="true">
                  $
                </span>
                <input
                  id={inputId}
                  className="input bid-panel-input"
                  type="text"
                  inputMode={isLiveDemo ? 'decimal' : 'numeric'}
                  autoComplete="off"
                  value={amountText}
                  onChange={handleChange}
                  onFocus={() => setFocused(true)}
                  onBlur={() => setFocused(false)}
                  aria-invalid={bidError ? true : undefined}
                  aria-describedby={bidError ? `${hintId} ${errorId}` : hintId}
                />
              </div>
            </div>
            <Button
              type="submit"
              className="bid-panel-submit"
              loading={submitting}
              loadingLabel="Placing bid…"
            >
              Place bid
            </Button>
          </div>
          <p id={hintId} className="field-hint">
            Enter {formatMoney(state.minimumBid)} or more. Pay in person at pickup.
          </p>
          {bidError && (
            <p id={errorId} className="field-error">
              {bidError}
            </p>
          )}
        </form>
      )}

      <p className="visually-hidden" role="status" aria-live="polite" aria-atomic="true">
        {announcement}
      </p>
    </section>
  );
}
