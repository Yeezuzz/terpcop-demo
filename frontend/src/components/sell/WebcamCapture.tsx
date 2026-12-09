import { useEffect, useId, useRef, useState } from 'react';

function cameraMessage(error: unknown): string {
  const name = error instanceof DOMException ? error.name : '';
  if (name === 'NotAllowedError') return 'Camera access was blocked. You can still add a photo from your files.';
  if (name === 'NotFoundError') return 'No camera was found. You can still add a photo from your files.';
  return 'Could not start the camera. Close other apps using it, or add a photo from your files.';
}

interface Snapshot {
  file: File;
  url: string;
}

export default function WebcamCapture({ disabled, onPhoto }: { disabled: boolean; onPhoto: (file: File) => void }) {
  const titleId = useId();
  const dialog = useRef<HTMLDialogElement>(null);
  const video = useRef<HTMLVideoElement>(null);
  const stream = useRef<MediaStream | null>(null);
  const generation = useRef(0);
  const [photo, setPhoto] = useState<Snapshot | null>(null);
  const [ready, setReady] = useState(false);
  const [capturing, setCapturing] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => () => {
    generation.current += 1;
    stream.current?.getTracks().forEach((track) => track.stop());
    stream.current = null;
  }, []);

  useEffect(() => () => {
    if (photo) URL.revokeObjectURL(photo.url);
  }, [photo]);

  function closeCamera() {
    generation.current += 1;
    stream.current?.getTracks().forEach((track) => track.stop());
    stream.current = null;
    if (video.current) video.current.srcObject = null;
    dialog.current?.close();
    setPhoto(null);
    setReady(false);
    setCapturing(false);
    setError('');
  }

  async function openCamera() {
    dialog.current?.showModal();
    const request = ++generation.current;
    if (!navigator.mediaDevices?.getUserMedia) {
      setError('The camera is unavailable on this page. You can still add a photo from your files.');
      return;
    }

    try {
      const media = await navigator.mediaDevices.getUserMedia({ video: true, audio: false });
      if (generation.current !== request || !video.current) {
        media.getTracks().forEach((track) => track.stop());
        return;
      }
      stream.current = media;
      video.current.srcObject = media;
      media.getVideoTracks()[0]?.addEventListener('ended', () => {
        if (generation.current !== request) return;
        setReady(false);
        setError('The camera stopped. You can still add a photo from your files.');
      }, { once: true });
    } catch (caught) {
      if (generation.current === request) setError(cameraMessage(caught));
    }
  }

  function capture() {
    const frame = video.current;
    if (!frame?.videoWidth || !frame.videoHeight) return;
    const canvas = document.createElement('canvas');
    const context = canvas.getContext('2d');
    if (!context) {
      setError('Could not take the photo. Try again or add a photo from your files.');
      return;
    }
    const scale = Math.min(1, 1600 / Math.max(frame.videoWidth, frame.videoHeight));
    canvas.width = Math.max(1, Math.round(frame.videoWidth * scale));
    canvas.height = Math.max(1, Math.round(frame.videoHeight * scale));
    context.drawImage(frame, 0, 0, canvas.width, canvas.height);
    const request = generation.current;
    setError('');
    setCapturing(true);
    canvas.toBlob((blob) => {
      if (generation.current !== request) return;
      setCapturing(false);
      if (!blob || blob.type !== 'image/jpeg') {
        setError('Could not take the photo. Try again or add a photo from your files.');
        return;
      }
      const file = new File([blob], 'camera-photo.jpg', { type: 'image/jpeg' });
      setPhoto({ file, url: URL.createObjectURL(file) });
    }, 'image/jpeg', 0.9);
  }

  return (
    <>
      <button type="button" className="sell-add-photo sell-camera-button" disabled={disabled}
        aria-haspopup="dialog" onClick={() => void openCamera()}>Take photo</button>
      <dialog ref={dialog} className="sell-camera" aria-labelledby={titleId} onCancel={(event) => {
        event.preventDefault();
        closeCamera();
      }}>
        <h2 id={titleId}>Take a listing photo</h2>
        <video ref={video} muted autoPlay playsInline hidden={!!photo || !ready}
          aria-label="Live camera preview" onLoadedData={() => setReady(true)} />
        {photo && <img src={photo.url} alt="Captured listing photo" />}
        {!photo && !ready && !error && <p role="status">Starting camera…</p>}
        {error && <p role="alert">{error}</p>}
        <div className="sell-camera__actions">
          {photo ? (
            <>
              <button type="button" className="btn btn--secondary" disabled={!ready} onClick={() => setPhoto(null)}>Retake</button>
              <button type="button" className="btn btn--primary" onClick={() => {
                onPhoto(photo.file);
                closeCamera();
              }}>Use photo</button>
            </>
          ) : (
            <button type="button" className="btn btn--primary" disabled={!ready || capturing} onClick={capture}>Capture</button>
          )}
          <button type="button" className="btn btn--secondary" onClick={closeCamera}>Cancel</button>
        </div>
      </dialog>
    </>
  );
}
