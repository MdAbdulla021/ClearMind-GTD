import { useState } from 'react';
import { Cloud, ExternalLink, ShieldAlert } from 'lucide-react';
import { PWAInstallButton } from './PWAInstallButton';

interface AuthGateScreenProps {
  onSignIn: () => Promise<void>;
  onSignInRedirect?: () => Promise<void>;
  errorMessage: string | null;
  suggestedLocalhostUrl?: string;
  isFirebaseConfigured?: boolean;
}

export function AuthGateScreen({
  onSignIn,
  onSignInRedirect,
  errorMessage,
  suggestedLocalhostUrl,
  isFirebaseConfigured = true,
}: AuthGateScreenProps) {
  const [signingIn, setSigningIn] = useState(false);

  const handleClick = async () => {
    setSigningIn(true);
    try {
      await onSignIn();
    } finally {
      setSigningIn(false);
    }
  };

  const handleRedirectClick = async () => {
    if (!onSignInRedirect) return;
    setSigningIn(true);
    try {
      await onSignInRedirect();
    } finally {
      setSigningIn(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#000000] text-[#F5F5F5] flex items-center justify-center p-4">
      <div className="w-full max-w-sm rounded-2xl bg-[#0D0D0D] border border-[#262626] p-6 space-y-6 shadow-2xl">
        <div className="flex flex-col items-center text-center space-y-3">
          <img
            src="/favicon.ico"
            alt="ClearMind GTD"
            className="w-12 h-12 rounded-2xl object-cover border border-[#262626]"
          />
          <div>
            <h1 className="text-xl font-semibold tracking-tight text-[#F5F5F5]">
              ClearMind GTD
            </h1>
            <p className="text-xs text-[#A3A3A3] mt-1">
              Sign in with your Google account to create your private, cross-device GTD workspace.
            </p>
          </div>
        </div>

        <div className="p-3.5 rounded-xl bg-[#000000] border border-[#262626] space-y-1.5 text-xs text-[#A3A3A3]">
          <div className="flex items-center gap-2 text-[#F5F5F5] font-medium">
            <Cloud className="w-4 h-4 text-[#E5E5E5] shrink-0" aria-hidden="true" />
            <span>Personal Cloud Sync &amp; Offline App</span>
          </div>
          <p>
            Install on Android or desktop and sync your Inbox, Projects, and Next Actions privately under your own Google account.
          </p>
        </div>

        {!isFirebaseConfigured && (
          <div
            role="alert"
            className="p-3.5 rounded-xl bg-[#FBBF24]/10 border border-[#FBBF24]/40 text-xs text-[#FBBF24] space-y-1.5"
          >
            <p className="font-semibold">Firebase setup required</p>
            <p className="text-[#F5F5F5]/85">
              Add your Firebase Web App credentials to{' '}
              <span className="font-mono">firebase-applet-config.json</span> or{' '}
              <span className="font-mono">VITE_FIREBASE_*</span> environment variables, and enable Google Sign-In in Firebase Authentication.
            </p>
          </div>
        )}

        {errorMessage && (
          <div
            role="alert"
            className="p-3.5 rounded-xl bg-[#FB7185]/10 border border-[#FB7185]/40 text-xs text-[#FB7185] space-y-2"
          >
            <div className="flex items-start gap-2.5">
              <ShieldAlert className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
              <span className="break-words">{errorMessage}</span>
            </div>
            {suggestedLocalhostUrl && (
              <a
                href={suggestedLocalhostUrl}
                className="inline-flex items-center gap-1.5 text-[#38BDF8] hover:underline font-medium"
              >
                <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Open {suggestedLocalhostUrl}</span>
              </a>
            )}
          </div>
        )}

        <div className="space-y-2.5">
          <button
            type="button"
            onClick={handleClick}
            disabled={signingIn || !isFirebaseConfigured}
            className="w-full min-h-[46px] px-4 py-2.5 rounded-xl bg-[#E5E5E5] border border-[#E5E5E5] text-[#000000] text-sm font-semibold hover:border-[#38BDF8] hover:bg-[#38BDF8]/10 hover:text-[#F5F5F5] disabled:opacity-60 transition-colors flex items-center justify-center gap-2.5"
          >
            <svg
              className="w-4 h-4 shrink-0"
              viewBox="0 0 24 24"
              aria-hidden="true"
            >
              <path
                fill="currentColor"
                d="M21.35 11.1h-9.17v2.73h6.51c-.33 3.81-3.5 5.44-6.5 5.44C8.36 19.27 5 16.25 5 12c0-4.1 3.2-7.27 7.2-7.27c3.09 0 4.9 1.97 4.9 1.97L19 4.72S16.56 2 12.1 2C6.42 2 2.03 6.8 2.03 12c0 5.05 4.13 10 10.22 10c5.35 0 9.25-3.67 9.25-9.09c0-1.15-.15-1.81-.15-1.81Z"
              />
            </svg>
            <span>{signingIn ? 'Signing in...' : 'Sign in with Google'}</span>
          </button>

          {onSignInRedirect && (
            <button
              type="button"
              onClick={handleRedirectClick}
              disabled={signingIn}
              className="w-full min-h-[40px] px-3 py-2 rounded-xl bg-[#181818] border border-[#262626] text-xs font-medium text-[#A3A3A3] hover:text-[#F5F5F5] hover:border-[#38BDF8] hover:bg-[#38BDF8]/10 disabled:opacity-60 transition-colors"
            >
              Try redirect sign-in instead
            </button>
          )}

          <div className="flex justify-center pt-1">
            <PWAInstallButton variant="card" />
          </div>
        </div>

        <p className="text-[11px] text-center text-[#A3A3A3]">
          Each Google account gets an isolated workspace enforced by Firebase Auth &amp; Firestore Rules.
        </p>
      </div>
    </div>
  );
}
