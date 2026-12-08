import { expect, test } from 'bun:test';
import { createPublishDraftId } from '../src/api/publishDraftId';

test('creates a v4 draft ID using the crypto API available over LAN HTTP', () => {
  const localCrypto: Pick<Crypto, 'getRandomValues'> = {
    getRandomValues(array) {
      if (array instanceof Uint8Array) array.fill(255);
      return array;
    },
  };
  expect(createPublishDraftId(localCrypto)).toBe('ffffffff-ffff-4fff-bfff-ffffffffffff');
  expect(createPublishDraftId()).not.toBe(createPublishDraftId());
});
