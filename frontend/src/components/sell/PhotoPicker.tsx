import { useState, type DragEvent } from 'react';
import Button from '../Button';
import { describedBy, errorId, fieldId } from './sellForm';

interface PhotoPickerProps {
  photoUrl: string | null;
  photoName: string | null;
  error: string | null;
  // True while the photo is being read or drafted.
  busy: boolean;
  // Shown after a new photo is chosen once a draft already exists.
  canRedraft: boolean;
  onFile: (file: File) => void;
  onRedraft: () => void;
}

// A real file input with a label, plus a drag-and-drop zone around it.
export default function PhotoPicker({
  photoUrl,
  photoName,
  error,
  busy,
  canRedraft,
  onFile,
  onRedraft,
}: PhotoPickerProps) {
  const [dragging, setDragging] = useState(false);
  const inputId = fieldId('photos');
  const hintId = `${inputId}-hint`;

  function handleDrop(event: DragEvent<HTMLLabelElement>) {
    event.preventDefault();
    setDragging(false);
    if (busy) return;
    const file = event.dataTransfer.files[0];
    if (file) onFile(file);
  }

  function handleDragOver(event: DragEvent<HTMLLabelElement>) {
    event.preventDefault();
    event.dataTransfer.dropEffect = busy ? 'none' : 'copy';
    if (!dragging) setDragging(true);
  }

  return (
    <div className="sell-photo">
      {photoUrl && (
        <figure className="sell-photo__preview">
          <img src={photoUrl} alt={`Your photo${photoName ? `, ${photoName}` : ''}`} />
          {photoName && <figcaption className="muted">{photoName}</figcaption>}
        </figure>
      )}

      <div className="sell-photo__picker">
        <input
          id={inputId}
          className="sell-photo__input visually-hidden"
          type="file"
          accept="image/*"
          disabled={busy}
          aria-describedby={describedBy(hintId, error ? errorId('photos') : null)}
          aria-invalid={error ? true : undefined}
          onChange={(event) => {
            const file = event.target.files?.[0];
            // Reset so choosing the same file again still fires a change.
            event.target.value = '';
            if (file) onFile(file);
          }}
        />
        <label
          htmlFor={inputId}
          className={[
            'sell-dropzone',
            dragging ? 'sell-dropzone--active' : '',
            photoUrl ? 'sell-dropzone--compact' : '',
            busy ? 'sell-dropzone--busy' : '',
          ]
            .filter(Boolean)
            .join(' ')}
          onDragOver={handleDragOver}
          onDragEnter={handleDragOver}
          onDragLeave={() => setDragging(false)}
          onDrop={handleDrop}
        >
          <span className="sell-dropzone__title">
            {photoUrl ? 'Choose a different photo' : 'Choose a photo'}
          </span>
          <span className="sell-dropzone__hint muted" id={hintId}>
            {photoUrl
              ? 'Or drop another image here.'
              : 'Or drop one image here. A clear shot of the front and the size tag works best.'}
          </span>
        </label>
        {error && (
          <p className="field-error" id={errorId('photos')} role="alert">
            {error}
          </p>
        )}
        {canRedraft && (
          <div className="sell-photo__redraft">
            <p className="field-hint">
              New photo added. Your details below are unchanged.
            </p>
            <Button variant="secondary" onClick={onRedraft} disabled={busy}>
              Draft again from this photo
            </Button>
          </div>
        )}
      </div>
    </div>
  );
}
