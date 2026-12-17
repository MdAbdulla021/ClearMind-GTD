import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { createEmptyGtdStore } from '../data/seedData.ts';
import {
  clampStoreForFirestore,
  computeSyncStatusBadge,
  extractGtdStoreFromDoc,
  isAllowedOwnerUser,
  stripUndefinedDeep,
} from './firestoreSync.ts';

describe('firestoreSync pure helpers', () => {
  it('verifies owner email case-insensitively and requires email verification', () => {
    assert.equal(
      isAllowedOwnerUser(
        'MMohamedAbdulla2005@gmail.com',
        true,
        'mmohamedabdulla2005@gmail.com'
      ),
      true
    );
    assert.equal(
      isAllowedOwnerUser(
        'mmohamedabdulla2005@gmail.com',
        false,
        'mmohamedabdulla2005@gmail.com'
      ),
      false
    );
    assert.equal(
      isAllowedOwnerUser(
        'someone.else@gmail.com',
        true,
        'mmohamedabdulla2005@gmail.com'
      ),
      false
    );
    assert.equal(
      isAllowedOwnerUser(null, true, 'mmohamedabdulla2005@gmail.com'),
      false
    );
  });

  it('strips undefined values deeply and clamps payloads within rules limits', () => {
    const store = createEmptyGtdStore();
    store.inbox.push({
      id: 'inb_1',
      text: 'Test item',
      notes: undefined,
      createdAtISO: '2026-12-17T00:00:00Z',
    });
    store.horizons.vision40k = 'x'.repeat(25000);

    const clamped = clampStoreForFirestore(store);
    assert.equal('notes' in clamped.inbox[0], false);
    assert.equal(clamped.horizons.vision40k.length, 20000);

    const nested = stripUndefinedDeep({ a: 1, b: undefined, c: [{ x: 2, y: undefined }] });
    assert.deepEqual(nested, { a: 1, c: [{ x: 2 }] });
  });

  it('extracts valid GtdStore from Firestore doc and rejects incomplete docs', () => {
    const store = createEmptyGtdStore();
    const extracted = extractGtdStoreFromDoc({
      ...store,
      ownerId: 'uid123',
      ownerEmail: 'mmohamedabdulla2005@gmail.com',
    });
    assert.ok(extracted);
    assert.equal(extracted.version, 1);

    assert.equal(extractGtdStoreFromDoc({ version: 1 }), null);
    assert.equal(extractGtdStoreFromDoc(undefined), null);
  });

  it('computes accurate top-bar sync status labels', () => {
    assert.equal(
      computeSyncStatusBadge({
        cloudEnabled: true,
        online: true,
        hasPendingWrites: false,
        isSaving: false,
        syncError: null,
      }).label,
      'Synced'
    );
    assert.equal(
      computeSyncStatusBadge({
        cloudEnabled: true,
        online: false,
        hasPendingWrites: true,
        isSaving: false,
        syncError: null,
      }).label,
      'Offline - queued'
    );
    assert.equal(
      computeSyncStatusBadge({
        cloudEnabled: true,
        online: true,
        hasPendingWrites: true,
        isSaving: false,
        syncError: null,
      }).label,
      'Syncing...'
    );
  });
});
