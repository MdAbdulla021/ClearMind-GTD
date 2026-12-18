import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  extractAuthErrorCode,
  formatGoogleAuthError,
  formatGoogleIntegrationConnectionError,
  isAuthDbTimeoutError,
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

  it('detects DB_TIMEOUT and internal-error cleanly and suggests redirect at top-level', () => {
    const dbErr = new Error(
      'Firebase: An internal AuthError has occurred: DB_TIMEOUT (auth/internal-error).'
    );
    assert.equal(isAuthDbTimeoutError(dbErr), true);

    const top = formatGoogleAuthError(dbErr, { inIframe: false });
    assert.equal(top.suggestRedirect, true);
    assert.match(top.message, /timed out/i);

    const framed = formatGoogleAuthError(dbErr, { inIframe: true });
    assert.equal(framed.suggestRedirect, false);

    const connDb = formatGoogleIntegrationConnectionError(dbErr, {
      email: 'friend@example.com',
      inIframe: false,
    });
    assert.equal(connDb.code, 'API_ERROR');
    assert.match(connDb.message, /Reconnect Google/i);

    const testingBlocked = formatGoogleIntegrationConnectionError(
      new Error('Error 403: access_denied - developer-approved testers'),
      { email: 'friend@example.com' }
    );
    assert.equal(testingBlocked.useConsentHelpUrl, true);
    assert.match(testingBlocked.message, /Testing mode/i);
  });
});
