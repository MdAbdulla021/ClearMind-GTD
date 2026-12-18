import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  extractAuthErrorCode,
  formatGoogleAuthError,
  resolveAuthUserEmail,
} from './authErrors.ts';

describe('authErrors helpers', () => {
  it('resolves email from user.email or providerData fallback', () => {
    assert.equal(
      resolveAuthUserEmail({ email: ' alex@example.com ', providerData: [] }),
      'alex@example.com'
    );
    assert.equal(
      resolveAuthUserEmail({
        email: null,
        providerData: [{ email: 'fallback@example.com' }],
      }),
      'fallback@example.com'
    );
    assert.equal(resolveAuthUserEmail(null), '');
  });

  it('extracts Firebase auth error codes from objects or error messages', () => {
    assert.equal(
      extractAuthErrorCode({ code: 'auth/popup-blocked' }),
      'auth/popup-blocked'
    );
    assert.equal(
      extractAuthErrorCode(new Error('Firebase: Error (auth/unauthorized-domain).')),
      'auth/unauthorized-domain'
    );
    assert.equal(extractAuthErrorCode(new Error('Unknown failure')), '');
  });

  it('treats user-cancelled popups as non-errors', () => {
    assert.equal(
      formatGoogleAuthError({ code: 'auth/popup-closed-by-user' }).isCancelled,
      true
    );
    assert.equal(
      formatGoogleAuthError({ code: 'auth/cancelled-popup-request' }).isCancelled,
      true
    );
  });

  it('suggests localhost when running on 127.0.0.1 or 0.0.0.0', () => {
    const res127 = formatGoogleAuthError(
      { code: 'auth/unauthorized-domain' },
      { hostname: '127.0.0.1', href: 'http://127.0.0.1:3000/' }
    );
    assert.equal(res127.suggestedLocalhostUrl, 'http://localhost:3000/');
    assert.match(res127.message, /localhost:3000/);

    const res000 = formatGoogleAuthError(
      { code: 'auth/unauthorized-domain' },
      { hostname: '0.0.0.0', href: 'http://0.0.0.0:3000/' }
    );
    assert.equal(res000.suggestedLocalhostUrl, 'http://localhost:3000/');
  });

  it('suggests redirect fallback on popup-blocked only when not in an iframe', () => {
    const topLevel = formatGoogleAuthError(
      { code: 'auth/popup-blocked' },
      { inIframe: false }
    );
    assert.equal(topLevel.suggestRedirect, true);

    const framed = formatGoogleAuthError(
      { code: 'auth/popup-blocked' },
      { inIframe: true }
    );
    assert.equal(framed.suggestRedirect, false);
  });

  it('formats operation-not-allowed and network errors cleanly', () => {
    const opErr = formatGoogleAuthError({ code: 'auth/operation-not-allowed' });
    assert.match(opErr.message, /Enable the Google provider/i);

    const netErr = formatGoogleAuthError({ code: 'auth/network-request-failed' });
    assert.match(netErr.message, /internet connection/i);
  });
});
