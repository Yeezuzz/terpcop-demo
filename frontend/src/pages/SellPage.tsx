import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import {
  draftFromPhoto,
  getCurrentPrices,
  getPriceSuggestion,
  listDrops,
  listListings,
  publishListing,
} from '../api/client';
import Button from '../components/Button';
import { buttonClassName } from '../components/buttonStyles';
import SellField from '../components/sell/SellField';
import ItemFactsFields from '../components/sell/ItemFactsFields';
import PageHeader from '../components/PageHeader';
import { isLiveDemo } from '../api/mode';
import DetailsFields from '../components/sell/DetailsFields';
import ListingCardBody from '../components/ListingCardBody';
import SellerShelf from '../components/sell/SellerShelf';
import { resaleSuggestion } from '../components/sell/resaleSuggestion';
import { capitalize, formatMoney } from '../format';
import { eligibleRetailOffer } from '../retailComparison';
import ListingPreview from '../components/sell/ListingPreview';
import LivePricing from '../components/sell/LivePricing';
import { useListingPhotos } from '../components/sell/useListingPhotos';
import PhotoPicker from '../components/sell/PhotoPicker';
import PickupFields from '../components/sell/PickupFields';
import PriceFields, { type SuggestionView } from '../components/sell/PriceFields';
import ReviewPanel from '../components/sell/ReviewPanel';
import SellStep from '../components/sell/SellStep';
import {
  applyDraft,
  AUCTION_UNITS,
  DRAFT_FACT_FIELDS,
  FIELD_ORDER,
  fieldId,
  focusFirstInvalid,
  parsePrice,
  initialValues,
  listingDescription,
  toPublishInput,
  sizeRequired,
  validate,
  withoutDraftFacts,
  type DraftFactField,
  type FieldErrors,
  type FieldName,
  type SellFormValues,
} from '../components/sell/sellForm';
import '../components/sell/sell.css';
import { getPublicProfile, useCurrentUser } from '../session';
import {
  ApiError, type Drop, type Listing, type ListingDraft, type LivePriceInput, type LivePriceQuote, type PriceSuggestionParams,
} from '../types';

type Phase = 'photo' | 'editing';

const TOTAL_STEPS = 5;

function priceInput(values: SellFormValues, identity: string): LivePriceInput | null {
  if (!identity.trim() || !values.category || !values.title.trim()) return null;
  return {
    identity, title: values.title, category: values.category, condition: values.condition,
    wear: values.damage, brand: values.brand, size: values.size, color: values.color,
  };
}

function draftItemKey(values: SellFormValues, identity: string, coverId?: string) {
  return JSON.stringify([coverId, identity, values.title, values.category, values.brand]);
}

function quoteKey(input: LivePriceInput, values: SellFormValues, coverId?: string) {
  return JSON.stringify([draftItemKey(values, input.identity, coverId), values.color, values.description]);
}

function comparisonKey(values: SellFormValues, identity: string, coverId?: string) {
  return JSON.stringify([draftItemKey(values, identity, coverId), listingDescription(values), values.size]);
}

