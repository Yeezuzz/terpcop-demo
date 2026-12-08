import { expect, test } from 'bun:test';
import { listingPhotoReducer, type SellerPhoto } from '../src/components/sell/useListingPhotos';

function photo(id: string, pending = false): SellerPhoto {
  return { id, file: new File([], id + '.jpg'), url: pending ? null : id + '.jpg' };
}

test('viewing the back keeps the cover and follows the same ID through reordering', () => {
  const photos = [photo('front'), photo('back'), photo('label')];
  const viewed = listingPhotoReducer({ photos, error: '', selectedId: 'front' }, { type: 'select', id: 'back' });
  expect(viewed.photos).toBe(photos);
  expect(viewed.selectedId).toBe('back');
  const moved = listingPhotoReducer(viewed, { type: 'move', id: 'label', target: 'front' });
  expect(moved.photos.map((item) => item.id)).toEqual(['label', 'front', 'back']);
  expect(moved.selectedId).toBe('back');
});

test('removing the viewed photo selects its next ready neighbor, falling back to the previous one', () => {
  const photos = [photo('front'), photo('back'), photo('pending', true), photo('label')];
  const next = listingPhotoReducer({ photos, selectedId: 'back', error: '' }, { type: 'remove', id: 'back' });
  expect(next.selectedId).toBe('label');
  const previous = listingPhotoReducer(next, { type: 'remove', id: 'label' });
  expect(previous.selectedId).toBe('front');
  const empty = listingPhotoReducer(previous, { type: 'remove', id: 'front' });
  expect(empty.selectedId).toBeNull();
  expect(listingPhotoReducer(empty, { type: 'ready', id: 'pending', url: 'pending.jpg' }).selectedId).toBe('pending');
});
