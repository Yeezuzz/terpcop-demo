import { useEffect, useId, useRef, useState } from 'react';
import { claimListing, reserveListing } from '../../api/client';
import { formatMoney } from '../../format';
import { ApiError, type Listing, type UserId } from '../../types';
import Button from '../Button';
import Price from '../Price';
import StatusPill from '../StatusPill';
import PickupLink from './PickupLink';

interface ClaimPanelProps {
  listing: Listing;
  userId: UserId;
  // From ListingDetails: set when a pickup exists and the user is a participant.
  pickupId: string | null;
}

type Outcome =
  | { kind: 'idle' }
  | { kind: 'done'; pickupId: string }
  | { kind: 'taken' }
  | { kind: 'seller' }
  | { kind: 'error'; message: string };

// The single primary action for free and fixed-price listings.
export default function ClaimPanel({ listing, userId, pickupId }: ClaimPanelProps) {
  const [outcome, setOutcome] = useState<Outcome>({ kind: 'idle' });
  const [submitting, setSubmitting] = useState(false);
  const titleId = useId();
  const noteRef = useRef<HTMLDivElement>(null);

  const isFree = listing.mode === 'free';
  const isSeller = listing.sellerId === userId;
  const actionLabel = isFree ? 'Claim for free' : `Reserve for ${formatMoney(listing.price ?? 0)}`;
  const takenStatus = isFree ? 'claimed' : 'reserved';
  const takenWord = isFree ? 'claimed' : 'reserved';

  async function handleClick() {
    if (submitting) return;
    setSubmitting(true);
    try {
      if (!listing.commerceId) throw new Error('This listing is not available for marketplace actions.');
      const pickup = isFree
        ? await claimListing(listing.commerceId)
        : await reserveListing(listing.commerceId);
      setOutcome({ kind: 'done', pickupId: pickup.id });
    } catch (caught) {
      if (caught instanceof ApiError && caught.code === 'ALREADY_CLAIMED') {
        setOutcome({ kind: 'taken' });
      } else if (caught instanceof ApiError && caught.code === 'SELLER_CANNOT_CLAIM') {
        setOutcome({ kind: 'seller' });
      } else {
        setOutcome({ kind: 'error', message: `Could not ${isFree ? 'claim' : 'reserve'} this item. Try again.` });
      }
    } finally {
      setSubmitting(false);
    }
  }

  // The action button disappears once the claim settles. Move focus to the
  // next step (the pickup link) or the result note so it is not lost.
  useEffect(() => {
    if (outcome.kind !== 'done' && outcome.kind !== 'taken' && outcome.kind !== 'seller') return;
    const note = noteRef.current;
    if (!note) return;
    (note.querySelector<HTMLElement>('a') ?? note).focus();
  }, [outcome]);

  let body;
  let announcement = '';
  if (outcome.kind === 'done') {
    announcement = `${isFree ? 'Claimed' : 'Reserved'}. Your pickup card is ready.`;
    body = (
      <>
        <p className="bid-panel-note-line">
          <StatusPill status={takenStatus} label={isFree ? 'Claimed by you' : 'Reserved by you'} />
        </p>
        <p>
          <strong>It's yours.</strong>{' '}
          {isFree ? 'The pickup card has the spot and time.' : 'Pay in person at pickup.'}
        </p>
        <PickupLink pickupId={outcome.pickupId} />
      </>
    );
  } else if (isSeller || outcome.kind === 'seller') {
    if (outcome.kind === 'seller') announcement = "You're the seller.";
    body = (
      <>
        {listing.status !== 'active' && (
          <p className="bid-panel-note-line">
            <StatusPill status={takenStatus} />
          </p>
        )}
        <p>
          <strong>You're the seller.</strong>{' '}
          {listing.status === 'active'
            ? `Buyers can ${isFree ? 'claim' : 'reserve'} this item here.`
            : `A buyer ${takenWord} this item.`}
        </p>
        {pickupId && <PickupLink pickupId={pickupId} />}
      </>
    );
  } else if (outcome.kind === 'taken' || listing.status !== 'active') {
    if (outcome.kind === 'taken') announcement = `Already ${takenWord}. Someone got here first.`;
    const mine = Boolean(pickupId);
    body = (
      <>
        <p className="bid-panel-note-line">
          <StatusPill
            status={listing.status === 'ended' ? 'ended' : takenStatus}
            label={mine ? `${isFree ? 'Claimed' : 'Reserved'} by you` : undefined}
          />
        </p>
        <p>
          {mine ? (
            <strong>You {takenWord} this item.</strong>
          ) : listing.status === 'ended' ? (
            <strong>No longer available.</strong>
          ) : (
            <>
              <strong>Already {takenWord}.</strong> Someone got here first.
            </>
          )}
        </p>
        {pickupId && <PickupLink pickupId={pickupId} />}
      </>
    );
  } else {
    body = (
      <>
        <Button block loading={submitting} loadingLabel={isFree ? 'Claiming…' : 'Reserving…'} onClick={handleClick}>
          {actionLabel}
        </Button>
        {outcome.kind === 'error' ? (
          <p className="field-error">{outcome.message}</p>
        ) : (
          <p className="field-hint">
            {isFree ? 'First to claim gets it.' : 'Pay in person at pickup. No online payment.'}
          </p>
        )}
      </>
    );
    if (outcome.kind === 'error') announcement = outcome.message;
  }

  return (
    <section className="bid-panel listing-page-claim" aria-labelledby={titleId}>
      <h2 id={titleId} className="visually-hidden">
        {isFree ? 'Claim' : 'Reserve'}
      </h2>
      <div className="bid-panel-summary">
        <div className="bid-panel-amount">
          <span className="bid-panel-label">{isFree ? 'Giveaway' : 'Price'}</span>
          <Price listing={listing} className="bid-panel-amount-number" />
        </div>
      </div>
      <div className="bid-panel-note" ref={noteRef} tabIndex={-1}>
        {body}
      </div>
      <p className="visually-hidden" role="status" aria-live="polite" aria-atomic="true">
        {announcement}
      </p>
    </section>
  );
}
