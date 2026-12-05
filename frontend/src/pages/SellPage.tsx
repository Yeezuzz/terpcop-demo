import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  draftFromPhoto,
  getPriceSuggestion,
  listDrops,
  listListings,
  preparePhoto,
  publishListing,
} from '../api/client';
import PageHeader from '../components/PageHeader';
import { isLiveDemo } from '../api/mode';
import DetailsFields from '../components/sell/DetailsFields';
import PhotoPicker from '../components/sell/PhotoPicker';
import PickupFields from '../components/sell/PickupFields';
import PriceFields, { type SuggestionView } from '../components/sell/PriceFields';
import ReviewPanel from '../components/sell/ReviewPanel';
import SellStep from '../components/sell/SellStep';
import {
  applyDraft,
  focusFirstInvalid,
  initialValues,
  toPublishInput,
  validate,
  type FieldErrors,
  type FieldName,
  type SellFormValues,
} from '../components/sell/sellForm';
import '../components/sell/sell.css';
import { useCurrentUser } from '../session';
import { ApiError, type Drop, type PriceSuggestionParams } from '../types';

type Phase = 'photo' | 'drafting' | 'editing';

const TOTAL_STEPS = 5;

export default function SellPage() {
  const navigate = useNavigate();
  const user = useCurrentUser();

  const [phase, setPhase] = useState<Phase>('photo');
  const [photo, setPhoto] = useState<{ url: string; name: string; file: File } | null>(null);
  const [draftedFile, setDraftedFile] = useState<File | null>(null);
  const [photoError, setPhotoError] = useState<string | null>(null);
  const [preparing, setPreparing] = useState(false);
  const [draftSource, setDraftSource] = useState<'live' | 'saved' | null>(null);
  const [suggestedDropId, setSuggestedDropId] = useState<string | null>(null);
  const [draftSizeMissing, setDraftSizeMissing] = useState(false);
  const [draftVersion, setDraftVersion] = useState(0);

  const [values, setValues] = useState<SellFormValues>(initialValues);
  const [errors, setErrors] = useState<FieldErrors>({});
  const [drops, setDrops] = useState<Drop[]>([]);
  const [suggestion, setSuggestion] = useState<(SuggestionView & { key: string }) | null>(null);
  const [publishing, setPublishing] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const draftRequest = useRef(0);
  const detailsHeadingRef = useRef<HTMLHeadingElement>(null);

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
  const needsPrice = phase === 'editing' && values.mode !== 'free';
  const suggestionParams = useMemo<PriceSuggestionParams | null>(
    () =>
      needsPrice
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
  const suggestedAmount = suggestion?.data?.amount ?? null;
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
    setValues((current) => ({ ...current, ...patch }));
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

  // ---- photo and draft ----
  async function startDraft(file: File) {
    const request = ++draftRequest.current;
    setPhase((current) => (current === 'editing' ? current : 'drafting'));
    setDraftedFile(file);
    const draft = await draftFromPhoto(file);
    if (request !== draftRequest.current) return;
    setValues((current) => applyDraft(current, draft));
    setDraftSource(draft.source);
    setSuggestedDropId(draft.suggestedDropId);
    setDraftSizeMissing(draft.size === null);
    setErrors({});
    setFormError(null);
    setPhase('editing');
    setDraftVersion((version) => version + 1);
  }

  async function handleFile(file: File) {
    if (file.type && !file.type.startsWith('image/')) {
      setPhotoError(`"${file.name}" is not an image. Choose a JPG, PNG, or WebP photo.`);
      return;
    }
    setPhotoError(null);
    setPreparing(true);
    try {
      const url = await preparePhoto(file);
      setPhoto({ url, name: file.name, file });
      clearErrors(['photos']);
      if (phase === 'photo') await startDraft(file);
    } catch (error) {
      setPhotoError(
        error instanceof Error && error.message
          ? `${error.message} Choose a JPG, PNG, or WebP photo.`
          : 'We could not read that photo. Choose a JPG, PNG, or WebP photo.',
      );
    } finally {
      setPreparing(false);
    }
  }

  async function handleRedraft() {
    if (!photo) return;
    setPreparing(true);
    try {
      await startDraft(photo.file);
    } finally {
      setPreparing(false);
    }
  }

  // ---- publish ----
  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (phase !== 'editing' || publishing) return;

    const found = validate(values, priceText);
    if (!photo) found.photos = 'Add a photo.';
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
      const listing = await publishListing(toPublishInput(values, priceText, photo?.url ?? null));
      navigate(`/listings/${listing.id}`);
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

  const drafting = phase === 'drafting';
  const busy = preparing || drafting;
  const canRedraft =
    phase === 'editing' && photo !== null && draftedFile !== null && photo.file !== draftedFile;

  return (
    <div className="container">
      <PageHeader
        eyebrow="Sell"
        title="Sell an item"
        description={isLiveDemo
          ? 'Review a saved draft, set the price and pickup, then publish to the live catalog.'
          : 'Add a photo and we draft the listing for you. Check it, set a price and pickup, then publish.'}
      />

      <form className="sell-flow" noValidate onSubmit={handleSubmit} aria-busy={busy || undefined}>
        <SellStep
          step={1}
          total={TOTAL_STEPS}
          title="Add a photo"
          description={isLiveDemo
            ? 'Preview a photo locally. The saved draft is editable and the published listing uses a placeholder image.'
            : 'One photo of the item. The AI reads it to draft your listing.'}
        >
          <PhotoPicker
            photoUrl={photo?.url ?? null}
            photoName={photo?.name ?? null}
            error={photoError ?? errors.photos ?? null}
            busy={busy}
            canRedraft={canRedraft}
            onFile={handleFile}
            onRedraft={handleRedraft}
          />
          <div className="sell-status" role="status" aria-live="polite">
            {preparing && !drafting && <p className="muted">Reading your photo…</p>}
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
          <>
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
            </SellStep>

            <SellStep step={3} total={TOTAL_STEPS} title="Choose how to sell">
              <PriceFields
                values={values}
                errors={errors}
                priceText={priceText}
                suggestion={suggestion}
                suggestionLoading={suggestionLoading}
                onChange={updateValues}
                onPriceInput={handlePriceInput}
                onUseSuggested={handleUseSuggested}
              />
            </SellStep>

            <SellStep step={4} total={TOTAL_STEPS} title="Set pickup">
              <PickupFields values={values} errors={errors} onChange={updateValues} />
            </SellStep>

            <SellStep step={5} total={TOTAL_STEPS} title="Review and publish">
              <ReviewPanel
                values={values}
                priceText={priceText}
                photoUrl={photo?.url ?? null}
                drops={drops}
                sellerName={user.name}
                publishing={publishing}
                formError={formError}
              />
            </SellStep>
          </>
        )}
      </form>
    </div>
  );
}
