import { ExternalLink, RefreshCw, Unplug } from 'lucide-react';
import type { GoogleSyncRunState } from '../hooks/useGoogleIntegrations';

interface GoogleSyncActionChipProps {
  connected: boolean;
  connecting: boolean;
  enabled: boolean;
  syncState: GoogleSyncRunState;
  connectLabel: string;
  syncLabel: string;
  onConnect: () => void;
  onSync: () => void;
}

export function GoogleSyncActionChip({
  connected,
  connecting,
  enabled,
  syncState,
  connectLabel,
  syncLabel,
  onConnect,
  onSync,
}: GoogleSyncActionChipProps) {
  if (connected && !enabled) {
    return null;
  }

  if (!connected) {
    return (
      <button
        type="button"
        onClick={onConnect}
        disabled={connecting}
        className="min-h-[40px] px-3 py-1.5 rounded-xl bg-[#0D0D0D] border border-[#262626] text-xs font-medium text-[#E5E5E5] hover:border-[#38BDF8] hover:bg-[#38BDF8]/10 disabled:opacity-60 inline-flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0"
      >
        <Unplug className="w-3.5 h-3.5 text-[#38BDF8]" aria-hidden="true" />
        <span>{connecting ? 'Connecting...' : connectLabel}</span>
      </button>
    );
  }

  const syncing = syncState === 'syncing';
  return (
    <button
      type="button"
      onClick={onSync}
      disabled={syncing}
      className="min-h-[40px] px-3 py-1.5 rounded-xl bg-[#0D0D0D] border border-[#262626] text-xs font-medium text-[#E5E5E5] hover:border-[#38BDF8] hover:bg-[#38BDF8]/10 disabled:opacity-60 inline-flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0"
    >
      <RefreshCw
        className={`w-3.5 h-3.5 text-[#34D399] ${syncing ? 'animate-spin' : ''}`}
        aria-hidden="true"
      />
      <span>{syncing ? 'Syncing...' : syncLabel}</span>
    </button>
  );
}

interface GoogleSyncAlertProps {
  syncError: string | null;
  errorHelpUrl: string | null;
  connected: boolean;
  connecting: boolean;
  onConnect: () => void;
  onRetry: () => void;
}

export function GoogleSyncAlert({
  syncError,
  errorHelpUrl,
  connected,
  connecting,
  onConnect,
  onRetry,
}: GoogleSyncAlertProps) {
  if (!syncError) return null;

  return (
    <div
      role="alert"
      className="p-3.5 rounded-2xl bg-[#FB7185]/10 border border-[#FB7185]/40 text-xs text-[#FB7185] flex flex-col sm:flex-row sm:items-center justify-between gap-3"
    >
      <div className="space-y-1 min-w-0">
        <p className="leading-relaxed">{syncError}</p>
        {errorHelpUrl && (
          <a
            href={errorHelpUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1 text-[#38BDF8] hover:underline font-medium"
          >
            <span>Open Google Cloud API Console</span>
            <ExternalLink className="w-3 h-3" aria-hidden="true" />
          </a>
        )}
      </div>

      <button
        type="button"
        onClick={connected ? onRetry : onConnect}
        disabled={connecting}
        className="min-h-[36px] px-3 py-1.5 rounded-lg bg-[#181818] border border-[#262626] text-xs font-medium text-[#F5F5F5] hover:border-[#38BDF8] hover:bg-[#38BDF8]/10 transition-colors whitespace-nowrap shrink-0 self-start sm:self-auto"
      >
        {connected ? 'Retry Sync' : connecting ? 'Connecting...' : 'Reconnect Google'}
      </button>
    </div>
  );
}
