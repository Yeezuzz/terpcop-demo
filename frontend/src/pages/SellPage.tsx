import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import {
  draftFromPhoto,
  getCurrentPrices,
  getPriceSuggestion,
  getSavedDraft,
  listDrops,
  listListings,
  publishListing,
} from '../api/client';
import Button from '../components/Button';
import { buttonClassName } from '../components/buttonStyles';
import ItemFactsFields from '../components/sell/ItemFactsFields';
import PageHeader from '../components/PageHeader';
import { isLiveDemo } from '../api/mode';
import DetailsFields from '../components/sell/DetailsFields';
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
  DRAFT_FACT_FIELDS,
  focusFirstInvalid,
  initialValues,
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
import { useCurrentUser } from '../session';
import {
  ApiError, type Drop, type Listing, type LivePriceInput, type LivePriceQuote, type PriceSuggestionParams,
} from '../types';

type Phase = 'photo' | 'editing';

const TOTAL_STEPS = 5;

function priceInput(values: SellFormValues, identity: string, conditionConfirmed: boolean): LivePriceInput | null {
  if (!identity.trim() || !conditionConfirmed || !values.damage.trim() || !values.category || !values.title.trim()) return null;
  return {
    identity, title: values.title, category: values.category, condition: values.condition,
    wear: values.damage, brand: values.brand, size: values.size,
  };
}

function quoteKey(input: LivePriceInput, values: SellFormValues, coverId?: string) {
  return JSON.stringify([input, values.color, values.description, coverId]);
}

