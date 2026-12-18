import { useEffect, useRef, useState } from 'react';
import {
  Bell,
  Calendar,
  Cloud,
  Download,
  ExternalLink,
  ListTodo,
  Lock,
  LogOut,
  MapPin,
  Mic,
  Plus,
  RefreshCw,
  RotateCcw,
  ShieldCheck,
  ShieldOff,
  Smartphone,
  Trash2,
  Unplug,
  Upload,
  X,
} from 'lucide-react';
import type { useGoogleIntegrations } from '../../hooks/useGoogleIntegrations';
import type { GtdStore } from '../../types/gtd';
import type { SyncStatusBadge } from '../../utils/firestoreSync';
import { getGoogleApiConsoleUrls } from '../../utils/googleApi';
import { DEFAULT_FREQUENT_PLACES } from '../../utils/googleLinks';
import { exportGtdData, parseAndValidateImport } from '../../utils/gtdLogic';
import {
  DEFAULT_REMINDER_SCHEDULE,
  type HookReminderSchedule,
} from '../../utils/hookEngine';
import { validatePassphrase } from '../../utils/privacyLock';
import {
  collectReferencedVoiceNoteIds,
  formatBytesCompact,
} from '../../utils/voiceLogic';
import {
  getVoiceStorageStats,
  pruneOrphanedVoiceBlobs,
} from '../../utils/voiceStorage';
import { GoogleSyncAlert } from '../GoogleSyncBanner';
import { PWAInstallButton } from '../PWAInstallButton';

interface SettingsPanelProps {
  store: GtdStore;
  ownerUid?: string;
  userEmail: string;
  syncStatus: SyncStatusBadge;
  onSignOut: () => void;
  lockEnabled: boolean;
  lockHint?: string;
  onEnableLock: (passphrase: string, hint?: string) => Promise<void>;
  onChangeLock: (
    currentPassphrase: string,
    newPassphrase: string,
    hint?: string
  ) => Promise<{ ok: true } | { ok: false; error: string }>;
  onDisableLock: (
    currentPassphrase: string
  ) => Promise<{ ok: true } | { ok: false; error: string }>;
  onLockNow: () => void;
  onImport: (data: GtdStore) => void;
  onResetFresh: () => void;
  onResetSample: () => void;
  google: ReturnType<typeof useGoogleIntegrations>;
  isGuest?: boolean;
  onSignInFromGuest?: () => void;
  frequentPlaces?: string[];
  onSaveFrequentPlaces?: (places: string[]) => void;
  reminderSchedule?: HookReminderSchedule;
  onSaveReminderSchedule?: (next: HookReminderSchedule) => void;
}

