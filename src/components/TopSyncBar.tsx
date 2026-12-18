import { Cloud, CloudOff, Lock, LogIn, LogOut, RefreshCw, Share2 } from 'lucide-react';
import type { SyncStatusBadge } from '../utils/firestoreSync';

interface TopSyncBarProps {
  syncStatus: SyncStatusBadge;
  syncError?: string | null;
  onRetrySync?: () => void;
  userEmail: string;
  isGuest?: boolean;
  onSignInFromGuest?: () => void;
  onShareApp?: () => void;
  lockEnabled: boolean;
  onLockNow: () => void;
  onSignOut: () => void;
}

export function TopSyncBar({
  syncStatus,
  syncError,
  onRetrySync,
  userEmail,
  isGuest = false,
  onSignInFromGuest,
  onShareApp,
  lockEnabled,
  onLockNow,
  onSignOut,
}: TopSyncBarProps) {
  const statusColor =
    syncStatus.kind === 'synced'
      ? 'text-[#34D399]'
      : syncStatus.kind === 'syncing'
      ? 'text-[#E5E5E5]'
      : syncStatus.kind === 'error'
      ? 'text-[#FB7185]'
      : syncStatus.kind === 'local-only'
      ? 'text-[#38BDF8]'
      : 'text-[#FBBF24]';

  const StatusIcon =
    syncStatus.kind === 'offline-queued' ||
    syncStatus.kind === 'offline' ||
    syncStatus.kind === 'error'
      ? CloudOff
      : syncStatus.kind === 'syncing'
      ? RefreshCw
      : Cloud;

  return (
    <header className="sticky top-0 z-20 bg-[#000000]/90 backdrop-blur-md border-b border-[#262626]">
      <div className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 h-12 flex items-center justify-between gap-3">
        <div className="flex items-center gap-2 min-w-0">
          <img
            src="/favicon.ico"
            alt="ClearMind GTD"
            className="md:hidden w-6 h-6 rounded-md object-cover shrink-0 border border-[#262626]"
          />
          <span className="md:hidden text-sm font-semibold tracking-tight text-[#F5F5F5] whitespace-nowrap">
            ClearMind GTD
          </span>
          <span className="hidden md:inline text-xs text-[#A3A3A3] truncate font-mono">
            {isGuest ? 'Live Demo (saved on this device)' : userEmail}
          </span>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <div
            role="status"
            aria-live="polite"
            title={syncError || syncStatus.label}
            className={`inline-flex items-center gap-1.5 text-xs font-medium whitespace-nowrap ${statusColor}`}
          >
            <StatusIcon
              className={`w-3.5 h-3.5 ${
                syncStatus.kind === 'syncing' ? 'animate-spin' : ''
              }`}
              aria-hidden="true"
            />
            <span className="hidden sm:inline">
              {isGuest ? 'Demo Mode' : syncStatus.label}
            </span>
          </div>

          {syncStatus.kind === 'error' && onRetrySync && (
            <button
              type="button"
              onClick={onRetrySync}
              className="min-h-[34px] px-2.5 rounded-lg bg-[#FB7185]/15 border border-[#FB7185]/40 text-[11px] font-medium text-[#FB7185] hover:border-[#38BDF8] hover:text-[#F5F5F5] transition-colors whitespace-nowrap"
            >
              Retry
            </button>
          )}

          {onShareApp && (
            <button
              type="button"
              onClick={onShareApp}
              aria-label="Share ClearMind GTD"
              title="Share ClearMind GTD"
              className="min-w-[34px] min-h-[34px] px-2.5 rounded-lg bg-[#0D0D0D] border border-[#262626] text-xs font-medium text-[#A3A3A3] hover:text-[#F5F5F5] hover:border-[#38BDF8] hover:bg-[#38BDF8]/10 transition-colors inline-flex items-center gap-1.5 whitespace-nowrap"
            >
              <Share2 className="w-3.5 h-3.5" aria-hidden="true" />
              <span className="hidden sm:inline">Share</span>
            </button>
          )}

          {lockEnabled && (
            <button
              type="button"
              onClick={onLockNow}
              aria-label="Lock workspace"
              title="Lock workspace"
              className="md:hidden min-w-[34px] min-h-[34px] rounded-lg bg-[#0D0D0D] border border-[#262626] text-[#A3A3A3] hover:text-[#F5F5F5] hover:border-[#38BDF8] hover:bg-[#38BDF8]/10 transition-colors flex items-center justify-center"
            >
              <Lock className="w-3.5 h-3.5" aria-hidden="true" />
            </button>
          )}

          {isGuest && onSignInFromGuest ? (
            <button
              type="button"
              onClick={onSignInFromGuest}
              className="min-h-[34px] px-3 rounded-lg bg-[#E5E5E5] border border-[#E5E5E5] text-xs font-semibold text-[#000000] hover:border-[#38BDF8] hover:bg-[#38BDF8]/10 hover:text-[#F5F5F5] transition-colors inline-flex items-center gap-1.5 whitespace-nowrap"
            >
              <LogIn className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Sign in to Sync</span>
            </button>
          ) : null}

          <button
            type="button"
            onClick={onSignOut}
            aria-label={isGuest ? 'Exit demo' : 'Sign out'}
            title={isGuest ? 'Exit demo' : 'Sign out'}
            className="min-w-[34px] min-h-[34px] px-2.5 rounded-lg bg-[#0D0D0D] border border-[#262626] text-xs font-medium text-[#A3A3A3] hover:text-[#F5F5F5] hover:border-[#38BDF8] hover:bg-[#38BDF8]/10 transition-colors inline-flex items-center gap-1.5 whitespace-nowrap"
          >
            <LogOut className="w-3.5 h-3.5" aria-hidden="true" />
            <span className="hidden sm:inline">
              {isGuest ? 'Exit' : 'Sign Out'}
            </span>
          </button>
        </div>
      </div>

      {syncStatus.kind === 'error' && syncError && (
        <div
          role="status"
          className="border-t border-[#262626] bg-[#0D0D0D] px-4 sm:px-6 lg:px-8 py-1.5 text-[11px] text-[#FB7185] flex items-center justify-between gap-2 max-w-5xl mx-auto"
        >
          <span className="truncate">
            Cloud sync paused (saved locally on this device): {syncError}
          </span>
        </div>
      )}
    </header>
  );
}
