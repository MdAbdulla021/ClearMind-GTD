import { useEffect, useState } from 'react';
import { CheckCircle2, Download, Share, Smartphone, WifiOff, X } from 'lucide-react';
import { useOnlineStatus, usePWAInstall } from '../hooks/usePWAInstall';

export function PWAInstallButton({
  variant = 'compact',
}: {
  variant?: 'compact' | 'card';
}) {
  const { canPromptInstall, isInstalled, isIOS, promptInstall } =
    usePWAInstall();
  const [showGuide, setShowGuide] = useState(false);

  useEffect(() => {
    if (!showGuide) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        setShowGuide(false);
      }
    };
    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  }, [showGuide]);

  if (isInstalled) {
    if (variant === 'card') {
      return (
        <div className="inline-flex items-center gap-2 text-xs font-medium text-[#34D399]">
          <CheckCircle2 className="w-4 h-4" aria-hidden="true" />
          <span>Installed as standalone app</span>
        </div>
      );
    }
    return null;
  }

  const handleClick = async () => {
    if (canPromptInstall) {
      await promptInstall();
    } else {
      setShowGuide(true);
    }
  };

  return (
    <>
      {variant === 'compact' ? (
        <button
          type="button"
          onClick={handleClick}
          className="w-full min-h-[40px] px-3 py-2 rounded-xl bg-[#181818] border border-[#262626] text-xs font-medium text-[#F5F5F5] flex items-center gap-2 hover:border-[#38BDF8] hover:bg-[#38BDF8]/10 transition-colors whitespace-nowrap"
        >
          <Download className="w-3.5 h-3.5 text-[#E5E5E5]" aria-hidden="true" />
          <span>Install App (PWA)</span>
        </button>
      ) : (
        <button
          type="button"
          onClick={handleClick}
          className="min-h-[44px] px-4 py-2 rounded-xl bg-[#181818] border border-[#262626] text-xs font-medium text-[#F5F5F5] hover:border-[#38BDF8] hover:bg-[#38BDF8]/10 transition-colors inline-flex items-center gap-2 whitespace-nowrap"
        >
          <Smartphone className="w-4 h-4 text-[#E5E5E5]" aria-hidden="true" />
          <span>
            {canPromptInstall ? 'Install App on Device' : 'How to Install App'}
          </span>
        </button>
      )}

      {showGuide && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-xs p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="pwa-install-guide-title"
          onClick={(e) => {
            if (e.target === e.currentTarget) setShowGuide(false);
          }}
        >
          <div className="w-full max-w-md rounded-2xl bg-[#0D0D0D] border border-[#262626] p-5 space-y-4 shadow-2xl">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h3
                  id="pwa-install-guide-title"
                  className="text-base font-semibold text-[#F5F5F5]"
                >
                  Install ClearMind GTD
                </h3>
                <p className="text-xs text-[#A3A3A3] mt-0.5">
                  Run offline in a standalone window on Windows, macOS, Android, or iOS.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowGuide(false)}
                aria-label="Close install guide"
                className="min-w-[36px] min-h-[36px] rounded-lg bg-[#181818] border border-[#262626] text-[#A3A3A3] hover:text-[#F5F5F5] hover:border-[#38BDF8] hover:bg-[#38BDF8]/10 transition-colors flex items-center justify-center"
              >
                <X className="w-4 h-4" aria-hidden="true" />
              </button>
            </div>

            {isIOS ? (
              <ol className="space-y-2.5 text-xs text-[#F5F5F5]">
                <li className="p-3 rounded-xl bg-[#000000] border border-[#262626] flex items-center gap-2.5">
                  <Share className="w-4 h-4 text-[#E5E5E5] shrink-0" aria-hidden="true" />
                  <span>1. Tap the Share button in Safari&apos;s toolbar.</span>
                </li>
                <li className="p-3 rounded-xl bg-[#000000] border border-[#262626]">
                  2. Scroll down and select <strong className="text-[#E5E5E5]">Add to Home Screen</strong>.
                </li>
              </ol>
            ) : (
              <ol className="space-y-2.5 text-xs text-[#F5F5F5]">
                <li className="p-3 rounded-xl bg-[#000000] border border-[#262626]">
                  <span className="font-semibold text-[#E5E5E5]">Windows / Desktop (Chrome or Edge):</span>{' '}
                  Click the install icon in the browser address bar, or open menu → <strong className="text-[#F5F5F5]">Install ClearMind GTD</strong>.
                </li>
                <li className="p-3 rounded-xl bg-[#000000] border border-[#262626]">
                  <span className="font-semibold text-[#E5E5E5]">Android (Chrome):</span>{' '}
                  Tap the browser menu (⋮) and choose <strong className="text-[#F5F5F5]">Add to Home screen</strong> or <strong className="text-[#F5F5F5]">Install app</strong>.
                </li>
                <li className="p-3 rounded-xl bg-[#000000] border border-[#262626]">
                  <span className="font-semibold text-[#E5E5E5]">iPhone / iPad (Safari on iOS):</span>{' '}
                  Tap the <strong className="text-[#F5F5F5]">Share</strong> button in Safari&apos;s toolbar and choose <strong className="text-[#F5F5F5]">Add to Home Screen</strong>.
                </li>
              </ol>
            )}

            <div className="flex justify-end">
              <button
                type="button"
                onClick={() => setShowGuide(false)}
                className="min-h-[40px] px-4 py-1.5 rounded-xl bg-[#181818] border border-[#262626] text-[#F5F5F5] text-xs font-semibold hover:border-[#38BDF8] hover:bg-[#38BDF8]/10 transition-colors"
              >
                Got it
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}

export function OfflineIndicator() {
  const online = useOnlineStatus();
  if (online) return null;

  return (
    <div
      role="status"
      aria-live="polite"
      className="bg-[#181818] border-b border-[#FBBF24]/40 text-[#FBBF24] px-4 py-2 text-xs font-medium flex items-center justify-center gap-2"
    >
      <WifiOff className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
      <span>Offline mode — changes are saved locally on this device.</span>
    </div>
  );
}
