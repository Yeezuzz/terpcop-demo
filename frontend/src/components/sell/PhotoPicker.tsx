import { useRef, type ChangeEvent } from 'react';
import SellerShelf from './SellerShelf';
import { PHOTO_LIMIT, type useListingPhotos } from './useListingPhotos';
import { describedBy, errorId, fieldId } from './sellForm';

interface PhotoPickerProps {
  gallery: ReturnType<typeof useListingPhotos>;
  error?: string;
  disabled: boolean;
  onAdd: (files: File[]) => void;
}

export default function PhotoPicker({ gallery, error, disabled, onAdd }: PhotoPickerProps) {
  const dragId = useRef<string | null>(null);
  const { photos, ready, selectedIndex, move } = gallery;
  const selected = ready[selectedIndex];
  const position = photos.findIndex((photo) => photo.id === selected?.id);
  const message = gallery.error || error;

  function addSelection(event: ChangeEvent<HTMLInputElement>) {
    const files = Array.from(event.target.files ?? []);
    event.target.value = '';
    if (files.length) onAdd(files);
  }

  return (
    <div className="sell-photo">
      {photos.length > 0 && <strong>Photos · {photos.length}/{PHOTO_LIMIT}</strong>}
      <div className={photos.length ? 'sell-photo-grid' : 'sell-photo-stage'}
        onDragOver={(event) => { if (event.dataTransfer.types.includes('Files')) event.preventDefault(); }}
        onDrop={(event) => {
          if (!event.dataTransfer.files.length) return;
          event.preventDefault();
          if (!disabled) onAdd(Array.from(event.dataTransfer.files));
        }}>
        {!photos.length && <SellerShelf lamp />}
        {photos.map((photo, i) => (
          <div className="sell-thumb" key={photo.id} draggable={!disabled && !!photo.url}
            onDragStart={(event) => {
              dragId.current = photo.id;
              event.dataTransfer.setData('text/plain', photo.id);
              event.dataTransfer.effectAllowed = 'move';
            }}
            onDragEnd={() => { dragId.current = null; }}
            onDragOver={(event) => { if (dragId.current) event.preventDefault(); }}
            onDrop={(event) => {
              event.preventDefault();
              if (!disabled && dragId.current) move(dragId.current, photo.id);
              dragId.current = null;
            }}>
            <button className="sell-thumb__select" type="button" disabled={!photo.url}
              aria-label={`Preview photo ${i + 1}, ${photo.file.name}`}
              aria-pressed={selected?.id === photo.id} onClick={() => gallery.select(photo.id)}>
              {photo.url ? <img src={photo.url} alt="" draggable={false} /> : 'Reading…'}
              {i === 0 && <span className="sell-cover">Cover</span>}
            </button>
            <button className="sell-thumb__remove" type="button"
              aria-label={`Remove photo ${i + 1}, ${photo.file.name}`}
              onClick={() => gallery.remove(photo.id)}>×</button>
          </div>
        ))}
        <div className="sell-photo-actions">
          <input id={fieldId('photos')} type="file" accept="image/*" multiple
            className="sell-photo__input visually-hidden" disabled={disabled}
            aria-invalid={!!message} aria-describedby={describedBy('photo-hint', message && errorId('photos'))}
            onChange={addSelection} />
          <label htmlFor={fieldId('photos')} className="sell-add-photo">
            <span aria-hidden="true">+</span>Choose photos
          </label>
          <input id="sell-camera" type="file" accept="image/*" capture="environment"
            className="sell-photo__input visually-hidden" disabled={disabled}
            aria-describedby="photo-hint" onChange={addSelection} />
          <label htmlFor="sell-camera" className="sell-add-photo">
            <svg aria-hidden="true" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7">
              <path d="M4 7h3l2-3h6l2 3h3a2 2 0 0 1 2 2v10H2V9a2 2 0 0 1 2-2Z" />
              <circle cx="12" cy="13" r="4" />
            </svg>
            Take photo
          </label>
        </div>
      </div>
      <p className="field-hint" id="photo-hint">The first photo is your cover. Add or drop up to 10 images.</p>
      {photos.length > 1 && selected && (
        <div className="sell-reorder" role="group" aria-label="Reorder selected photo">
          <span>Photo {position + 1}</span>
          <button type="button" disabled={position === 0}
            onClick={() => move(selected.id, photos[position - 1].id)}>Move earlier</button>
          <button type="button" disabled={position === photos.length - 1}
            onClick={() => move(selected.id, photos[position + 1].id)}>Move later</button>
          {position > 0 && <button type="button" onClick={() => move(selected.id, photos[0].id)}>Make cover</button>}
        </div>
      )}
      {message && <p className="field-error" id={errorId('photos')} role="alert">{message}</p>}
    </div>
  );
}