export default function SellPage() {
  const user = useCurrentUser();

  const [phase, setPhase] = useState<Phase>('photo');
  const [activeStep, setActiveStep] = useState(1);
  const gallery = useListingPhotos();
  const [draftId] = useState(() => crypto.randomUUID());
  const { preparing } = gallery;
  const cover = gallery.ready[0];
  const [confirmRedraft, setConfirmRedraft] = useState(false);
  const [drafting, setDrafting] = useState(false);
  const [draftError, setDraftError] = useState<string | null>(null);
  const [publishedListing, setPublishedListing] = useState<Listing | null>(null);
  const [draftSource, setDraftSource] = useState<'live' | 'saved' | null>(null);
  const [suggestedDropId, setSuggestedDropId] = useState<string | null>(null);
  const [draftSize, setDraftSize] = useState<string | null>(null);
  const [draftVersion, setDraftVersion] = useState(0);
  const [assessmentChange, setAssessmentChange] = useState('');
  const [identity, setIdentity] = useState('');
  const [draftEstimate, setDraftEstimate] = useState<{
    key: string;
    estimate: NonNullable<ListingDraft['priceEstimate']>;
  } | null>(null);
  const [liveQuote, setLiveQuote] = useState<{ key: string; comparisonKey: string; data: LivePriceQuote } | null>(null);

  const [values, setValues] = useState<SellFormValues>(initialValues);
  const [errors, setErrors] = useState<FieldErrors>({});
  const [drops, setDrops] = useState<Drop[]>([]);
  const [suggestion, setSuggestion] = useState<(SuggestionView & { key: string }) | null>(null);
  const [publishing, setPublishing] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  // Regeneration starts with what the seller supplied, before Gemini added its observations.
  const sellerAssessment = useRef({ condition: values.condition, damage: values.damage });
  const draftedFacts = useRef(new Set<DraftFactField>());
  const draftRequest = useRef<AbortController | null>(null);
  const priceRequest = useRef<AbortController | null>(null);
  const detailsHeadingRef = useRef<HTMLHeadingElement>(null);

  useEffect(() => () => {
    draftRequest.current?.abort();
    priceRequest.current?.abort();
  }, []);

  useEffect(() => {
    let active = true;
    listDrops()
      .then((result) => {
        if (active) setDrops(result);
      })
      .catch(() => {
        // The drop select still offers "Not from a drop".
      });
    return () => {
      active = false;
    };
  }, []);

  // After a draft lands, move focus to the details so keyboard and screen
  // reader users continue from there.
  useEffect(() => {
    if (draftVersion > 0 && !document.activeElement?.closest('.sell-preview')) {
      detailsHeadingRef.current?.focus();
    }
  }, [draftVersion]);

  // ---- price suggestion ----
  const needsPrice = phase === 'editing' && !isLiveDemo;
  const comparableSize = draftSource ? draftSize : values.size;
  const suggestionParams = useMemo<PriceSuggestionParams | null>(
    () =>
      needsPrice && values.category
        ? {
            category: values.category,
            dropId: values.dropId || null,
            size: comparableSize || null,
          }
        : null,
    [needsPrice, values.category, values.dropId, comparableSize],
  );
  const suggestionKey = suggestionParams ? JSON.stringify(suggestionParams) : null;
  const suggestionLoading = suggestionKey !== null && suggestion?.key !== suggestionKey;

  useEffect(() => {
    if (!suggestionParams || !suggestionKey) return;
    let active = true;
    (async () => {
      try {
        const data = await getPriceSuggestion(suggestionParams);
        let samples: SuggestionView['samples'] = [];
        if (data.sampleListingIds.length > 0) {
          const all = await listListings({ includeInactive: true });
          const ids = new Set(data.sampleListingIds);
          samples = all.filter((item) => ids.has(item.listing.id));
        }
        if (active) setSuggestion({ key: suggestionKey, data, samples, failed: false });
      } catch {
        if (active) setSuggestion({ key: suggestionKey, data: null, samples: [], failed: true });
      }
    })();
    return () => {
      active = false;
    };
  }, [suggestionParams, suggestionKey]);

  const quoteInput = priceInput(values, identity);
  const currentQuoteKey = quoteInput ? quoteKey(quoteInput, values, cover?.id) : null;
  const quote = liveQuote?.key === currentQuoteKey ? liveQuote : null;
  const comparison = quote?.comparisonKey === comparisonKey(values, identity, cover?.id) ? quote?.data.comparison : undefined;

  const estimate = draftEstimate?.key === draftItemKey(values, identity, cover?.id)
    ? draftEstimate.estimate : null;
  const verifiedRetail = quote?.data?.retailUsd ?? null;
  const retail = verifiedRetail ?? estimate?.retailUsd;
  const liveAmount = retail != null ? resaleSuggestion(retail, values.condition, values.damage) : null;

  // Until the seller types a price, the field shows the latest suggestion.
  const suggestedAmount = suggestion?.key === suggestionKey ? suggestion.data?.amount ?? null : null;
  const autoAmount = isLiveDemo ? liveAmount : suggestedAmount;
  const priceText = values.priceTouched
    ? values.price
    : autoAmount !== null
      ? String(autoAmount)
      : '';

  let priceHint: string | undefined;
  if (isLiveDemo) {
    if (retail != null) {
      const basis = verifiedRetail !== null
        ? `Based on a verified new retail price of ${formatMoney(retail)}.`
        : `Based on Gemini’s estimated new retail price of ${formatMoney(retail)}.`;
      priceHint = `${basis} Gemini looks up the current retail price for this model, size, or ISBN. The suggested price uses your reviewed condition and known damage. You can edit this amount.`;
    } else if (draftSource === 'live') {
      priceHint = 'Enter an amount if a retail estimate is unavailable.';
    }
  }

  // ---- edits ----
  function clearErrors(names: FieldName[]) {
    setErrors((current) => {
      if (!names.some((name) => current[name])) return current;
      const next = { ...current };
      for (const name of names) delete next[name];
      return next;
    });
  }

  function updateValues(patch: Partial<SellFormValues>) {
    if (patch.size !== undefined && patch.size !== values.size && liveAmount !== null) {
      // Keep the displayed baseline if an offer lookup for the original size is still pending.
      priceRequest.current?.abort();
    }
    if (patch.condition !== undefined) sellerAssessment.current.condition = patch.condition;
    if (patch.damage !== undefined) sellerAssessment.current.damage = patch.damage;
    if (patch.condition !== undefined || patch.damage !== undefined) setAssessmentChange('');
    for (const field of DRAFT_FACT_FIELDS) {
      if (patch[field] !== undefined) draftedFacts.current.delete(field);
    }
    setValues((current) => {
      const next = { ...current, ...patch };
      if (patch.category && !sizeRequired(patch.category)) next.size = '';
      return next;
    });
    const changed = Object.keys(patch) as FieldName[];
    // Times and mode affect the pickup-window checks too.
    if (changed.includes('mode') || AUCTION_UNITS.some(({ field }) => changed.includes(field))) {
      changed.push('price', 'pickupWindowStart');
    }
    if (changed.includes('pickupWindowStart')) changed.push('pickupWindowEnd');
    if (changed.includes('pickupWindowEnd')) changed.push('pickupWindowStart');
    if (changed.includes('category')) changed.push('size');
    clearErrors(changed);
    setFormError(null);
  }

  function handlePriceInput(text: string) {
    updateValues({ price: text, priceTouched: true });
  }

  function handleUseSuggested() {
    updateValues({ price: '', priceTouched: false });
  }

  async function refreshCurrentPrices(input: LivePriceInput, generated: SellFormValues, photo: NonNullable<typeof cover>) {
    priceRequest.current?.abort();
    const request = new AbortController();
    priceRequest.current = request;
    try {
      const description = listingDescription(generated);
      const image = await (await fetch(photo.url, { signal: request.signal })).arrayBuffer();
      const digest = await crypto.subtle.digest('SHA-256', image);
      const coverSha = Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, '0')).join('');
      const draft = description.length <= 5000 ? { draft_id: draftId, cover_sha256: coverSha, description } : undefined;
      const data = await getCurrentPrices({ ...input, draft }, request.signal);
      if (!request.signal.aborted) setLiveQuote({
        key: quoteKey(input, generated, photo.id), comparisonKey: comparisonKey(generated, input.identity, photo.id), data,
      });
    } catch {
      // The optional lookup can fail. Keep the photo estimate and any seller-entered amount.
    }
  }

  function coverWillChange() {
    const priorDraftFacts = draftedFacts.current;
    draftedFacts.current = new Set();
    const condition = sellerAssessment.current.condition;
    sellerAssessment.current = { condition, damage: '' };
    setValues((current) => ({ ...withoutDraftFacts(current, priorDraftFacts), condition, damage: '' }));
    setAssessmentChange('');
    setDraftSource(null);
    setIdentity('');
    setDraftEstimate(null);
    setLiveQuote(null);
    draftRequest.current?.abort();
    priceRequest.current?.abort();
    setDrafting(false);
    setConfirmRedraft(false);
    setDraftError(null);
  }

  function openStep(step: number) {
    setActiveStep(step);
    requestAnimationFrame(() => document.getElementById(`sell-step-${step}-heading`)?.focus());
  }

  function revealInvalid(found: FieldErrors) {
    const first = FIELD_ORDER.find((field) => found[field]);
    const section = first && document.getElementById(fieldId(first))?.closest<HTMLElement>('[data-step]');
    if (section) setActiveStep(Number(section.dataset.step));
    requestAnimationFrame(() => focusFirstInvalid(found));
  }

  // ---- photo and draft ----
  async function startDraft() {
    if (!cover || drafting || preparing) return;
    const found = validate(values, priceText);
    const factErrors: FieldErrors = {
      damage: !isLiveDemo ? found.damage : undefined,
      yearsOwned: found.yearsOwned,
    };
    if (Object.values(factErrors).some(Boolean)) {
      setErrors(factErrors);
      revealInvalid(factErrors);
      return;
    }
    const request = new AbortController();
    draftRequest.current = request;
    setDrafting(true);
    setDraftError(null);
    setConfirmRedraft(false);
    try {
      const sellerValues = { ...withoutDraftFacts(values, draftedFacts.current), ...sellerAssessment.current };
      const draft = await draftFromPhoto(cover.file, cover.url, {
        condition: sellerValues.condition,
        wear: sellerValues.damage, brand: sellerValues.brand, color: sellerValues.color, size: sellerValues.size,
        yearsOwned: values.yearsOwned,
      }, request.signal);
      if (request.signal.aborted) return;
      const next = applyDraft(sellerValues, draft);
      draftedFacts.current = new Set(DRAFT_FACT_FIELDS.filter((field) => !sellerValues[field] && next[field]));
      setValues(next);
      setDraftSource(draft.source);
      const exactItem = draft.pricingIdentity ?? '';
      priceRequest.current?.abort();
      setLiveQuote(null);
      setDraftEstimate(draft.priceEstimate
        ? { key: draftItemKey(next, exactItem, cover.id), estimate: draft.priceEstimate }
        : null);
      setIdentity(exactItem);
      const changes = [];
      if (next.condition !== sellerValues.condition) {
        changes.push(`Condition changed from ${capitalize(sellerValues.condition)} to ${capitalize(next.condition)}.`);
      }
      if (next.damage !== sellerValues.damage) changes.push('Known damage now includes wear visible in the cover photo.');
      setAssessmentChange(changes.join(' '));
      setSuggestedDropId(draft.suggestedDropId);
      setDraftSize(next.size || null);
      setErrors({});
      setFormError(null);
      setPhase('editing');
      setActiveStep(2);
      setDraftVersion((version) => version + 1);
      const input = priceInput(next, exactItem);
      if (isLiveDemo && input) void refreshCurrentPrices(input, next, cover);
    } catch (error) {
      if (!request.signal.aborted) setDraftError(error instanceof Error ? error.message : 'Could not generate a draft. Try again or enter the details yourself.');
    } finally {
      if (draftRequest.current === request && !request.signal.aborted) setDrafting(false);
    }
  }

  function startManualEntry() {
    setPhase('editing');
    setActiveStep(2);
    setDraftError(null);
    setDraftVersion((version) => version + 1);
  }

  // ---- publish ----
  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (phase !== 'editing' || activeStep !== 5 || publishing || drafting || preparing) return;

    const found = validate(values, priceText);
    if (!cover) found.photos = 'Add a photo.';
    if (Object.keys(found).length > 0) {
      setErrors(found);
      const count = Object.keys(found).length;
      setFormError(`${count} ${count === 1 ? 'field needs' : 'fields need'} attention above.`);
      revealInvalid(found);
      return;
    }

    setPublishing(true);
    setFormError(null);
    try {
      const input = toPublishInput(values, priceText, gallery.ready.map((photo) => photo.url));
      const withRetail = eligibleRetailOffer(input.mode, input.price, comparison?.offer);
      const listing = await publishListing({ ...input, retailComparisonToken: withRetail ? comparison?.token : undefined }, draftId);
      setPublishedListing(listing);
      setPublishing(false);
      requestAnimationFrame(() => document.getElementById('sell-success')?.focus());
    } catch (error) {
      setPublishing(false);
      if (error instanceof ApiError && error.code === 'VALIDATION_ERROR' && error.details.fields) {
        const serverErrors = error.details.fields as FieldErrors;
        setErrors(serverErrors);
        setFormError(error.message);
        revealInvalid(serverErrors);
        return;
      }
      setFormError(
        error instanceof Error && error.message
          ? `Could not publish: ${error.message}`
          : 'Could not publish. Try again.',
      );
    }
  }

  const busy = preparing || drafting;
  const amount = parsePrice(priceText);
  const photoSummary = `${gallery.ready.length} ${gallery.ready.length === 1 ? 'photo' : 'photos'} · ${values.condition}`;
  const pricingSummary = [values.mode === 'fixed' ? 'Fixed price' : 'Auction', amount === null ? 'Set a price' : formatMoney(amount)].join(' · ');
  function stepControls(step: number, summary: string) {
    return { active: activeStep === step, summary, onOpen: () => openStep(step),
      onContinue: phase === 'editing' && step < TOTAL_STEPS ? () => openStep(step + 1) : undefined };
  }

  if (publishedListing) {
    return (
      <div className="container sell-success">
        <div className="sell-success__message">
          <h1 id="sell-success" tabIndex={-1}>Your listing is published</h1>
          <div className="sell-draft-actions">
            <Link className={buttonClassName('primary')} to={`/listings/${publishedListing.id}`}>View listing</Link>
            <Link className={buttonClassName('ghost')} to="/">Browse marketplace</Link>
          </div>
        </div>
        <div className="sell-success__shelf">
          <article className="listing-card"><ListingCardBody listing={publishedListing} startingBid={publishedListing.mode === 'auction'} /></article>
          <SellerShelf />
        </div>
      </div>
    );
  }

  return (
    <div className="container sell-workspace">
      <PageHeader
        title="Sell an item"
        description={phase === 'photo' ? 'Start with a photo. Generate a draft or enter the details yourself.' : 'Review your details, set a price and choose a campus pickup spot.'}
        actions={cover && <a href="#sell-preview-title" className="preview-link">Go to preview ↓</a>}
      />

      {formError && activeStep !== 5 && <p className="sell-form-error" role="alert">{formError}</p>}
      <form className={`sell-flow${!cover ? ' sell-flow--empty' : ''}`} noValidate onSubmit={handleSubmit} aria-busy={busy || undefined}>
        <fieldset className="sell-flow__fieldset" disabled={publishing}>
          <legend className="visually-hidden">Create a seller listing</legend>
          <SellStep
            step={1}
            total={TOTAL_STEPS}
            title="Photos and item details"
            {...stepControls(1, photoSummary)}
          >
            <PhotoPicker gallery={{
              ...gallery,
              remove(id) {
                if (id === cover?.id) coverWillChange();
                gallery.remove(id);
              },
              move(id, target) {
                if (id !== target && (id === cover?.id || target === cover?.id)) coverWillChange();
                gallery.move(id, target);
              },
            }} error={errors.photos} disabled={publishing} onAdd={(files) => {
              gallery.add(files);
              clearErrors(['photos']);
              setConfirmRedraft(false);
              setDraftError(null);
            }} />
            <div className="sell-facts-panel">
              <fieldset className="sell-flow__fieldset" disabled={drafting}>
                <legend className="visually-hidden">Item facts</legend>
                {activeStep === 1 && <ItemFactsFields values={values} errors={errors} onChange={updateValues} />}
                <SellField name="yearsOwned" label="Years owned (optional)" error={errors.yearsOwned}>
                  {(control) => (
                    <input
                      {...control}
                      className="input"
                      type="text"
                      inputMode="decimal"
                      value={values.yearsOwned}
                      maxLength={6}
                      onChange={(event) => updateValues({ yearsOwned: event.target.value })}
                    />
                  )}
                </SellField>
              </fieldset>
              {!isLiveDemo && <p className="field-hint">Generate listing uses the mock draft.</p>}
              <div className="sell-draft-actions">
                <Button variant="primary" disabled={!cover || busy} onClick={() => {
                  if (phase === 'editing') setConfirmRedraft(true);
                  else void startDraft();
                }}>Generate listing</Button>
                {phase === 'photo' && (
                  <Button variant="secondary" disabled={!cover || busy} onClick={startManualEntry}>
                    Enter details myself
                  </Button>
                )}
              </div>
              {confirmRedraft && (
                <div className="sell-notice sell-status" role="group" aria-label="Replace listing draft">
                  <p>This replaces the title, description, category, and suggested item details. Your price and pickup choices stay.</p>
                  <div className="sell-draft-actions">
                    <Button variant="secondary" disabled={busy} onClick={() => void startDraft()}>Replace draft</Button>
                    <Button variant="secondary" onClick={() => setConfirmRedraft(false)}>Keep my edits</Button>
                  </div>
                </div>
              )}
              {draftError && <p className="field-error" role="alert">{draftError}</p>}
              <div className="sell-status" role="status" aria-live="polite">
                {preparing && !drafting && <p className="muted">Preparing photos…</p>}
                {drafting && (
                  <div className="sell-drafting">
                    <span className="sell-drafting__spinner" aria-hidden="true" />
                    <p>
                      <strong>Drafting your listing</strong>
                      <span className="muted"> This takes a moment.</span>
                    </p>
                  </div>
                )}
              </div>
              {drafting && (
                <div className="sell-skeleton" aria-hidden="true">
                  <span className="sell-skeleton__line sell-skeleton__line--wide" />
                  <span className="sell-skeleton__line" />
                  <span className="sell-skeleton__line sell-skeleton__line--short" />
                </div>
              )}
            </div>
          </SellStep>

          {phase === 'editing' && (
            <fieldset className="sell-flow__fieldset" disabled={drafting}>
              <legend className="visually-hidden">Edit listing</legend>
              <SellStep
                step={2}
                total={TOTAL_STEPS}
                title="Check the details"
                {...stepControls(2, values.title.trim() || 'Add a title and category')}
                headingRef={detailsHeadingRef}
              >
                <DetailsFields
                  values={values}
                  errors={errors}
                  drops={drops}
                  suggestedDropId={suggestedDropId}
                  draftSource={draftSource}
                  draftSizeMissing={draftSource !== null && draftSize === null}
                  showItemFacts={activeStep !== 1}
                  assessmentChange={assessmentChange}
                  onChange={updateValues}
                />
              </SellStep>

              <SellStep step={3} total={TOTAL_STEPS} title="Choose how to sell" {...stepControls(3, pricingSummary)}>
                <PriceFields
                  values={values}
                  errors={errors}
                  priceText={priceText}
                  priceHint={priceHint}
                  suggestedAmount={autoAmount}
                  suggestion={suggestion?.key === suggestionKey ? suggestion : null}
                  suggestionLoading={suggestionLoading}
                  showSuggestion={!isLiveDemo}
                  onChange={updateValues}
                  onPriceInput={handlePriceInput}
                  onUseSuggested={handleUseSuggested}
                />
                {isLiveDemo && quote && <LivePricing quote={quote.data}
                  amount={verifiedRetail !== null ? liveAmount : null} />}
              </SellStep>

              <SellStep step={4} total={TOTAL_STEPS} title="Set pickup" {...stepControls(4, values.pickupLocation || 'Choose a campus spot')}>
                <PickupFields values={values} errors={errors} onChange={updateValues} />
              </SellStep>

            </fieldset>
          )}
        </fieldset>
        {cover && <ListingPreview values={values} priceText={priceText} gallery={gallery} retailOffer={comparison?.offer}
          sellerName={getPublicProfile(user.id).name} drop={drops.find((drop) => drop.id === values.dropId)} />}
        {phase === 'editing' && (
          <SellStep step={5} total={TOTAL_STEPS} title="Review and publish" {...stepControls(5, 'Check the listing before publishing')}>
            <ReviewPanel values={values} priceText={priceText} drops={drops}
              sellerName={user.name} publishing={publishing} disabled={busy} formError={formError} />
          </SellStep>
        )}
      </form>
    </div>
  );
}
