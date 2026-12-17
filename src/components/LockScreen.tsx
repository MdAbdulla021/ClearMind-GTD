import { useState } from 'react';
import { Eye, EyeOff, Lock, ShieldCheck } from 'lucide-react';

interface LockScreenProps {
  hint?: string;
  onUnlock: (passphrase: string) => Promise<boolean>;
}

export function LockScreen({ hint, onUnlock }: LockScreenProps) {
  const [passphrase, setPassphrase] = useState('');
  const [showSecret, setShowSecret] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [checking, setChecking] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!passphrase) {
      setError('Enter your PIN or passphrase.');
      return;
    }
    setChecking(true);
    setError(null);
    const ok = await onUnlock(passphrase);
    setChecking(false);
    if (!ok) {
      setError('Incorrect PIN or passphrase. Try again.');
      setPassphrase('');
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
            <h1 className="text-lg font-semibold tracking-tight text-[#F5F5F5]">
              ClearMind GTD Locked
            </h1>
            <p className="text-xs text-[#A3A3A3] mt-1">
              Enter your personal PIN or passphrase to view your tasks.
            </p>
          </div>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="space-y-1.5">
            <label
              htmlFor="privacy-lock-input"
              className="block text-xs font-medium text-[#A3A3A3]"
            >
              PIN or Passphrase
            </label>
            <div className="relative">
              <input
                id="privacy-lock-input"
                type={showSecret ? 'text' : 'password'}
                value={passphrase}
                onChange={(e) => {
                  setPassphrase(e.target.value);
                  if (error) setError(null);
                }}
                autoFocus
                autoComplete="current-password"
                placeholder="Enter PIN or passphrase"
                className="w-full min-h-[44px] pl-3.5 pr-11 py-2.5 rounded-xl bg-[#000000] border border-[#262626] text-sm text-[#F5F5F5] placeholder-[#A3A3A3]/60 focus:outline-none focus:border-[#E5E5E5]"
              />
              <button
                type="button"
                onClick={() => setShowSecret((v) => !v)}
                aria-label={showSecret ? 'Hide passphrase' : 'Show passphrase'}
                className="absolute right-1.5 top-1/2 -translate-y-1/2 min-w-[36px] min-h-[36px] rounded-lg border border-transparent text-[#A3A3A3] hover:text-[#F5F5F5] hover:border-[#38BDF8] hover:bg-[#38BDF8]/10 transition-colors flex items-center justify-center"
              >
                {showSecret ? (
                  <EyeOff className="w-4 h-4" aria-hidden="true" />
                ) : (
                  <Eye className="w-4 h-4" aria-hidden="true" />
                )}
              </button>
            </div>
            {hint && (
              <p className="text-xs text-[#A3A3A3]">
                Hint: <span className="text-[#F5F5F5]">{hint}</span>
              </p>
            )}
          </div>

          {error && (
            <div
              role="alert"
              className="p-3 rounded-xl bg-[#FB7185]/10 border border-[#FB7185]/40 text-xs text-[#FB7185]"
            >
              {error}
            </div>
          )}

          <button
            type="submit"
            disabled={checking}
            className="w-full min-h-[44px] px-4 py-2.5 rounded-xl bg-[#E5E5E5] border border-[#E5E5E5] text-[#000000] text-sm font-semibold hover:border-[#38BDF8] hover:bg-[#38BDF8]/10 hover:text-[#F5F5F5] disabled:opacity-60 transition-colors flex items-center justify-center gap-2"
          >
            <ShieldCheck className="w-4 h-4" aria-hidden="true" />
            <span>{checking ? 'Verifying...' : 'Unlock Workspace'}</span>
          </button>
        </form>

        <p className="text-[11px] text-center text-[#A3A3A3]">
          Protected locally via SHA-256 hash. No data leaves this device.
        </p>
      </div>
    </div>
  );
}
