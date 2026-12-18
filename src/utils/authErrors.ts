export interface MinimalAuthUserLike {
  email?: string | null;
  providerData?: Array<{ email?: string | null } | null> | null;
}

export interface FormattedAuthError {
  message: string;
  isCancelled: boolean;
  suggestRedirect: boolean;
  suggestedLocalhostUrl?: string;
}

export function resolveAuthUserEmail(
  user: MinimalAuthUserLike | null | undefined
): string {
  if (!user) return '';
  if (typeof user.email === 'string' && user.email.trim().length > 0) {
    return user.email.trim();
  }
  if (Array.isArray(user.providerData)) {
    for (const provider of user.providerData) {
      if (
        provider &&
        typeof provider.email === 'string' &&
        provider.email.trim().length > 0
      ) {
        return provider.email.trim();
      }
    }
  }
  return '';
}

export function extractAuthErrorCode(error: unknown): string {
  if (
    typeof error === 'object' &&
    error !== null &&
    'code' in error &&
    typeof (error as { code?: unknown }).code === 'string'
  ) {
    return (error as { code: string }).code;
  }
  const msg = error instanceof Error ? error.message : String(error ?? '');
  const match = msg.match(/\((auth\/[a-z0-9-]+)\)/i);
  return match ? match[1].toLowerCase() : '';
}

export function isEmbeddedIframe(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    return window.self !== window.top;
  } catch {
    // Cross-origin frame access throws SecurityError when embedded in an iframe
    return true;
  }
}

export function isMobileAuthEnvironment(): boolean {
  if (typeof window === 'undefined' || typeof navigator === 'undefined') {
    return false;
  }
  return (
    window.innerWidth < 768 ||
    /Android|iPhone|iPad|iPod/i.test(navigator.userAgent)
  );
}

export const PENDING_GOOGLE_REDIRECT_KEY = 'clearmind_pending_google_redirect_v1';

export function markPendingGoogleRedirect(): void {
  if (typeof window === 'undefined') return;
  try {
    window.sessionStorage.setItem(PENDING_GOOGLE_REDIRECT_KEY, '1');
  } catch {
    // Ignore storage errors in restricted contexts.
  }
}

export function consumePendingGoogleRedirect(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    const pending =
      window.sessionStorage.getItem(PENDING_GOOGLE_REDIRECT_KEY) === '1';
    if (pending) {
      window.sessionStorage.removeItem(PENDING_GOOGLE_REDIRECT_KEY);
    }
    return pending;
  } catch {
    return false;
  }
}

export function isAuthDbTimeoutError(error: unknown): boolean {
  const code = extractAuthErrorCode(error);
  const msg = (
    error instanceof Error ? error.message : String(error ?? '')
  ).toLowerCase();
  if (msg.includes('db_timeout')) return true;
  return (
    code === 'auth/internal-error' &&
    (msg.includes('timeout') || msg.includes('indexeddb') || msg.includes('db_'))
  );
}