export function SettingsPanel({
  store,
  ownerUid,
  userEmail,
  syncStatus,
  onSignOut,
  lockEnabled,
  lockHint,
  onEnableLock,
  onChangeLock,
  onDisableLock,
  onLockNow,
  onImport,
  onResetFresh,
  onResetSample,
  google,
  isGuest = false,
  onSignInFromGuest,
  frequentPlaces = DEFAULT_FREQUENT_PLACES,
  onSaveFrequentPlaces,
  reminderSchedule = DEFAULT_REMINDER_SCHEDULE,
  onSaveReminderSchedule,
}: SettingsPanelProps) {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [newPlaceInput, setNewPlaceInput] = useState('');
  const [notifFeedback, setNotifFeedback] = useState('');
  const [statusMsg, setStatusMsg] = useState<{
    type: 'success' | 'error';
    text: string;
  } | null>(null);
  const [confirmMode, setConfirmMode] = useState<'none' | 'fresh' | 'sample'>('none');

  // Privacy Lock form state
  const [newPin, setNewPin] = useState('');
  const [confirmPin, setConfirmPin] = useState('');
  const [hintInput, setHintInput] = useState(lockHint ?? '');
  const [currentPin, setCurrentPin] = useState('');
  const [lockMode, setLockMode] = useState<'idle' | 'change' | 'disable'>('idle');
  const [lockFeedback, setLockFeedback] = useState<{
    type: 'success' | 'error';
    text: string;
  } | null>(null);
  const [voiceStats, setVoiceStats] = useState<{
    count: number;
    totalBytes: number;
  }>({ count: 0, totalBytes: 0 });
  const [voiceFeedback, setVoiceFeedback] = useState<string | null>(null);

  useEffect(() => {
    void getVoiceStorageStats(ownerUid).then(setVoiceStats);
  }, [ownerUid, store]);

  const handlePruneVoiceNotes = async () => {
    const referenced = collectReferencedVoiceNoteIds(store);
    const removed = await pruneOrphanedVoiceBlobs(referenced, ownerUid);
    const nextStats = await getVoiceStorageStats(ownerUid);
    setVoiceStats(nextStats);
    setVoiceFeedback(
      removed > 0
        ? `Removed ${removed} unused audio ${removed === 1 ? 'clip' : 'clips'} from this device.`
        : 'All stored audio clips are currently in use.'
    );
  };

  const handleExport = () => {
    const json = exportGtdData(store);
    const blob = new Blob([json], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `clearmind-gtd-backup-${new Date().toISOString().slice(0, 10)}.json`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
    setStatusMsg({ type: 'success', text: 'Backup (.json) downloaded.' });
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const content = String(reader.result || '');
      const res = parseAndValidateImport(content);
      if (res.ok) {
        onImport(res.data);
        setStatusMsg({
          type: 'success',
          text: 'Backup restored successfully.',
        });
      } else {
        setStatusMsg({ type: 'error', text: res.error });
      }
      if (fileInputRef.current) fileInputRef.current.value = '';
    };
    reader.readAsText(file);
  };

  const handleEnableLockSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLockFeedback(null);
    const valid = validatePassphrase(newPin);
    if (!valid.ok) {
      setLockFeedback({ type: 'error', text: valid.error });
      return;
    }
    if (newPin !== confirmPin) {
      setLockFeedback({
        type: 'error',
        text: 'PIN / passphrase entries do not match.',
      });
      return;
    }
    await onEnableLock(newPin, hintInput.trim() || undefined);
    setNewPin('');
    setConfirmPin('');
    setLockFeedback({
      type: 'success',
      text: 'Personal Privacy Lock enabled (SHA-256 hash saved locally).',
    });
  };

  const handleChangeLockSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLockFeedback(null);
    const valid = validatePassphrase(newPin);
    if (!valid.ok) {
      setLockFeedback({ type: 'error', text: valid.error });
      return;
    }
    if (newPin !== confirmPin) {
      setLockFeedback({
        type: 'error',
        text: 'New PIN / passphrase entries do not match.',
      });
      return;
    }
    const res = await onChangeLock(currentPin, newPin, hintInput.trim() || undefined);
    if (!res.ok) {
      setLockFeedback({ type: 'error', text: res.error });
      return;
    }
    setCurrentPin('');
    setNewPin('');
    setConfirmPin('');
    setLockMode('idle');
    setLockFeedback({ type: 'success', text: 'Privacy Lock updated.' });
  };

  const handleDisableLockSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLockFeedback(null);
    const res = await onDisableLock(currentPin);
    if (!res.ok) {
      setLockFeedback({ type: 'error', text: res.error });
      return;
    }
    setCurrentPin('');
    setHintInput('');
    setLockMode('idle');
    setLockFeedback({ type: 'success', text: 'Privacy Lock turned off.' });
  };

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-xl font-semibold text-[#F5F5F5]">
          Backup, Sync &amp; Privacy
        </h2>
        <p className="text-xs text-[#A3A3A3] mt-0.5">
          Real-time Cloud Firestore sync with offline caching, plus extra JSON backup and PIN lock controls.
        </p>
      </div>

      {statusMsg && (
        <div
          role={statusMsg.type === 'error' ? 'alert' : 'status'}
          className={`p-3.5 rounded-xl border text-xs ${
            statusMsg.type === 'success'
              ? 'bg-[#34D399]/10 border-[#34D399]/40 text-[#34D399]'
              : 'bg-[#FB7185]/10 border-[#FB7185]/40 text-[#FB7185]'
          }`}
        >
          {statusMsg.text}
        </div>
      )}

      {/* Real-Time Google Cloud Sync */}
      <section className="p-5 rounded-2xl bg-[#0D0D0D] border border-[#262626] space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h3 className="text-sm font-semibold text-[#F5F5F5] flex items-center gap-2">
              <Cloud className="w-4 h-4 text-[#E5E5E5]" aria-hidden="true" />
              <span>Real-Time Cloud Sync (Firebase)</span>
            </h3>
            {isGuest ? (
              <p className="text-xs text-[#A3A3A3] mt-0.5">
                Running in <span className="text-[#38BDF8] font-medium">Live Demo Mode</span> — saved locally on this device. Sign in with Google anytime to enable encrypted cloud sync.
              </p>
            ) : (
              <p className="text-xs text-[#A3A3A3] mt-0.5">
                Signed in as{' '}
                <span className="font-mono text-[#F5F5F5]">{userEmail}</span> · Status:{' '}
                <span className="text-[#34D399] font-medium">{syncStatus.label}</span>
              </p>
            )}
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {isGuest && onSignInFromGuest && (
              <button
                type="button"
                onClick={onSignInFromGuest}
                className="min-h-[40px] px-3.5 py-1.5 rounded-xl bg-[#E5E5E5] border border-[#E5E5E5] text-xs font-semibold text-[#000000] hover:border-[#38BDF8] hover:bg-[#38BDF8]/10 hover:text-[#F5F5F5] transition-colors inline-flex items-center gap-1.5 whitespace-nowrap"
              >
                <span>Sign in with Google</span>
              </button>
            )}
            <button
              type="button"
              onClick={onSignOut}
              className="min-h-[40px] px-3.5 py-1.5 rounded-xl bg-[#181818] border border-[#262626] text-xs font-medium text-[#F5F5F5] hover:border-[#38BDF8] hover:bg-[#38BDF8]/10 transition-colors inline-flex items-center gap-1.5 whitespace-nowrap"
            >
              <LogOut className="w-3.5 h-3.5" aria-hidden="true" />
              <span>{isGuest ? 'Exit Demo' : 'Sign Out'}</span>
            </button>
          </div>
        </div>
      </section>

      {/* Google Calendar & Google Tasks Integration */}
      <section className="p-5 rounded-2xl bg-[#0D0D0D] border border-[#262626] space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h3 className="text-sm font-semibold text-[#F5F5F5] flex items-center gap-2">
              <Calendar className="w-4 h-4 text-[#FB7185]" aria-hidden="true" />
              <span>Google Calendar &amp; Google Tasks</span>
            </h3>
            <p className="text-xs text-[#A3A3A3] mt-0.5">
              {google.connected ? (
                <>
                  Connected as{' '}
                  <span className="font-mono text-[#F5F5F5]">
                    {google.connectedEmail}
                  </span>{' '}
                  ·{' '}
                  <span className="text-[#34D399]">
                    {google.syncState === 'syncing'
                      ? 'Syncing...'
                      : google.lastSummary || 'Ready'}
                  </span>
                </>
              ) : (
                'Sync Hard Landscape events with Google Calendar, capture Google Tasks into Inbox, and sync Next Actions two-way.'
              )}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {google.connected ? (
              <>
                <button
                  type="button"
                  onClick={() => void google.syncNow('all')}
                  disabled={google.syncState === 'syncing'}
                  className="min-h-[40px] px-3.5 py-1.5 rounded-xl bg-[#E5E5E5] border border-[#E5E5E5] text-[#000000] text-xs font-semibold hover:border-[#38BDF8] hover:bg-[#38BDF8]/10 hover:text-[#F5F5F5] disabled:opacity-60 transition-colors inline-flex items-center gap-1.5 whitespace-nowrap"
                >
                  <RefreshCw
                    className={`w-3.5 h-3.5 ${
                      google.syncState === 'syncing' ? 'animate-spin' : ''
                    }`}
                    aria-hidden="true"
                  />
                  <span>
                    {google.syncState === 'syncing' ? 'Syncing...' : 'Sync Now'}
                  </span>
                </button>
                <button
                  type="button"
                  onClick={google.disconnect}
                  className="min-h-[40px] px-3.5 py-1.5 rounded-xl bg-[#181818] border border-[#262626] text-xs font-medium text-[#A3A3A3] hover:text-[#F5F5F5] hover:border-[#38BDF8] hover:bg-[#38BDF8]/10 transition-colors inline-flex items-center gap-1.5 whitespace-nowrap"
                >
                  <Unplug className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Disconnect</span>
                </button>
              </>
            ) : (
              <button
                type="button"
                onClick={() =>
                  isGuest && onSignInFromGuest
                    ? onSignInFromGuest()
                    : void google.connect()
                }
                disabled={google.connecting}
                className="min-h-[40px] px-4 py-1.5 rounded-xl bg-[#E5E5E5] border border-[#E5E5E5] text-[#000000] text-xs font-semibold hover:border-[#38BDF8] hover:bg-[#38BDF8]/10 hover:text-[#F5F5F5] disabled:opacity-60 transition-colors inline-flex items-center gap-1.5 whitespace-nowrap"
              >
                <Calendar className="w-3.5 h-3.5" aria-hidden="true" />
                <span>
                  {google.connecting
                    ? 'Connecting...'
                    : isGuest
                    ? 'Sign in to Connect Google'
                    : 'Connect Google Calendar & Tasks'}
                </span>
              </button>
            )}
          </div>
        </div>

        <GoogleSyncAlert
          syncError={google.syncError}
          errorHelpUrl={google.errorHelpUrl}
          connected={google.connected}
          connecting={google.connecting}
          onConnect={() =>
            isGuest && onSignInFromGuest
              ? onSignInFromGuest()
              : void google.connect()
          }
          onRetry={() => void google.syncNow('all')}
        />

        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          {/* Google Calendar card */}
          <div className="p-4 rounded-xl bg-[#000000] border border-[#262626] space-y-3">
            <label className="flex items-start gap-2.5 cursor-pointer">
              <input
                type="checkbox"
                checked={google.config.calendarEnabled}
                onChange={(e) =>
                  google.updateConfig({ calendarEnabled: e.target.checked })
                }
                className="mt-0.5 rounded border-[#262626] bg-[#0D0D0D] accent-[#FB7185]"
              />
              <div>
                <span className="block text-xs font-semibold text-[#F5F5F5]">
                  Google Calendar ↔ Hard Landscape
                </span>
                <span className="block text-[11px] text-[#A3A3A3] mt-0.5">
                  Two-way sync for Today &amp; Tomorrow&apos;s appointments, day actions, and optional Tickler reminders.
                </span>
              </div>
            </label>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <div>
                <label
                  htmlFor="gcal-select"
                  className="block text-[11px] text-[#A3A3A3] mb-1"
                >
                  Calendar
                </label>
                <select
                  id="gcal-select"
                  value={google.config.calendarId}
                  onChange={(e) =>
                    google.updateConfig({ calendarId: e.target.value })
                  }
                  disabled={!google.config.calendarEnabled}
                  className="w-full min-h-[38px] px-2.5 py-1.5 rounded-lg bg-[#0D0D0D] border border-[#262626] text-xs text-[#F5F5F5] disabled:opacity-50"
                >
                  <option value="primary">Primary Calendar</option>
                  {google.calendars
                    .filter((c) => !c.primary && c.id !== 'primary')
                    .map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.summary}
                      </option>
                    ))}
                </select>
              </div>
              <div>
                <label
                  htmlFor="gcal-window"
                  className="block text-[11px] text-[#A3A3A3] mb-1"
                >
                  Sync Window
                </label>
                <select
                  id="gcal-window"
                  value={google.config.calendarLookaheadDays}
                  onChange={(e) =>
                    google.updateConfig({
                      calendarLookaheadDays: Number(e.target.value),
                    })
                  }
                  disabled={!google.config.calendarEnabled}
                  className="w-full min-h-[38px] px-2.5 py-1.5 rounded-lg bg-[#0D0D0D] border border-[#262626] text-xs text-[#F5F5F5] disabled:opacity-50"
                >
                  <option value={1}>Today &amp; Tomorrow only (Default)</option>
                  <option value={7}>Today + 7 days</option>
                  <option value={14}>Today + 14 days</option>
                  <option value={30}>Today + 30 days</option>
                </select>
              </div>
            </div>
          </div>

          {/* Google Tasks card */}
          <div className="p-4 rounded-xl bg-[#000000] border border-[#262626] space-y-3">
            <label className="flex items-start gap-2.5 cursor-pointer">
              <input
                type="checkbox"
                checked={google.config.tasksInboxEnabled}
                onChange={(e) =>
                  google.updateConfig({ tasksInboxEnabled: e.target.checked })
                }
                className="mt-0.5 rounded border-[#262626] bg-[#0D0D0D] accent-[#38BDF8]"
              />
              <div>
                <span className="block text-xs font-semibold text-[#F5F5F5] flex items-center gap-1.5">
                  <ListTodo className="w-3.5 h-3.5 text-[#38BDF8]" aria-hidden="true" />
                  <span>Google Tasks → ClearMind Inbox</span>
                </span>
                <span className="block text-[11px] text-[#A3A3A3] mt-0.5">
                  {google.config.calendarLookaheadDays <= 1
                    ? 'Only Today & Tomorrow dated Google Tasks are synced by default.'
                    : `Syncing Google Tasks due within Today + ${google.config.calendarLookaheadDays} days.`}
                </span>
              </div>
            </label>

            <div>
              <label
                htmlFor="gtask-source-select"
                className="block text-[11px] text-[#A3A3A3] mb-1"
              >
                Capture Source Task List
              </label>
              <select
                id="gtask-source-select"
                value={google.config.sourceTaskListId}
                onChange={(e) =>
                  google.updateConfig({ sourceTaskListId: e.target.value })
                }
                disabled={!google.config.tasksInboxEnabled}
                className="w-full min-h-[38px] px-2.5 py-1.5 rounded-lg bg-[#0D0D0D] border border-[#262626] text-xs text-[#F5F5F5] disabled:opacity-50"
              >
                <option value="@default">My Tasks (Default)</option>
                {google.taskLists
                  .filter(
                    (l) => l.id !== google.config.nextActionsTaskListId
                  )
                  .map((l) => (
                    <option key={l.id} value={l.id}>
                      {l.title}
                    </option>
                  ))}
              </select>
            </div>

            <div className="space-y-2">
              <label className="flex items-center gap-2 text-[11px] text-[#A3A3A3] cursor-pointer">
                <input
                  type="checkbox"
                  checked={google.config.includeUndatedGoogleTasks}
                  onChange={(e) =>
                    google.updateConfig({
                      includeUndatedGoogleTasks: e.target.checked,
                    })
                  }
                  disabled={
                    !google.config.tasksInboxEnabled &&
                    !google.config.tasksNextActionsEnabled
                  }
                  className="rounded border-[#262626] bg-[#0D0D0D] accent-[#38BDF8]"
                />
                <span>Also capture undated Google Tasks to Inbox</span>
              </label>

              <label className="flex items-center gap-2 text-[11px] text-[#A3A3A3] cursor-pointer">
                <input
                  type="checkbox"
                  checked={google.config.archiveImportedInboxTasks}
                  onChange={(e) =>
                    google.updateConfig({
                      archiveImportedInboxTasks: e.target.checked,
                    })
                  }
                  disabled={!google.config.tasksInboxEnabled}
                  className="rounded border-[#262626] bg-[#0D0D0D] accent-[#38BDF8]"
                />
                <span>Mark captured tasks completed in source list</span>
              </label>
            </div>

            <div className="pt-2 border-t border-[#262626]">
              <label className="flex items-start gap-2.5 cursor-pointer">
                <input
                  type="checkbox"
                  checked={google.config.tasksNextActionsEnabled}
                  onChange={(e) =>
                    google.updateConfig({
                      tasksNextActionsEnabled: e.target.checked,
                    })
                  }
                  className="mt-0.5 rounded border-[#262626] bg-[#0D0D0D] accent-[#34D399]"
                />
                <div>
                  <span className="block text-xs font-semibold text-[#F5F5F5]">
                    Next Actions ↔ &ldquo;{google.config.nextActionsListTitle}&rdquo;
                  </span>
                  <span className="block text-[11px] text-[#A3A3A3] mt-0.5">
                    Two-way completion sync for your active GTD Next Actions across Google Calendar &amp; mobile.
                  </span>
                </div>
              </label>
            </div>
          </div>
        </div>

        <details className="text-xs text-[#A3A3A3]">
          <summary className="cursor-pointer hover:text-[#F5F5F5] select-none">
            Google Cloud API prerequisites (for project owners &amp; self-hosting)
          </summary>
          <div className="mt-2 p-3 rounded-xl bg-[#000000] border border-[#262626] space-y-1.5 text-[11px]">
            <p>
              Ensure both APIs are enabled on your Google Cloud project (
              <span className="font-mono text-[#F5F5F5]">
                {getGoogleApiConsoleUrls().projectId}
              </span>
              ) and your OAuth consent screen allows Calendar &amp; Tasks scopes (set Publishing status to <strong className="text-[#F5F5F5]">In production</strong> or list external testers under Test Users so other people can connect their Google accounts):
            </p>
            <div className="flex flex-wrap gap-x-4 gap-y-1 pt-0.5">
              <a
                href={getGoogleApiConsoleUrls().calendarApiUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 text-[#38BDF8] hover:underline"
              >
                <span>Enable Google Calendar API</span>
                <ExternalLink className="w-3 h-3" aria-hidden="true" />
              </a>
              <a
                href={getGoogleApiConsoleUrls().tasksApiUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 text-[#38BDF8] hover:underline"
              >
                <span>Enable Google Tasks API</span>
                <ExternalLink className="w-3 h-3" aria-hidden="true" />
              </a>
              <a
                href={getGoogleApiConsoleUrls().consentScreenUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 text-[#38BDF8] hover:underline"
              >
                <span>OAuth Consent Screen</span>
                <ExternalLink className="w-3 h-3" aria-hidden="true" />
              </a>
            </div>
          </div>
        </details>
      </section>

      {/* Extra JSON Backup (Export / Import) */}
      <section className="p-5 rounded-2xl bg-[#0D0D0D] border border-[#262626] space-y-4">
        <div>
          <h3 className="text-sm font-semibold text-[#F5F5F5]">
            Extra Local Backup (.json)
          </h3>
          <p className="text-xs text-[#A3A3A3] mt-0.5">
            Download an archive snapshot or restore from a <span className="font-mono text-[#F5F5F5]">.json</span> file anytime. Imported data syncs automatically to the cloud.
          </p>
        </div>

        <div className="flex flex-wrap gap-3">
          <button
            type="button"
            onClick={handleExport}
            className="min-h-[44px] px-4 py-2 rounded-xl bg-[#E5E5E5] border border-[#E5E5E5] text-[#000000] text-xs font-semibold hover:border-[#38BDF8] hover:bg-[#38BDF8]/10 hover:text-[#F5F5F5] transition-colors inline-flex items-center gap-2 whitespace-nowrap"
          >
            <Download className="w-4 h-4" aria-hidden="true" />
            <span>Export Backup (.json)</span>
          </button>

          <input
            ref={fileInputRef}
            type="file"
            accept="application/json,.json"
            onChange={handleFileChange}
            className="hidden"
            aria-label="Import backup file"
          />
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="min-h-[44px] px-4 py-2 rounded-xl bg-[#181818] border border-[#262626] text-xs font-medium text-[#F5F5F5] hover:border-[#38BDF8] hover:bg-[#38BDF8]/10 transition-colors inline-flex items-center gap-2 whitespace-nowrap"
          >
            <Upload className="w-4 h-4 text-[#E5E5E5]" aria-hidden="true" />
            <span>Import Backup (.json)</span>
          </button>
        </div>
      </section>

      {/* Personal Privacy Lock */}
      <section className="p-5 rounded-2xl bg-[#0D0D0D] border border-[#262626] space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h3 className="text-sm font-semibold text-[#F5F5F5] flex items-center gap-2">
              <Lock className="w-4 h-4 text-[#E5E5E5]" aria-hidden="true" />
              <span>Personal Privacy Lock</span>
            </h3>
            <p className="text-xs text-[#A3A3A3] mt-0.5">
              Require a PIN or passphrase on startup. Only a local SHA-256 hash is stored—never your plaintext secret.
            </p>
          </div>
          {lockEnabled && (
            <button
              type="button"
              onClick={onLockNow}
              className="min-h-[40px] px-3.5 py-1.5 rounded-xl bg-[#181818] border border-[#262626] text-xs font-medium text-[#F5F5F5] hover:border-[#38BDF8] hover:bg-[#38BDF8]/10 transition-colors inline-flex items-center gap-1.5 whitespace-nowrap"
            >
              <Lock className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Lock Now</span>
            </button>
          )}
        </div>

        {lockFeedback && (
          <div
            role={lockFeedback.type === 'error' ? 'alert' : 'status'}
            className={`p-3 rounded-xl border text-xs ${
              lockFeedback.type === 'success'
                ? 'bg-[#34D399]/10 border-[#34D399]/40 text-[#34D399]'
                : 'bg-[#FB7185]/10 border-[#FB7185]/40 text-[#FB7185]'
            }`}
          >
            {lockFeedback.text}
          </div>
        )}

        {!lockEnabled ? (
          <form onSubmit={handleEnableLockSubmit} className="space-y-3">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label
                  htmlFor="lock-new-pin"
                  className="block text-xs font-medium text-[#A3A3A3] mb-1"
                >
                  New PIN or Passphrase
                </label>
                <input
                  id="lock-new-pin"
                  type="password"
                  value={newPin}
                  onChange={(e) => setNewPin(e.target.value)}
                  placeholder="At least 4 characters"
                  className="w-full min-h-[44px] px-3 py-2 rounded-xl bg-[#000000] border border-[#262626] text-sm text-[#F5F5F5] placeholder-[#A3A3A3]/60 focus:outline-none focus:border-[#E5E5E5]"
                />
              </div>
              <div>
                <label
                  htmlFor="lock-confirm-pin"
                  className="block text-xs font-medium text-[#A3A3A3] mb-1"
                >
                  Confirm PIN or Passphrase
                </label>
                <input
                  id="lock-confirm-pin"
                  type="password"
                  value={confirmPin}
                  onChange={(e) => setConfirmPin(e.target.value)}
                  placeholder="Re-enter PIN or passphrase"
                  className="w-full min-h-[44px] px-3 py-2 rounded-xl bg-[#000000] border border-[#262626] text-sm text-[#F5F5F5] placeholder-[#A3A3A3]/60 focus:outline-none focus:border-[#E5E5E5]"
                />
              </div>
            </div>
            <div>
              <label
                htmlFor="lock-hint"
                className="block text-xs font-medium text-[#A3A3A3] mb-1"
              >
                Optional Hint
              </label>
              <input
                id="lock-hint"
                type="text"
                value={hintInput}
                onChange={(e) => setHintInput(e.target.value)}
                placeholder="Reminder visible on lock screen (optional)"
                className="w-full min-h-[44px] px-3 py-2 rounded-xl bg-[#000000] border border-[#262626] text-sm text-[#F5F5F5] placeholder-[#A3A3A3]/60 focus:outline-none focus:border-[#E5E5E5]"
              />
            </div>
            <button
              type="submit"
              className="min-h-[44px] px-4 py-2 rounded-xl bg-[#181818] border border-[#262626] text-xs font-semibold text-[#F5F5F5] hover:border-[#38BDF8] hover:bg-[#38BDF8]/10 transition-colors inline-flex items-center gap-2 whitespace-nowrap"
            >
              <ShieldCheck className="w-4 h-4 text-[#34D399]" aria-hidden="true" />
              <span>Enable Privacy Lock</span>
            </button>
          </form>
        ) : lockMode === 'idle' ? (
          <div className="flex flex-wrap items-center justify-between gap-3 p-3.5 rounded-xl bg-[#000000] border border-[#262626]">
            <div className="flex items-center gap-2 text-xs text-[#34D399]">
              <ShieldCheck className="w-4 h-4 shrink-0" aria-hidden="true" />
              <span>
                Privacy Lock is active
                {lockHint ? ` · Hint: "${lockHint}"` : ''}
              </span>
            </div>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => {
                  setLockFeedback(null);
                  setLockMode('change');
                }}
                className="min-h-[40px] px-3 py-1.5 rounded-lg bg-[#0D0D0D] border border-[#262626] text-xs font-medium text-[#F5F5F5] hover:border-[#38BDF8] hover:bg-[#38BDF8]/10 transition-colors"
              >
                Change PIN
              </button>
              <button
                type="button"
                onClick={() => {
                  setLockFeedback(null);
                  setLockMode('disable');
                }}
                className="min-h-[40px] px-3 py-1.5 rounded-lg bg-[#0D0D0D] border border-[#FB7185]/40 text-xs font-medium text-[#FB7185] hover:border-[#38BDF8] hover:bg-[#38BDF8]/10 transition-colors inline-flex items-center gap-1.5"
              >
                <ShieldOff className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Turn Off</span>
              </button>
            </div>
          </div>
        ) : lockMode === 'change' ? (
          <form
            onSubmit={handleChangeLockSubmit}
            className="p-4 rounded-xl bg-[#000000] border border-[#262626] space-y-3"
          >
            <div>
              <label
                htmlFor="lock-current-change"
                className="block text-xs font-medium text-[#A3A3A3] mb-1"
              >
                Current PIN or Passphrase
              </label>
              <input
                id="lock-current-change"
                type="password"
                value={currentPin}
                onChange={(e) => setCurrentPin(e.target.value)}
                className="w-full min-h-[44px] px-3 py-2 rounded-xl bg-[#0D0D0D] border border-[#262626] text-sm text-[#F5F5F5] focus:outline-none focus:border-[#E5E5E5]"
              />
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label
                  htmlFor="lock-next-pin"
                  className="block text-xs font-medium text-[#A3A3A3] mb-1"
                >
                  New PIN or Passphrase
                </label>
                <input
                  id="lock-next-pin"
                  type="password"
                  value={newPin}
                  onChange={(e) => setNewPin(e.target.value)}
                  className="w-full min-h-[44px] px-3 py-2 rounded-xl bg-[#0D0D0D] border border-[#262626] text-sm text-[#F5F5F5] focus:outline-none focus:border-[#E5E5E5]"
                />
              </div>
              <div>
                <label
                  htmlFor="lock-next-confirm"
                  className="block text-xs font-medium text-[#A3A3A3] mb-1"
                >
                  Confirm New
                </label>
                <input
                  id="lock-next-confirm"
                  type="password"
                  value={confirmPin}
                  onChange={(e) => setConfirmPin(e.target.value)}
                  className="w-full min-h-[44px] px-3 py-2 rounded-xl bg-[#0D0D0D] border border-[#262626] text-sm text-[#F5F5F5] focus:outline-none focus:border-[#E5E5E5]"
                />
              </div>
            </div>
            <div className="flex flex-wrap gap-2">
              <button
                type="submit"
                className="min-h-[40px] px-4 py-1.5 rounded-xl bg-[#E5E5E5] border border-[#E5E5E5] text-[#000000] text-xs font-semibold hover:border-[#38BDF8] hover:bg-[#38BDF8]/10 hover:text-[#F5F5F5] transition-colors"
              >
                Save New PIN
              </button>
              <button
                type="button"
                onClick={() => {
                  setLockMode('idle');
                  setCurrentPin('');
                  setNewPin('');
                  setConfirmPin('');
                }}
                className="min-h-[40px] px-3.5 py-1.5 rounded-xl border border-transparent text-xs text-[#A3A3A3] hover:text-[#F5F5F5] hover:border-[#38BDF8] hover:bg-[#38BDF8]/10 transition-colors"
              >
                Cancel
              </button>
            </div>
          </form>
        ) : (
          <form
            onSubmit={handleDisableLockSubmit}
            className="p-4 rounded-xl bg-[#000000] border border-[#262626] space-y-3"
          >
            <div>
              <label
                htmlFor="lock-current-disable"
                className="block text-xs font-medium text-[#A3A3A3] mb-1"
              >
                Confirm Current PIN or Passphrase to Disable
              </label>
              <input
                id="lock-current-disable"
                type="password"
                value={currentPin}
                onChange={(e) => setCurrentPin(e.target.value)}
                className="w-full min-h-[44px] px-3 py-2 rounded-xl bg-[#0D0D0D] border border-[#262626] text-sm text-[#F5F5F5] focus:outline-none focus:border-[#E5E5E5]"
              />
            </div>
            <div className="flex flex-wrap gap-2">
              <button
                type="submit"
                className="min-h-[40px] px-4 py-1.5 rounded-xl bg-[#FB7185] text-[#000000] text-xs font-semibold"
              >
                Confirm Disable
              </button>
              <button
                type="button"
                onClick={() => {
                  setLockMode('idle');
                  setCurrentPin('');
                }}
                className="min-h-[40px] px-3.5 py-1.5 rounded-xl border border-transparent text-xs text-[#A3A3A3] hover:text-[#F5F5F5] hover:border-[#38BDF8] hover:bg-[#38BDF8]/10 transition-colors"
              >
                Cancel
              </button>
            </div>
          </form>
        )}
      </section>

      {/* Install App (PWA) */}
      <section className="p-5 rounded-2xl bg-[#0D0D0D] border border-[#262626] space-y-4">
        <div>
          <h3 className="text-sm font-semibold text-[#F5F5F5] flex items-center gap-2">
            <Smartphone className="w-4 h-4 text-[#E5E5E5]" aria-hidden="true" />
            <span>Install App (Windows &amp; Android PWA)</span>
          </h3>
          <p className="text-xs text-[#A3A3A3] mt-0.5">
            Install ClearMind GTD to your Windows desktop or Android home screen for standalone offline access.
          </p>
        </div>

        <PWAInstallButton variant="card" />
      </section>

      {/* Voice Notes Local Storage */}
      <section className="p-5 rounded-2xl bg-[#0D0D0D] border border-[#262626] space-y-3">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h3 className="text-sm font-semibold text-[#F5F5F5] flex items-center gap-2">
              <Mic className="w-4 h-4 text-[#E5E5E5]" aria-hidden="true" />
              <span>Voice Notes (Device Audio Cache)</span>
            </h3>
            <p className="text-xs text-[#A3A3A3] mt-0.5">
              Voice transcripts sync to Cloud Firestore. Recorded audio clips are saved locally in IndexedDB ({' '}
              <span className="font-mono text-[#F5F5F5]">
                {voiceStats.count} {voiceStats.count === 1 ? 'clip' : 'clips'} ·{' '}
                {formatBytesCompact(voiceStats.totalBytes)}
              </span>
              ).
            </p>
          </div>
          <button
            type="button"
            onClick={() => void handlePruneVoiceNotes()}
            className="min-h-[40px] px-3.5 py-1.5 rounded-xl bg-[#181818] border border-[#262626] text-xs font-medium text-[#F5F5F5] hover:border-[#38BDF8] hover:bg-[#38BDF8]/10 transition-colors whitespace-nowrap"
          >
            Clean Up Unused Audio
          </button>
        </div>
        {voiceFeedback && (
          <p className="text-xs text-[#34D399]" role="status">
            {voiceFeedback}
          </p>
        )}
      </section>

      {/* Frequent @Errands Places */}
      {onSaveFrequentPlaces && (
        <section className="p-5 rounded-2xl bg-[#0D0D0D] border border-[#262626] space-y-3">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <h3 className="text-sm font-semibold text-[#F5F5F5] flex items-center gap-2">
                <MapPin className="w-4 h-4 text-[#FBBF24]" aria-hidden="true" />
                <span>Frequent @Errands Places (Google Maps)</span>
              </h3>
              <p className="text-xs text-[#A3A3A3] mt-0.5">
                Quick 1-tap place chips shown in Quick Capture, Clarify, and @Errands filters.
              </p>
            </div>
            <button
              type="button"
              onClick={() => onSaveFrequentPlaces(DEFAULT_FREQUENT_PLACES)}
              className="min-h-[36px] px-3 py-1 rounded-xl bg-[#181818] border border-[#262626] text-xs font-medium text-[#A3A3A3] hover:text-[#F5F5F5] hover:border-[#38BDF8] hover:bg-[#38BDF8]/10 transition-colors whitespace-nowrap shrink-0"
            >
              Reset Defaults
            </button>
          </div>

          <div className="flex flex-wrap gap-1.5">
            {frequentPlaces.map((place) => (
              <span
                key={place}
                className="inline-flex items-center gap-1.5 px-3 py-1 rounded-xl bg-[#000000] border border-[#262626] text-xs text-[#F5F5F5]"
              >
                <MapPin className="w-3 h-3 text-[#FBBF24]" aria-hidden="true" />
                <span>{place}</span>
                <button
                  type="button"
                  onClick={() =>
                    onSaveFrequentPlaces(
                      frequentPlaces.filter((p) => p !== place)
                    )
                  }
                  aria-label={`Remove frequent place ${place}`}
                  className="text-[#A3A3A3] hover:text-[#FB7185]"
                >
                  <X className="w-3 h-3" aria-hidden="true" />
                </button>
              </span>
            ))}
          </div>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              const clean = newPlaceInput.trim();
              if (!clean) return;
              if (!frequentPlaces.some((p) => p.toLowerCase() === clean.toLowerCase())) {
                onSaveFrequentPlaces([...frequentPlaces, clean]);
              }
              setNewPlaceInput('');
            }}
            className="flex gap-2"
          >
            <input
              type="text"
              value={newPlaceInput}
              onChange={(e) => setNewPlaceInput(e.target.value)}
              placeholder="Add place (e.g., Post Office, Gym, Hardware Store)..."
              aria-label="New frequent place"
              className="flex-1 min-h-[40px] px-3 py-1.5 rounded-xl bg-[#000000] border border-[#262626] text-xs text-[#F5F5F5] placeholder-[#A3A3A3]/60"
            />
            <button
              type="submit"
              className="min-h-[40px] px-3.5 py-1.5 rounded-xl bg-[#181818] border border-[#262626] text-xs font-medium text-[#F5F5F5] hover:border-[#38BDF8] hover:bg-[#38BDF8]/10 transition-colors inline-flex items-center gap-1 whitespace-nowrap shrink-0"
            >
              <Plus className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Add Place</span>
            </button>
          </form>
        </section>
      )}

      {/* Ethical Daily Rhythm & Opt-in Reminders */}
      {onSaveReminderSchedule && (
        <section className="p-5 rounded-2xl bg-[#0D0D0D] border border-[#262626] space-y-4">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <h3 className="text-sm font-semibold text-[#F5F5F5] flex items-center gap-2">
                <Bell className="w-4 h-4 text-[#38BDF8]" aria-hidden="true" />
                <span>Calm Daily &amp; Weekly Rhythm (Opt-in Triggers)</span>
              </h3>
              <p className="text-xs text-[#A3A3A3] mt-0.5">
                You stay in control — gentle nudges with zero guilt or streak penalties.
              </p>
            </div>
            <button
              type="button"
              onClick={async () => {
                if (reminderSchedule.enabled) {
                  onSaveReminderSchedule({
                    ...reminderSchedule,
                    enabled: false,
                  });
                  setNotifFeedback('Daily rhythm nudges paused.');
                  return;
                }
                if (typeof window !== 'undefined' && 'Notification' in window) {
                  const permission = await window.Notification.requestPermission();
                  setNotifFeedback(
                    permission === 'granted'
                      ? 'Opt-in schedule & notifications active.'
                      : 'Opt-in schedule active inside ClearMind.'
                  );
                } else {
                  setNotifFeedback('Opt-in schedule active inside ClearMind.');
                }
                onSaveReminderSchedule({
                  ...reminderSchedule,
                  enabled: true,
                });
              }}
              className={`min-h-[38px] px-3 py-1.5 rounded-xl border text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                reminderSchedule.enabled
                  ? 'bg-[#38BDF8]/15 border-[#38BDF8] text-[#38BDF8]'
                  : 'bg-[#181818] border-[#262626] text-[#F5F5F5] hover:border-[#38BDF8] hover:bg-[#38BDF8]/10'
              }`}
            >
              {reminderSchedule.enabled
                ? 'Schedule Enabled'
                : 'Enable Rhythm Nudges'}
            </button>
          </div>

          {notifFeedback && (
            <p className="text-xs text-[#38BDF8]" role="status">
              {notifFeedback}
            </p>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div className="p-3.5 rounded-xl bg-[#000000] border border-[#262626] space-y-2">
              <label
                htmlFor="hook-morning-time"
                className="block text-xs font-medium text-[#F5F5F5]"
              >
                Morning Today Glance
              </label>
              <input
                id="hook-morning-time"
                type="time"
                value={reminderSchedule.morningTime}
                disabled={!reminderSchedule.enabled}
                onChange={(e) =>
                  onSaveReminderSchedule({
                    ...reminderSchedule,
                    morningTime: e.target.value,
                  })
                }
                className="w-full min-h-[36px] px-2.5 py-1 rounded-lg bg-[#0D0D0D] border border-[#262626] text-xs text-[#F5F5F5] disabled:opacity-50"
              />
            </div>

            <div className="p-3.5 rounded-xl bg-[#000000] border border-[#262626] space-y-2">
              <label
                htmlFor="hook-evening-time"
                className="block text-xs font-medium text-[#F5F5F5]"
              >
                Evening Inbox Sweep
              </label>
              <input
                id="hook-evening-time"
                type="time"
                value={reminderSchedule.eveningSweepTime}
                disabled={!reminderSchedule.enabled}
                onChange={(e) =>
                  onSaveReminderSchedule({
                    ...reminderSchedule,
                    eveningSweepTime: e.target.value,
                  })
                }
                className="w-full min-h-[36px] px-2.5 py-1 rounded-lg bg-[#0D0D0D] border border-[#262626] text-xs text-[#F5F5F5] disabled:opacity-50"
              />
            </div>

            <div className="p-3.5 rounded-xl bg-[#000000] border border-[#262626] space-y-2">
              <label
                htmlFor="hook-review-day"
                className="block text-xs font-medium text-[#F5F5F5]"
              >
                Weekly Review Day
              </label>
              <div className="flex gap-1.5">
                <select
                  id="hook-review-day"
                  value={reminderSchedule.weeklyReviewDay}
                  disabled={!reminderSchedule.enabled}
                  onChange={(e) =>
                    onSaveReminderSchedule({
                      ...reminderSchedule,
                      weeklyReviewDay: Number(e.target.value),
                    })
                  }
                  className="flex-1 min-h-[36px] px-2 py-1 rounded-lg bg-[#0D0D0D] border border-[#262626] text-xs text-[#F5F5F5] disabled:opacity-50"
                >
                  <option value={5}>Friday</option>
                  <option value={6}>Saturday</option>
                  <option value={0}>Sunday</option>
                  <option value={1}>Monday</option>
                </select>
                <input
                  type="time"
                  value={reminderSchedule.weeklyReviewTime}
                  disabled={!reminderSchedule.enabled}
                  onChange={(e) =>
                    onSaveReminderSchedule({
                      ...reminderSchedule,
                      weeklyReviewTime: e.target.value,
                    })
                  }
                  aria-label="Weekly Review time"
                  className="w-24 min-h-[36px] px-2 py-1 rounded-lg bg-[#0D0D0D] border border-[#262626] text-xs text-[#F5F5F5] disabled:opacity-50"
                />
              </div>
            </div>
          </div>
        </section>
      )}

      {/* Reset / Start Fresh */}
      <section className="p-5 rounded-2xl bg-[#0D0D0D] border border-[#262626] space-y-4">
        <div>
          <h3 className="text-sm font-semibold text-[#F5F5F5]">
            Reset / Start Fresh
          </h3>
          <p className="text-xs text-[#A3A3A3] mt-0.5">
            Clear sample entries for an empty workspace, or restore the starter GTD demo dataset.
          </p>
        </div>

        {confirmMode === 'none' ? (
          <div className="flex flex-wrap gap-3">
            <button
              type="button"
              onClick={() => setConfirmMode('fresh')}
              className="min-h-[44px] px-4 py-2 rounded-xl bg-[#181818] border border-[#FB7185]/40 text-xs font-medium text-[#FB7185] hover:border-[#38BDF8] hover:bg-[#38BDF8]/10 transition-colors inline-flex items-center gap-2 whitespace-nowrap"
            >
              <Trash2 className="w-4 h-4" aria-hidden="true" />
              <span>Reset / Start Fresh</span>
            </button>

            <button
              type="button"
              onClick={() => setConfirmMode('sample')}
              className="min-h-[44px] px-4 py-2 rounded-xl bg-[#181818] border border-[#262626] text-xs font-medium text-[#F5F5F5] hover:border-[#38BDF8] hover:bg-[#38BDF8]/10 transition-colors inline-flex items-center gap-2 whitespace-nowrap"
            >
              <RotateCcw className="w-4 h-4" aria-hidden="true" />
              <span>Restore Sample Data</span>
            </button>
          </div>
        ) : (
          <div className="p-4 rounded-xl bg-[#000000] border border-[#262626] space-y-3">
            <p className="text-xs text-[#F5F5F5]">
              {confirmMode === 'fresh'
                ? 'This will clear all items so you can start with a blank GTD workspace. Continue?'
                : 'This will replace your current items with the starter GTD sample data. Continue?'}
            </p>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  if (confirmMode === 'fresh') {
                    onResetFresh();
                    setStatusMsg({
                      type: 'success',
                      text: 'Workspace cleared. Ready for your Mind Sweep!',
                    });
                  } else {
                    onResetSample();
                    setStatusMsg({
                      type: 'success',
                      text: 'Sample GTD data restored.',
                    });
                  }
                  setConfirmMode('none');
                }}
                className="min-h-[40px] px-4 py-1.5 rounded-xl bg-[#FB7185] text-[#000000] text-xs font-semibold"
              >
                Confirm Reset
              </button>
              <button
                type="button"
                onClick={() => setConfirmMode('none')}
                className="min-h-[40px] px-3.5 py-1.5 rounded-xl border border-transparent text-xs text-[#A3A3A3] hover:text-[#F5F5F5] hover:border-[#38BDF8] hover:bg-[#38BDF8]/10 transition-colors"
              >
                Cancel
              </button>
            </div>
          </div>
        )}
      </section>
    </div>
  );
}
