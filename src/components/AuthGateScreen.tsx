import { useState } from 'react';
import { Cloud, Lock, ShieldAlert } from 'lucide-react';

interface AuthGateScreenProps {
  onSignIn: () => Promise<void>;
  errorMessage: string | null;
  allowedEmailHint: string;
}

export function AuthGateScreen({
  onSignIn,
  errorMessage,
  allowedEmailHint,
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

  return (
    <div className="min-h-screen bg-[#000000] text-[#F5F5F5] flex items-center justify-center p-4">
      <div className="w-full max-w-sm rounded-2xl bg-[#0D0D0D] border border-[#262626] p-6 space-y-6 shadow-2xl">
        <div className="flex flex-col items-center text-center space-y-3">
          <div className="w-12 h-12 rounded-2xl bg-[#181818] border border-[#262626] flex items-center justify-center">
            <Lock className="w-5 h-5 text-[#E5E5E5]" aria-hidden="true" />
          </div>
          <div>
            <h1 className="text-xl font-semibold tracking-tight text-[#F5F5F5]">
              ClearMind GTD
            </h1>
            <p className="text-xs text-[#A3A3A3] mt-1">
              Private cross-device GTD workspace. Sign in with your authorized Google account to sync.
            </p>
          </div>
        </div>

        <div className="p-3.5 rounded-xl bg-[#000000] border border-[#262626] space-y-1.5 text-xs text-[#A3A3A3]">
          <div className="flex items-center gap-2 text-[#F5F5F5] font-medium">
            <Cloud className="w-4 h-4 text-[#E5E5E5] shrink-0" aria-hidden="true" />
            <span>Real-Time Encrypted Cloud Sync</span>
          </div>
          <p>
            Works offline on Android and desktop, then syncs automatically for{' '}
            <span className="font-mono text-[#F5F5F5] inline-block break-words">
              {allowedEmailHint}
            </span>
            .
          </p>
        </div>

        {errorMessage && (
          <div
            role="alert"
            className="p-3.5 rounded-xl bg-[#FB7185]/10 border border-[#FB7185]/40 text-xs text-[#FB7185] flex items-start gap-2.5"
          >
            <ShieldAlert className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
            <span>{errorMessage}</span>
          </div>
        )}

        <button
          type="button"
          onClick={handleClick}
          disabled={signingIn}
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

        <p className="text-[11px] text-center text-[#A3A3A3]">
          Single-owner access enforced by Firebase Auth &amp; Firestore Rules.
        </p>
      </div>
    </div>
  );
}
