import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  sha256Hex,
  sha256HexSync,
  validatePassphrase,
  verifyPassphrase,
} from './privacyLock.ts';

describe('privacyLock SHA-256 and verification', () => {
  it('computes standard NIST SHA-256 digest in both WebCrypto and sync fallback', async () => {
    const expectedAbc =
      'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad';
    const expectedPin =
      '03ac674216f3e15c761ee1a5e255f067953623c8b388b4459e13f978d7c846f4'; // "1234"

    assert.equal(await sha256Hex('abc'), expectedAbc);
    assert.equal(sha256HexSync('abc'), expectedAbc);
    assert.equal(await sha256Hex('1234'), expectedPin);
    assert.equal(sha256HexSync('1234'), expectedPin);
  });

  it('verifies matching passphrases and rejects wrong or malformed ones', async () => {
    const hash = await sha256Hex('clearmind-4829');
    assert.equal(await verifyPassphrase('clearmind-4829', hash), true);
    assert.equal(await verifyPassphrase('clearmind-4820', hash), false);
    assert.equal(await verifyPassphrase('', hash), false);
    assert.equal(await verifyPassphrase('clearmind-4829', 'not-a-hash'), false);
  });

  it('enforces minimum length of 4 non-whitespace characters', () => {
    assert.equal(validatePassphrase('').ok, false);
    assert.equal(validatePassphrase('   ').ok, false);
    assert.equal(validatePassphrase('123').ok, false);
    assert.equal(validatePassphrase('4829').ok, true);
    assert.equal(validatePassphrase('my secret pass').ok, true);
  });
});