export function formatGoogleAuthError(
  error: unknown,
  context?: {
    hostname?: string;
    href?: string;
    inIframe?: boolean;
  }
): FormattedAuthError {
  const code = extractAuthErrorCode(error);
  const hostname =
    context?.hostname ??
    (typeof window !== 'undefined' ? window.location.hostname : '');
  const href =
    context?.href ??
    (typeof window !== 'undefined' ? window.location.href : '');
  const inIframe = context?.inIframe ?? isEmbeddedIframe();

  if (
    code === 'auth/popup-closed-by-user' ||
    code === 'auth/cancelled-popup-request' ||
    code === 'auth/no-auth-event'
  ) {
    return {
      message: '',
      isCancelled: true,
      suggestRedirect: false,
    };
  }

  if (code === 'auth/popup-blocked') {
    return {
      message: inIframe
        ? 'Your browser blocked the Google sign-in pop-up. Allow pop-ups for this site in your browser settings and try again.'
        : 'Your browser blocked the Google sign-in pop-up. Allow pop-ups for this site, or use redirect sign-in below.',
      isCancelled: false,
      suggestRedirect: !inIframe,
    };
  }

  if (code === 'auth/operation-not-supported-in-this-environment') {
    return {
      message: inIframe
        ? 'Pop-up sign-in is blocked in this embedded frame. Open the app in a new browser tab to sign in with Google.'
        : 'Pop-up sign-in is not supported in this browser environment. Try redirect sign-in below.',
      isCancelled: false,
      suggestRedirect: !inIframe,
    };
  }

  if (code === 'auth/unauthorized-domain') {
    if (hostname === '127.0.0.1' || hostname === '0.0.0.0') {
      const localhostUrl = href
        ? href.replace(`://${hostname}`, '://localhost')
        : 'http://localhost:3000';
      return {
        message: `${hostname} is not an authorized Firebase domain. Open ${localhostUrl} instead, or add ${hostname} in Firebase Console → Authentication → Settings → Authorized domains.`,
        isCancelled: false,
        suggestRedirect: false,
        suggestedLocalhostUrl: localhostUrl,
      };
    }

    return {
      message: `Domain "${hostname || 'current host'}" is not authorized for Google Sign-In on this Firebase project. Add it under Firebase Console → Authentication → Settings → Authorized domains, or connect your own Firebase project via firebase-applet-config.json / VITE_FIREBASE_* env variables.`,
      isCancelled: false,
      suggestRedirect: false,
    };
  }

  if (code === 'auth/operation-not-allowed') {
    return {
      message:
        'Google Sign-In is not enabled in this Firebase project. Enable the Google provider in Firebase Console → Authentication → Sign-in method.',
      isCancelled: false,
      suggestRedirect: false,
    };
  }

  if (
    code === 'auth/invalid-api-key' ||
    code === 'auth/app-not-authorized' ||
    code === 'auth/configuration-not-found' ||
    code === 'auth/project-not-found'
  ) {
    return {
      message:
        'Firebase client configuration is invalid or missing. Check firebase-applet-config.json (or your VITE_FIREBASE_* environment variables).',
      isCancelled: false,
      suggestRedirect: false,
    };
  }

  if (code === 'auth/network-request-failed') {
    return {
      message:
        'Network error while contacting Google Sign-In. Check your internet connection or disable strict tracker blockers for this site.',
      isCancelled: false,
      suggestRedirect: false,
    };
  }

  if (code === 'auth/missing-initial-state' || code === 'auth/web-storage-unsupported') {
    return {
      message:
        'Browser storage or third-party cookies are blocked for redirect sign-in. Please allow pop-ups and sign in with the Google pop-up instead.',
      isCancelled: false,
      suggestRedirect: false,
    };
  }

  if (isAuthDbTimeoutError(error)) {
    return {
      message: inIframe
        ? 'Browser storage timed out opening Google Sign-In. Reload this tab, allow pop-ups, and try again.'
        : 'Browser storage timed out while opening Google Sign-In. Tap Sign in again or use redirect sign-in below.',
      isCancelled: false,
      suggestRedirect: !inIframe,
    };
  }

  if (code === 'auth/internal-error') {
    return {
      message: inIframe
        ? 'Google Sign-In hit a temporary browser storage issue. Allow pop-ups and third-party cookies for Firebase Auth, then try again.'
        : 'Google Sign-In hit a temporary browser error. Try signing in again or use redirect sign-in below.',
      isCancelled: false,
      suggestRedirect: !inIframe,
    };
  }

  if (code === 'auth/user-disabled') {
    return {
      message: 'This Google account has been disabled for this Firebase project.',
      isCancelled: false,
      suggestRedirect: false,
    };
  }

  if (code === 'auth/account-exists-with-different-credential') {
    return {
      message:
        'An account already exists with this email using a different sign-in method.',
      isCancelled: false,
      suggestRedirect: false,
    };
  }

  const rawMessage =
    error instanceof Error && error.message
      ? error.message
      : 'Google Sign-In failed. Please try again.';
  const lowerRaw = rawMessage.toLowerCase();

  if (
    lowerRaw.includes('access_denied') ||
    lowerRaw.includes('verification process') ||
    lowerRaw.includes('developer-approved testers')
  ) {
    return {
      message:
        'Google Sign-In is currently restricted to developer-approved testers on this Firebase project\'s OAuth consent screen. Add your Google email under Test Users in Google Cloud Console → OAuth consent screen, or click "Try Live Workspace" below to start offline right away.',
      isCancelled: false,
      suggestRedirect: false,
    };
  }

  return {
    message: rawMessage,
    isCancelled: false,
    suggestRedirect: false,
  };
}

export interface FormattedGoogleConnectError {
  isCancelled: boolean;
  code: 'API_ERROR' | 'POPUP_BLOCKED' | 'USER_MISMATCH';
  message: string;
  useConsentHelpUrl: boolean;
}

export function formatGoogleIntegrationConnectionError(
  error: unknown,
  options?: { email?: string; inIframe?: boolean }
): FormattedGoogleConnectError {
  const code = extractAuthErrorCode(error);
  const email = options?.email?.trim() || '';
  const inIframe = options?.inIframe ?? isEmbeddedIframe();

  if (
    code === 'auth/popup-closed-by-user' ||
    code === 'auth/cancelled-popup-request' ||
    code === 'auth/no-auth-event'
  ) {
    return {
      isCancelled: true,
      code: 'API_ERROR',
      message: '',
      useConsentHelpUrl: false,
    };
  }

  if (code === 'auth/user-mismatch') {
    return {
      isCancelled: false,
      code: 'USER_MISMATCH',
      message: `Please select the same Google account (${email || 'currently signed in'}) to connect Calendar and Tasks.`,
      useConsentHelpUrl: false,
    };
  }

  if (
    code === 'auth/popup-blocked' ||
    code === 'auth/operation-not-supported-in-this-environment'
  ) {
    return {
      isCancelled: false,
      code: 'POPUP_BLOCKED',
      message: inIframe
        ? 'This embedded frame blocked the Google permission popup. Open ClearMind in a new browser tab or allow popups and tap Connect again.'
        : 'Browser blocked the Google permission popup. Allow popups for this site and tap Connect again.',
      useConsentHelpUrl: false,
    };
  }

  if (isAuthDbTimeoutError(error) || code === 'auth/internal-error') {
    return {
      isCancelled: false,
      code: 'API_ERROR',
      message:
        'Browser storage timed out while connecting Google permissions on this device. Tap Reconnect Google (or reload the app once) and allow popups.',
      useConsentHelpUrl: false,
    };
  }

  const rawMsg =
    error instanceof Error ? error.message : 'Failed to connect Google services.';
  const lowerMsg = rawMsg.toLowerCase();

  if (
    lowerMsg.includes('access_denied') ||
    lowerMsg.includes('verification process') ||
    lowerMsg.includes('developer-approved testers')
  ) {
    return {
      isCancelled: false,
      code: 'API_ERROR',
      message: `Google blocked Calendar/Tasks access because the OAuth consent screen for "${email || 'this account'}" is still in Testing mode or unverified. Add your email under Test Users, publish the consent screen to Production in Google Cloud Console, or connect your own Firebase project.`,
      useConsentHelpUrl: true,
    };
  }

  return {
    isCancelled: false,
    code: 'API_ERROR',
    message: rawMsg,
    useConsentHelpUrl: false,
  };
}
