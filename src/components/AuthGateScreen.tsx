import { useState } from 'react';
import {
  ArrowRight,
  CheckCircle2,
  Cloud,
  ExternalLink,
  Mic,
  Share2,
  ShieldAlert,
  ShieldCheck,
} from 'lucide-react';
import { PWAInstallButton } from './PWAInstallButton';

interface AuthGateScreenProps {
  onSignIn: () => Promise<void>;
  onSignInRedirect?: () => Promise<void>;
  onTryGuestDemo: () => void;
  onShareApp: () => void;
  errorMessage: string | null;
  suggestedLocalhostUrl?: string;
  isFirebaseConfigured?: boolean;
}

const WORKFLOW_STEPS = [
  {
    num: '01. Capture',
    detail: 'Type or record voice notes in 2 seconds with automatic transcription.',
  },
  {
    num: '02. Clarify',
    detail: 'Step through the 2-Minute Rule, Someday, Tickler, or Next Actions.',
  },
  {
    num: '03. Organize',
    detail: 'Separate hard calendar landscape from @Context queues and Projects.',
  },
  {
    num: '04. Reflect & Engage',
    detail: 'Run your guided Weekly Review and filter by time, energy, and priority.',
  },
];

export function AuthGateScreen({
  onSignIn,
  onSignInRedirect,
  onTryGuestDemo,
  onShareApp,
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
    <div className="min-h-screen bg-[#000000] text-[#F5F5F5] flex flex-col">
      {/* Clean Top Bar: Wordmark — Nav Links — Primary Share Action */}
      <header className="border-b border-[#262626] bg-[#000000]/90 backdrop-blur-md">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between gap-8">
          <div className="flex items-center gap-2.5 shrink-0">
            <img
              src="/favicon.ico"
              alt="ClearMind GTD"
              className="w-7 h-7 rounded-lg object-cover border border-[#262626]"
            />
            <span className="text-base font-semibold tracking-tight text-[#F5F5F5] whitespace-nowrap">
              ClearMind GTD
            </span>
          </div>

          <nav
            aria-label="Landing links"
            className="hidden md:flex items-center gap-6 text-sm font-medium text-[#A3A3A3]"
          >
            <a
              href="#workflow"
              className="hover:text-[#F5F5F5] hover:underline underline-offset-4 transition-colors whitespace-nowrap shrink-0"
            >
              Workflow
            </a>
            <a
              href="#privacy"
              className="hover:text-[#F5F5F5] hover:underline underline-offset-4 transition-colors whitespace-nowrap shrink-0"
            >
              Privacy
            </a>
            <a
              href="https://github.com/MdAbdulla021/ClearMind-GTD"
              target="_blank"
              rel="noopener noreferrer"
              className="hover:text-[#F5F5F5] hover:underline underline-offset-4 transition-colors whitespace-nowrap shrink-0"
            >
              GitHub
            </a>
          </nav>

          <div className="flex items-center gap-2.5 shrink-0">
            <button
              type="button"
              onClick={onShareApp}
              className="min-h-[40px] px-4 py-2 rounded-xl bg-[#0D0D0D] border border-[#262626] text-xs font-medium text-[#F5F5F5] hover:border-[#38BDF8] hover:bg-[#38BDF8]/10 transition-colors inline-flex items-center gap-2 whitespace-nowrap shrink-0"
            >
              <Share2 className="w-3.5 h-3.5 text-[#38BDF8]" aria-hidden="true" />
              <span>Share App</span>
            </button>
          </div>
        </div>
      </header>

      {/* Main Split Hero & Interactive Entry */}
      <main className="flex-1 flex items-center">
        <div className="w-full max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-10 lg:py-14 space-y-12">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-12 items-stretch">
            {/* Left Column: Value Proposition & Dual Entry Actions */}
            <div className="lg:col-span-7 flex flex-col justify-center space-y-6">
              <div className="space-y-4">
                <p className="text-xs font-medium text-[#A3A3A3] tracking-wide">
                  Open Source · MIT License · Offline PWA
                </p>
                <h1 className="text-3xl sm:text-4xl lg:text-5xl font-semibold tracking-tight text-[#F5F5F5] leading-[1.12] [text-wrap:balance]">
                  Capture by voice. Clarify fast. Act with calm.
                </h1>
                <p className="text-sm sm:text-base text-[#A3A3A3] max-w-xl leading-relaxed">
                  A quiet, pure-black Getting Things Done workspace built on David Allen&apos;s five-stage workflow—with instant voice dictation, 2-minute Inbox processing, and private cross-device sync.
                </p>
              </div>

              {!isFirebaseConfigured && (
                <div
                  role="alert"
                  className="p-4 rounded-xl bg-[#FBBF24]/10 border border-[#FBBF24]/40 text-xs text-[#FBBF24] space-y-1"
                >
                  <p className="font-semibold">Firebase setup required for cloud sync</p>
                  <p className="text-[#F5F5F5]/85">
                    Add your Firebase Web App credentials to{' '}
                    <span className="font-mono">firebase-applet-config.json</span> or{' '}
                    <span className="font-mono">VITE_FIREBASE_*</span> variables, or explore locally in Live Demo mode below.
                  </p>
                </div>
              )}

              {errorMessage && (
                <div
                  role="alert"
                  className="p-4 rounded-xl bg-[#FB7185]/10 border border-[#FB7185]/40 text-xs text-[#FB7185] space-y-2 max-w-xl"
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

              <div className="flex flex-col sm:flex-row sm:flex-wrap items-stretch sm:items-center gap-3 pt-1">
                <button
                  type="button"
                  onClick={handleClick}
                  disabled={signingIn || !isFirebaseConfigured}
                  className="min-h-[48px] px-6 py-2.5 rounded-xl bg-[#E5E5E5] border border-[#E5E5E5] text-[#000000] text-sm font-semibold hover:border-[#38BDF8] hover:bg-[#38BDF8]/10 hover:text-[#F5F5F5] disabled:opacity-60 transition-colors inline-flex items-center justify-center gap-2.5 whitespace-nowrap shrink-0"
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

                <button
                  type="button"
                  onClick={onTryGuestDemo}
                  className="min-h-[48px] px-5 py-2.5 rounded-xl bg-[#0D0D0D] border border-[#262626] text-sm font-medium text-[#F5F5F5] hover:border-[#38BDF8] hover:bg-[#38BDF8]/10 transition-colors inline-flex items-center justify-center gap-2 whitespace-nowrap shrink-0"
                >
                  <span>Try Live Workspace</span>
                  <ArrowRight className="w-4 h-4 text-[#38BDF8]" aria-hidden="true" />
                </button>

                {onSignInRedirect && (
                  <button
                    type="button"
                    onClick={handleRedirectClick}
                    disabled={signingIn}
                    className="min-h-[44px] px-4 py-2 rounded-xl bg-[#181818] border border-[#262626] text-xs font-medium text-[#A3A3A3] hover:text-[#F5F5F5] hover:border-[#38BDF8] hover:bg-[#38BDF8]/10 disabled:opacity-60 transition-colors whitespace-nowrap shrink-0"
                  >
                    Use Redirect Sign-In
                  </button>
                )}

                <PWAInstallButton variant="card" />
              </div>

              <div className="flex flex-wrap items-center gap-x-5 gap-y-2 pt-2 text-xs text-[#A3A3A3]">
                <span className="inline-flex items-center gap-1.5">
                  <Mic className="w-3.5 h-3.5 text-[#38BDF8]" aria-hidden="true" />
                  <span>Voice capture &amp; transcripts</span>
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <Cloud className="w-3.5 h-3.5 text-[#34D399]" aria-hidden="true" />
                  <span>Isolated Google cloud sync</span>
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <ShieldCheck className="w-3.5 h-3.5 text-[#E5E5E5]" aria-hidden="true" />
                  <span>No ads, trackers, or paywalls</span>
                </span>
              </div>
            </div>

            {/* Right Column: Visual Showcase & 5-Stage GTD Overview */}
            <div
              id="workflow"
              className="lg:col-span-5 flex flex-col justify-between rounded-2xl bg-[#0D0D0D] border border-[#262626] overflow-hidden"
            >
              <div className="border-b border-[#262626] bg-[#000000]">
                <img
                  src="/og-banner.png"
                  alt="ClearMind GTD dark-mode workspace showing voice capture and next actions"
                  referrerPolicy="no-referrer"
                  className="w-full h-48 sm:h-56 lg:h-52 object-cover"
                />
              </div>

              <div className="p-5 sm:p-6 divide-y divide-[#262626] flex-1 flex flex-col justify-center">
                {WORKFLOW_STEPS.map((step) => (
                  <div key={step.num} className="py-3 first:pt-0 last:pb-0">
                    <div className="flex items-center gap-2">
                      <CheckCircle2
                        className="w-4 h-4 text-[#34D399] shrink-0"
                        aria-hidden="true"
                      />
                      <h2 className="text-sm font-semibold text-[#F5F5F5]">
                        {step.num}
                      </h2>
                    </div>
                    <p className="text-xs text-[#A3A3A3] mt-1 pl-6">
                      {step.detail}
                    </p>
                  </div>
                ))}
              </div>
            </div>
          </div>

          {/* Quiet Privacy & Open-Source Bar */}
          <footer
            id="privacy"
            className="pt-6 border-t border-[#262626] flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs text-[#A3A3A3]"
          >
            <p>
              Each Google account gets an isolated Firestore document enforced by Firebase Auth &amp; Security Rules. Audio memos stay local in IndexedDB.
            </p>
            <div className="flex items-center gap-4 shrink-0">
              <button
                type="button"
                onClick={onTryGuestDemo}
                className="text-[#38BDF8] hover:underline whitespace-nowrap"
              >
                Launch instant demo
              </button>
              <span aria-hidden="true">·</span>
              <button
                type="button"
                onClick={onShareApp}
                className="text-[#F5F5F5] hover:text-[#38BDF8] transition-colors whitespace-nowrap"
              >
                Invite a friend
              </button>
            </div>
          </footer>
        </div>
      </main>
    </div>
  );
}
