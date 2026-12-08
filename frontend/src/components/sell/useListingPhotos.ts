import { useEffect, useReducer, useRef } from 'react';
import { preparePhoto } from '../../api/client';

export const PHOTO_LIMIT = 10;
export interface SellerPhoto {
  id: string;
  file: File;
  url: string | null;
}

interface Collection {
  photos: SellerPhoto[];
  error: string;
  selectedId: string | null;
}

type Action =
  | { type: 'add'; photos: SellerPhoto[] }
  | { type: 'select'; id: string }
  | { type: 'ready'; id: string; url: string }
  | { type: 'remove'; id: string; error?: string }
  | { type: 'move'; id: string; target: string };

export function listingPhotoReducer(state: Collection, action: Action): Collection {
  switch (action.type) {
    case 'add': {
      const available = PHOTO_LIMIT - state.photos.length;
      const images = action.photos.filter(({ file }) => !file.type || file.type.startsWith('image/'));
      const errors = [];
      if (images.length < action.photos.length) errors.push('Choose image files only.');
      if (images.length > available) errors.push('A listing can have up to 10 photos.');
      return { ...state, photos: [...state.photos, ...images.slice(0, available)], error: errors.join(' ') };
    }
    case 'select':
      return { ...state, selectedId: action.id };
    case 'ready':
      return {
        ...state,
        selectedId: state.selectedId ?? action.id,
        photos: state.photos.map((photo) => photo.id === action.id ? { ...photo, url: action.url } : photo),
      };
    case 'remove': {
      const photos = state.photos.filter((photo) => photo.id !== action.id);
      let selectedId = state.selectedId;
      if (action.id === selectedId) {
        const ready = state.photos.filter((photo) => photo.url);
        const index = ready.findIndex((photo) => photo.id === selectedId);
        selectedId = ready[index + 1]?.id ?? ready[index - 1]?.id ?? null;
      }
      return {
        photos, selectedId,
        error: action.error ? [state.error, action.error].filter(Boolean).join(' ') : '',
      };
    }
    case 'move': {
      const photos = [...state.photos];
      const from = photos.findIndex((p) => p.id === action.id);
      const to = photos.findIndex((p) => p.id === action.target);
      if (from < 0 || to < 0 || from === to) return state;
      const [moved] = photos.splice(from, 1);
      photos.splice(to, 0, moved);
      return { ...state, photos };
    }
  }
}

export function useListingPhotos() {
  const nextId = useRef(0);
  const [{ photos, error, selectedId }, dispatch] = useReducer(listingPhotoReducer, { photos: [], error: '', selectedId: null });
  const ready = photos.filter((photo): photo is SellerPhoto & { url: string } => photo.url !== null);
  const selectedIndex = Math.max(0, ready.findIndex((p) => p.id === selectedId));
  const pending = photos.find((photo) => photo.url === null);

  // Reserve slots in selection order, then decode one file at a time.
  useEffect(() => {
    if (!pending) return;
    let active = true;
    preparePhoto(pending.file).then((url) => {
      if (active) dispatch({ type: 'ready', id: pending.id, url });
    }).catch(() => {
      if (active) dispatch({ type: 'remove', id: pending.id, error: `Could not read “${pending.file.name}”. Try taking it again or choose a JPEG, PNG, or WebP photo.` });
    });
    return () => { active = false; };
  }, [pending]);

  return {
    photos, ready, selectedIndex, error, preparing: !!pending,
    select(id: string) { dispatch({ type: 'select', id }); },
    add(files: File[]) {
      dispatch({ type: 'add', photos: files.map((file) => ({ id: String(++nextId.current), file, url: null })) });
    },
    remove(id: string) { dispatch({ type: 'remove', id }); },
    move(id: string, target: string) { dispatch({ type: 'move', id, target }); },
  };
}