export default function SellPage() {
  const user = useCurrentUser();

  const [phase, setPhase] = useState<Phase>('photo');
  const gallery = useListingPhotos();
  const [draftId] = useState(() => crypto.randomUUID());
  const { preparing } = gallery;
  const cover = gallery.ready[0];
  const [confirmRedraft, setConfirmRedraft] = useState<'generate' | 'saved' | null>(null);
  const [drafting, setDrafting] = useState(false);
  const [draftError, setDraftError] = useState<string | null>(null);
  const [publishedListing, setPublishedListing] = useState<Listing | null>(null);
  const [draftSource, setDraftSource] = useState<'live' | 'saved' | null>(null);
  const [suggestedDropId, setSuggestedDropId] = useState<string | null>(null);
  const [draftSizeMissing, setDraftSizeMissing] = useState(false);
  const [draftVersion, setDraftVersion] = useState(0);
  const [conditionConfirmed, setConditionConfirmed] = useState(false);
  const [visibleWear, setVisibleWear] = useState<string | undefined>();
  const [questions, setQuestions] = useState<string[]>([]);
  const [identity, setIdentity] = useState('');
  const [liveQuote, setLiveQuote] = useState<{ key: string; data?: LivePriceQuote; error?: string } | null>(null);
  const [checkingPrices, setCheckingPrices] = useState<string | null>(null);

  const [values, setValues] = useState<SellFormValues>(initialValues);
  const [errors, setErrors] = useState<FieldErrors>({});
  const [drops, setDrops] = useState<Drop[]>([]);
  const [suggestion, setSuggestion] = useState<(SuggestionView & { key: string }) | null>(null);
  const [publishing, setPublishing] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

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
    if (draftVersion > 0) detailsHeadingRef.current?.focus();
  }, [draftVersion]);

  // ---- price suggestion ----
  const needsPrice = phase === 'editing' && !isLiveDemo;
  const suggestionParams = useMemo<PriceSuggestionParams | null>(
    () =>
      needsPrice && values.category
        ? {
            category: values.category,
            dropId: values.dropId || null,
            size: values.size || null,
          }
        : null,
    [needsPrice, values.category, values.dropId, values.size],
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

  // Until the seller types a price, the field shows the latest suggestion.
  const suggestedAmount = suggestion?.key === suggestionKey ? suggestion.data?.amount ?? null : null;
  const priceText = values.priceTouched
    ? values.price
    : suggestedAmount !== null
      ? String(suggestedAmount)
      : '';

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
    if (changed.includes('mode') || changed.includes('durationMinutes')) {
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
    if (suggestedAmount === null) return;
    updateValues({ price: String(suggestedAmount), priceTouched: false });
  }

  const quoteInput = priceInput(values, identity, conditionConfirmed);
  const currentQuoteKey = quoteInput ? quoteKey(quoteInput, values, cover?.id) : null;
  const quote = liveQuote?.key === currentQuoteKey ? liveQuote : null;

  async function refreshCurrentPrices(input: LivePriceInput, key: string) {
    priceRequest.current?.abort();
    const request = new AbortController();
    priceRequest.current = request;
    setCheckingPrices(key);
    setLiveQuote(null);
    try {
      const data = await getCurrentPrices(input, request.signal);
      if (!request.signal.aborted) setLiveQuote({ key, data });
    } catch (error) {
      if (!request.signal.aborted) setLiveQuote({
        key, error: error instanceof Error ? error.message : 'Could not check current prices. Try again.',
      });
    } finally {
      if (priceRequest.current === request && !request.signal.aborted) setCheckingPrices(null);
    }
  }

  function coverWillChange() {
    const priorDraftFacts = draftedFacts.current;
    draftedFacts.current = new Set();
    setValues((current) => withoutDraftFacts(current, priorDraftFacts));
    setIdentity('');
    draftRequest.current?.abort();
    priceRequest.current?.abort();
    setDrafting(false);
    setCheckingPrices(null);
    setConfirmRedraft(null);
    setDraftError(null);
    setQuestions([]);
    setVisibleWear(undefined);
  }

  // ---- photo and draft ----
  async function startDraft(choice: 'generate' | 'saved') {
    if (!cover || drafting || preparing) return;
    const found = validate(values, priceText);
    const factErrors: FieldErrors = {
      damage: !isLiveDemo ? found.damage : undefined,
      yearsOwned: found.yearsOwned,
      originalPrice: found.originalPrice,
    };
    if (Object.values(factErrors).some(Boolean)) {
      setErrors(factErrors);
      requestAnimationFrame(() => focusFirstInvalid(factErrors));
      return;
    }
    const request = new AbortController();
    draftRequest.current = request;
    setDrafting(true);
    setDraftError(null);
    setConfirmRedraft(null);
    try {
      const sellerValues = withoutDraftFacts(values, draftedFacts.current);
      const draft = choice === 'saved' ? getSavedDraft() : await draftFromPhoto(cover.file, cover.url, {
        condition: conditionConfirmed ? values.condition : null,
        wear: values.damage, brand: sellerValues.brand, color: sellerValues.color, size: sellerValues.size,
        yearsOwned: values.yearsOwned, originalPrice: values.originalPrice,
      }, request.signal);
      if (request.signal.aborted) return;
      const next = applyDraft(sellerValues, draft);
      draftedFacts.current = new Set(DRAFT_FACT_FIELDS.filter((field) => !sellerValues[field] && next[field]));
      setValues(next);
      setDraftSource(draft.source);
      const exactItem = draft.pricingIdentity ?? '';
      setIdentity(exactItem);
      setVisibleWear(draft.visibleWear);
      setQuestions(draft.questions ?? []);
      setSuggestedDropId(draft.suggestedDropId);
      setDraftSizeMissing(draft.size === null);
      setErrors({});
      setFormError(null);
      setPhase('editing');
      setDraftVersion((version) => version + 1);
      const input = priceInput(next, exactItem, conditionConfirmed);
      if (isLiveDemo && input) void refreshCurrentPrices(input, quoteKey(input, next, cover.id));
    } catch (error) {
      if (!request.signal.aborted) setDraftError(error instanceof Error ? error.message : 'Could not generate a draft. Try again or enter the details yourself.');
    } finally {
      if (draftRequest.current === request && !request.signal.aborted) setDrafting(false);
    }
  }

  function startManualEntry() {
    setPhase('editing');
    setDraftError(null);
    setDraftVersion((version) => version + 1);
  }

  // ---- publish ----
  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (phase !== 'editing' || publishing || drafting || preparing) return;

    const found = validate(values, priceText);
    if (!cover) found.photos = 'Add a photo.';
    if (Object.keys(found).length > 0) {
      setErrors(found);
      const count = Object.keys(found).length;
      setFormError(`${count} ${count === 1 ? 'field needs' : 'fields need'} attention above.`);
      requestAnimationFrame(() => focusFirstInvalid(found));
      return;
    }

    setPublishing(true);
    setFormError(null);
    try {
      const listing = await publishListing(toPublishInput(values, priceText, gallery.ready.map((photo) => photo.url)), draftId);
      setPublishedListing(listing);
      setPublishing(false);
      requestAnimationFrame(() => document.getElementById('sell-success')?.focus());
    } catch (error) {
      setPublishing(false);
      if (error instanceof ApiError && error.code === 'VALIDATION_ERROR' && error.details.fields) {
        const serverErrors = error.details.fields as FieldErrors;
        setErrors(serverErrors);
        setFormError(error.message);
        requestAnimationFrame(() => focusFirstInvalid(serverErrors));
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

  if (publishedListing) {
    return (
      <div className="container">
        <PageHeader title="Your listing is published" />
        <section className="sell-step" role="status">
          <h2 id="sell-success" tabIndex={-1}>{publishedListing.title}</h2>
          <p>Your item is ready for buyers to find.</p>
          <div className="sell-draft-actions">
            <Link className={buttonClassName('primary')} to={`/listings/${publishedListing.id}`}>View listing</Link>
            <Link className={buttonClassName('secondary')} to="/">Browse marketplace</Link>
          </div>
        </section>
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

      <form className="sell-flow" noValidate onSubmit={handleSubmit} aria-busy={busy || undefined}>
        <fieldset className="sell-flow__fieldset" disabled={publishing}>
          <legend className="visually-hidden">Create a seller listing</legend>
          <SellStep
            step={1}
            total={TOTAL_STEPS}
            title="Photos and item details"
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
              setConfirmRedraft(null);
              setDraftError(null);
            }} />
            <fieldset className="sell-flow__fieldset" disabled={drafting}>
              <legend className="visually-hidden">Item facts</legend>
              <ItemFactsFields values={values} errors={errors} onChange={updateValues}
                conditionConfirmed={conditionConfirmed} onConditionConfirmed={isLiveDemo ? setConditionConfirmed : undefined}
                visibleWear={visibleWear} onVisibleWear={visibleWear !== undefined ? setVisibleWear : undefined} />
            </fieldset>
            <p className="field-hint">
              {isLiveDemo ? 'Generate listing sends only the cover and item facts to Gemini for an editable draft.'
                : 'Generate listing uses the mock draft.'}
            </p>
            <div className="sell-draft-actions">
              <Button variant="secondary" disabled={!cover || busy} onClick={() => {
                if (phase === 'editing') setConfirmRedraft('generate');
                else void startDraft('generate');
              }}>Generate listing</Button>
              {isLiveDemo && <Button variant="secondary" disabled={!cover || busy} onClick={() => {
                if (phase === 'editing') setConfirmRedraft('saved');
                else void startDraft('saved');
              }}>Use saved example</Button>}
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
                  <Button variant="secondary" disabled={busy} onClick={() => void startDraft(confirmRedraft)}>Replace draft</Button>
                  <Button variant="secondary" onClick={() => setConfirmRedraft(null)}>Keep my edits</Button>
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
          </SellStep>

          {phase === 'editing' && (
            <fieldset className="sell-flow__fieldset" disabled={drafting}>
              <legend className="visually-hidden">Edit listing</legend>
              <SellStep
                step={2}
                total={TOTAL_STEPS}
                title="Check the details"
                headingRef={detailsHeadingRef}
              >
                <DetailsFields
                  values={values}
                  errors={errors}
                  drops={drops}
                  suggestedDropId={suggestedDropId}
                  draftSource={draftSource}
                  draftSizeMissing={draftSizeMissing}
                  onChange={updateValues}
                />
                {questions.length > 0 && <ul>{questions.map((question, index) => <li key={index}>{question}</li>)}</ul>}
              </SellStep>

              <SellStep step={3} total={TOTAL_STEPS} title="Choose how to sell">
                <PriceFields
                  values={values}
                  errors={errors}
                  priceText={priceText}
                  suggestion={suggestion?.key === suggestionKey ? suggestion : null}
                  suggestionLoading={suggestionLoading}
                  showSuggestion={!isLiveDemo}
                  onChange={updateValues}
                  onPriceInput={handlePriceInput}
                  onUseSuggested={handleUseSuggested}
                />
                {isLiveDemo && <LivePricing identity={identity} onIdentity={setIdentity}
                  ready={quoteInput !== null} busy={checkingPrices !== null && checkingPrices === currentQuoteKey}
                  stale={liveQuote !== null && quote === null} quote={quote?.data ?? null} error={quote?.error ?? null}
                  fixedPrice={values.mode === 'fixed'} onUse={(amount) => handlePriceInput(String(amount))}
                  onRefresh={() => {
                    if (quoteInput && currentQuoteKey) void refreshCurrentPrices(quoteInput, currentQuoteKey);
                  }} />}
              </SellStep>

              <SellStep step={4} total={TOTAL_STEPS} title="Set pickup">
                <PickupFields values={values} errors={errors} onChange={updateValues} />
              </SellStep>

            </fieldset>
          )}
        </fieldset>
        <ListingPreview values={values} priceText={priceText} gallery={gallery} />
        {phase === 'editing' && (
          <SellStep step={5} total={TOTAL_STEPS} title="Review and publish">
            <ReviewPanel values={values} priceText={priceText} drops={drops}
              sellerName={user.name} publishing={publishing} disabled={busy} formError={formError} />
          </SellStep>
        )}
      </form>
    </div>
  );
}
