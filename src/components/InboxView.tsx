import { useEffect, useRef, useState } from 'react';
import {
  ArrowRight,
  AudioLines,
  Brain,
  Calendar,
  CheckCircle2,
  ExternalLink,
  Inbox as InboxIcon,
  MapPin,
  Navigation,
  Plus,
  Share2,
  Trash2,
  X,
} from 'lucide-react';
import { MIND_SWEEP_TRIGGERS } from '../data/gtdConstants';
import type { GoogleSyncRunState } from '../hooks/useGoogleIntegrations';
import type { InboxItem, VoiceNoteMeta } from '../types/gtd';
import { buildGoogleMapsDirectionsUrl } from '../utils/googleLinks';
import { formatShortDate } from '../utils/gtdLogic';
import { getInboxZeroReflection } from '../utils/hookEngine';
import { useActionFeedback } from '../hooks/useActionFeedback';
import {
  appendDictatedText,
  buildDefaultVoiceNoteTitle,
  splitMindSweepSpeech,
} from '../utils/voiceLogic';
import { saveVoiceBlob } from '../utils/voiceStorage';
import { GoogleSyncActionChip, GoogleSyncAlert } from './GoogleSyncBanner';
import { VoiceMicButton, VoiceNotePlayer, VoiceNoteRecorder } from './VoiceControls';

interface InboxViewProps {
  inbox: InboxItem[];
  ownerUid?: string;
  clarifiedThisWeek?: number;
  mindSweepOpen: boolean;
  onOpenMindSweep: () => void;
  onCloseMindSweep: () => void;
  onAddToInbox: (text: string, notes?: string, voiceNote?: VoiceNoteMeta) => void;
  onAddManyToInbox: (items: string[]) => void;
  onDeleteInboxItem: (id: string) => void;
  onStartProcess: () => void;
  onBlockWeeklyReview?: () => Promise<
    { ok: boolean; targetDateISO: string; syncedToGoogle: boolean } | void
  >;
  onOpenTickler?: () => void;
  googleConnected: boolean;
  googleConnecting: boolean;
  googleTasksInboxEnabled: boolean;
  googleSyncState: GoogleSyncRunState;
  googleSyncError: string | null;
  googleErrorHelpUrl: string | null;
  onConnectGoogle: () => void;
  onSyncGoogleTasks: () => void;
  onShareInboxZero?: () => void;
}

export function InboxView({
  inbox,
  ownerUid,
  clarifiedThisWeek = 0,
  mindSweepOpen,
  onOpenMindSweep,
  onCloseMindSweep,
  onAddToInbox,
  onAddManyToInbox,
  onDeleteInboxItem,
  onStartProcess,
  onBlockWeeklyReview,
  onOpenTickler,
  googleConnected,
  googleConnecting,
  googleTasksInboxEnabled,
  googleSyncState,
  googleSyncError,
  googleErrorHelpUrl,
  onConnectGoogle,
  onSyncGoogleTasks,
  onShareInboxZero,
}: InboxViewProps) {
  const [quickText, setQuickText] = useState('');
  const [quickError, setQuickError] = useState('');
  const [showVoiceBar, setShowVoiceBar] = useState(false);
  const [reviewBookedMsg, setReviewBookedMsg] = useState('');
  const hadTextBeforeVoiceRef = useRef(false);
  const [sweepDraft, setSweepDraft] = useState('');
  const [sweepVoiceError, setSweepVoiceError] = useState('');
  const [checkedPrompts, setCheckedPrompts] = useState<string[]>([]);
  const { isDeleting, triggerDelete } = useActionFeedback();

  useEffect(() => {
    if (!mindSweepOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onCloseMindSweep();
      }
    };
    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  }, [mindSweepOpen, onCloseMindSweep]);

  const handleQuickAdd = (e: React.FormEvent) => {
    e.preventDefault();
    if (!quickText.trim()) {
      setQuickError('Enter a thought or item to add to Inbox.');
      return;
    }
    onAddToInbox(quickText);
    setQuickText('');
    setQuickError('');
  };

  const handleMindSweepSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const lines = sweepDraft
      .split('\n')
      .map((l) => l.trim())
      .filter(Boolean);
    if (lines.length === 0) return;
    onAddManyToInbox(lines);
    setSweepDraft('');
    setCheckedPrompts([]);
    onCloseMindSweep();
  };

  const toggleTriggerPrompt = (prompt: string) => {
    setCheckedPrompts((prev) =>
      prev.includes(prompt) ? prev.filter((p) => p !== prompt) : [...prev, prompt]
    );
  };

  return (
    <div className="space-y-6">
      <header className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <p className="text-xs font-medium text-[#A3A3A3]">
            Stage 1 & 2 — Collect & Clarify
          </p>
          <h1 className="text-2xl sm:text-3xl font-semibold tracking-tight text-[#F5F5F5] mt-1">
            Inbox{' '}
            <span className="font-mono text-xl tabular-nums text-[#E5E5E5] font-medium">
              ({inbox.length})
            </span>
          </h1>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <GoogleSyncActionChip
            connected={googleConnected}
            connecting={googleConnecting}
            enabled={googleTasksInboxEnabled}
            syncState={googleSyncState}
            connectLabel="Connect Google Tasks"
            syncLabel="Sync Google Tasks"
            onConnect={onConnectGoogle}
            onSync={onSyncGoogleTasks}
          />

          <button
            type="button"
            onClick={onOpenMindSweep}
            className="min-h-[44px] px-4 py-2 rounded-xl bg-[#0D0D0D] border border-[#262626] text-xs font-medium text-[#F5F5F5] hover:border-[#38BDF8] hover:bg-[#38BDF8]/10 flex items-center gap-2 transition-colors whitespace-nowrap"
          >
            <Brain className="w-4 h-4 text-[#A78BFA]" aria-hidden="true" />
            <span>Mind-Sweep Helper</span>
          </button>

          {inbox.length > 0 && (
            <button
              type="button"
              onClick={onStartProcess}
              className="min-h-[44px] px-4 py-2 rounded-xl bg-[#E5E5E5] border border-[#E5E5E5] text-[#000000] text-xs font-semibold hover:border-[#38BDF8] hover:bg-[#38BDF8]/10 hover:text-[#F5F5F5] flex items-center gap-2 transition-colors whitespace-nowrap"
            >
              <span>Process Top-to-Bottom</span>
              <ArrowRight className="w-4 h-4" aria-hidden="true" />
            </button>
          )}
        </div>
      </header>

      <GoogleSyncAlert
        syncError={googleSyncError}
        errorHelpUrl={googleErrorHelpUrl}
        connected={googleConnected}
        connecting={googleConnecting}
        onConnect={onConnectGoogle}
        onRetry={onSyncGoogleTasks}
      />

      {/* Inline Fast Capture Bar */}
      <form onSubmit={handleQuickAdd} className="space-y-2">
        <div className="flex gap-2">
          <label htmlFor="inbox-inline-input" className="sr-only">
            Capture thought into Inbox
          </label>
          <input
            id="inbox-inline-input"
            type="text"
            value={quickText}
            onChange={(e) => {
              setQuickText(e.target.value);
              if (quickError) setQuickError('');
            }}
            placeholder="Capture a thought..."
            className="flex-1 min-w-0 min-h-[48px] px-4 py-3 rounded-xl bg-[#0D0D0D] border border-[#262626] text-sm text-[#F5F5F5] placeholder-[#A3A3A3]/60 focus:outline-none focus:border-[#E5E5E5]"
          />
          <VoiceMicButton
            size="md"
            label="Transcribe thought to Inbox"
            className="min-h-[48px] min-w-[48px]"
            onTranscript={(spoken) => {
              setQuickText((prev) => appendDictatedText(prev, spoken));
              if (quickError) setQuickError('');
            }}
            onError={(msg) => setQuickError(msg)}
          />
          <button
            type="button"
            onClick={() => {
              setShowVoiceBar((v) => {
                const next = !v;
                if (next) {
                  hadTextBeforeVoiceRef.current = Boolean(quickText.trim());
                }
                return next;
              });
            }}
            aria-label="Save audio voice note for Inbox"
            title="Save audio clip"
            className={`min-h-[48px] px-3 rounded-xl border text-xs font-medium flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap ${
              showVoiceBar
                ? 'bg-[#38BDF8]/15 border-[#38BDF8] text-[#38BDF8]'
                : 'bg-[#0D0D0D] border-[#262626] text-[#A3A3A3] hover:text-[#F5F5F5] hover:border-[#38BDF8] hover:bg-[#38BDF8]/10'
            }`}
          >
            <AudioLines className="w-4 h-4" aria-hidden="true" />
            <span className="hidden sm:inline">Audio Clip</span>
          </button>
          <button
            type="submit"
            className="min-h-[48px] px-4 py-3 rounded-xl bg-[#181818] border border-[#262626] text-sm font-medium text-[#F5F5F5] hover:border-[#38BDF8] hover:bg-[#38BDF8]/10 flex items-center gap-1.5 transition-colors whitespace-nowrap"
          >
            <Plus className="w-4 h-4 text-[#E5E5E5]" aria-hidden="true" />
            <span className="hidden sm:inline">Add</span>
          </button>
        </div>
        {showVoiceBar && (
          <div className="p-3 rounded-xl bg-[#0D0D0D] border border-[#262626]">
            <VoiceNoteRecorder
              autoStart
              label="Record Voice Note"
              submitLabel="Stop & Save to Inbox"
              onLiveTranscript={(spoken) => {
                if (!hadTextBeforeVoiceRef.current) {
                  setQuickText(spoken);
                }
              }}
              onRecorded={async (clip) => {
                const transcript =
                  quickText.trim() || clip.meta.transcript || undefined;
                const meta: VoiceNoteMeta = {
                  ...clip.meta,
                  transcript,
                };
                await saveVoiceBlob(meta.id, clip.blob, {
                  ownerUid,
                  mimeType: meta.mimeType,
                  durationSec: meta.durationSec,
                  createdAtISO: meta.createdAtISO,
                });
                const title =
                  transcript ||
                  buildDefaultVoiceNoteTitle(meta.durationSec, meta.transcript);
                onAddToInbox(title, undefined, meta);
                setQuickText('');
                setQuickError('');
                setShowVoiceBar(false);
              }}
            />
          </div>
        )}
        {quickError && (
          <p className="text-xs text-[#FB7185]" role="alert">
            {quickError}
          </p>
        )}
      </form>

      {/* Inbox List */}
      {inbox.length === 0 ? (
        <div className="p-8 rounded-2xl bg-[#0D0D0D] border border-[#262626] text-center space-y-3">
          <div className="w-11 h-11 rounded-full bg-[#34D399]/10 text-[#34D399] flex items-center justify-center mx-auto">
            <CheckCircle2 className="w-6 h-6" aria-hidden="true" />
          </div>
          <h2 className="text-lg font-semibold text-[#F5F5F5]">
            Inbox Zero · {getInboxZeroReflection(clarifiedThisWeek).title}
          </h2>
          <p className="text-sm text-[#A3A3A3] max-w-md mx-auto">
            {getInboxZeroReflection(clarifiedThisWeek).subtitle}{' '}
            {getInboxZeroReflection(clarifiedThisWeek).tip}
          </p>
          {reviewBookedMsg && (
            <p className="text-xs text-[#34D399]" role="status">
              {reviewBookedMsg}
            </p>
          )}
          <div className="pt-1 flex flex-wrap items-center justify-center gap-2.5">
            {onBlockWeeklyReview && (
              <button
                type="button"
                onClick={() => {
                  void onBlockWeeklyReview().then((res) => {
                    if (res && res.ok) {
                      setReviewBookedMsg(
                        res.syncedToGoogle
                          ? `Weekly Review scheduled on Google Calendar (${formatShortDate(res.targetDateISO)}).`
                          : `Weekly Review scheduled on ${formatShortDate(res.targetDateISO)}.`
                      );
                    }
                  });
                }}
                className="min-h-[44px] px-4 py-2 rounded-xl bg-[#181818] border border-[#262626] text-xs font-medium text-[#F5F5F5] hover:border-[#38BDF8] hover:bg-[#38BDF8]/10 inline-flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0"
              >
                <Calendar className="w-4 h-4 text-[#38BDF8]" aria-hidden="true" />
                <span>Schedule 30m Weekly Review</span>
              </button>
            )}
            {onOpenTickler && (
              <button
                type="button"
                onClick={onOpenTickler}
                className="min-h-[44px] px-4 py-2 rounded-xl bg-[#181818] border border-[#262626] text-xs font-medium text-[#F5F5F5] hover:border-[#38BDF8] hover:bg-[#38BDF8]/10 transition-colors whitespace-nowrap shrink-0"
              >
                File a Future Tickler
              </button>
            )}
            {onShareInboxZero && (
              <button
                type="button"
                onClick={onShareInboxZero}
                className="min-h-[44px] px-4 py-2 rounded-xl bg-[#34D399]/15 border border-[#34D399]/40 text-xs font-semibold text-[#34D399] hover:border-[#38BDF8] hover:bg-[#38BDF8]/10 hover:text-[#F5F5F5] inline-flex items-center gap-2 transition-colors whitespace-nowrap shrink-0"
              >
                <Share2 className="w-4 h-4" aria-hidden="true" />
                <span>Share Inbox Zero</span>
              </button>
            )}
            <button
              type="button"
              onClick={onOpenMindSweep}
              className="min-h-[44px] px-4 py-2 rounded-xl bg-[#181818] border border-[#262626] text-xs font-medium text-[#F5F5F5] hover:border-[#38BDF8] hover:bg-[#38BDF8]/10 transition-colors whitespace-nowrap shrink-0"
            >
              Launch Mind-Sweep Triggers
            </button>
          </div>
        </div>
      ) : (
        <div className="space-y-2">
          <p className="text-xs text-[#A3A3A3] px-1">
            Items are processed strictly one at a time, top item first.
          </p>
          <div className="rounded-2xl bg-[#0D0D0D] border border-[#262626] divide-y divide-[#262626] overflow-hidden">
            {inbox.map((item, idx) => {
              const deleting = isDeleting(item.id);
              return (
                <div
                  key={item.id}
                  className={`px-4 py-3.5 flex items-start justify-between gap-4 ring-1 ring-inset transition-all duration-250 ease-out ${
                    deleting
                      ? 'bg-[#DC2626]/15 ring-[#DC2626]/70 opacity-0 -translate-x-4 scale-[0.97] pointer-events-none'
                      : 'ring-transparent hover:ring-[#38BDF8] hover:bg-[#38BDF8]/10 has-[[data-action-hover]:hover]:ring-transparent has-[[data-action-hover]:hover]:bg-transparent'
                  }`}
                >
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-baseline gap-x-2.5 gap-y-0.5">
                      <span className="font-mono text-xs tabular-nums text-[#A3A3A3]">
                        {String(idx + 1).padStart(2, '0')}
                      </span>
                      <span className="text-sm font-medium text-[#F5F5F5]">
                        {item.text}
                      </span>
                      {idx === 0 && (
                        <span className="text-xs font-medium text-[#E5E5E5]">
                          Next to process
                        </span>
                      )}
                    </div>
                    {item.notes && (
                      <p className="text-xs text-[#A3A3A3] mt-1 pl-6">
                        {item.notes}
                      </p>
                    )}
                    {item.voiceNote && (
                      <div className="mt-2 pl-6 max-w-md" data-action-hover="voice">
                        <VoiceNotePlayer voiceNote={item.voiceNote} compact />
                      </div>
                    )}
                    <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-[#A3A3A3] mt-1 pl-6">
                      {item.fromTickler && (
                        <>
                          <span className="text-[#FBBF24] font-medium">
                            From Tickler ({formatShortDate(item.ticklerDateISO || '')})
                          </span>
                          <span aria-hidden="true">·</span>
                        </>
                      )}
                      {item.source === 'google-tasks' && (
                        <>
                          <span className="text-[#38BDF8] font-medium">
                            From Google Tasks
                          </span>
                          <span aria-hidden="true">·</span>
                        </>
                      )}
                      {item.source === 'web-share' && (
                        <>
                          <span className="text-[#38BDF8] font-medium">
                            Shared Link
                          </span>
                          <span aria-hidden="true">·</span>
                        </>
                      )}
                      {item.detectedLocation && (
                        <>
                          <a
                            href={buildGoogleMapsDirectionsUrl(item.detectedLocation)}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1 text-[#FBBF24] hover:underline"
                          >
                            <MapPin className="w-3 h-3" aria-hidden="true" />
                            <span>{item.detectedLocation}</span>
                            <Navigation className="w-3 h-3" aria-hidden="true" />
                          </a>
                          <span aria-hidden="true">·</span>
                        </>
                      )}
                      {item.sharedUrl && (
                        <>
                          <a
                            href={item.sharedUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1 text-[#38BDF8] hover:underline"
                          >
                            <span>Open Link</span>
                            <ExternalLink className="w-3 h-3" aria-hidden="true" />
                          </a>
                          <span aria-hidden="true">·</span>
                        </>
                      )}
                      <span className="tabular-nums">
                        Captured {item.createdAtISO.slice(0, 10)}
                      </span>
                    </div>
                  </div>

                  <div className="flex items-center gap-1 shrink-0">
                    {idx === 0 && (
                      <button
                        type="button"
                        onClick={onStartProcess}
                        className="min-h-[40px] px-3 py-1.5 rounded-lg bg-[#181818] border border-[#262626] text-xs font-medium text-[#F5F5F5] hover:border-[#38BDF8] hover:bg-[#38BDF8]/10 transition-colors whitespace-nowrap"
                      >
                        Clarify
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => triggerDelete(item.id, () => onDeleteInboxItem(item.id))}
                      data-action-hover="trash"
                      aria-label={`Delete inbox item ${item.text}`}
                      className={`min-h-[40px] min-w-[40px] flex items-center justify-center rounded-lg border transition-colors ${
                        deleting
                          ? 'bg-[#DC2626] border-[#F87171] text-[#FFFFFF] animate-trash-shake'
                          : 'border-transparent text-[#A3A3A3] hover:text-[#FFFFFF] hover:border-[#F87171] hover:bg-[#DC2626]'
                      }`}
                    >
                      <Trash2 className="w-4 h-4" aria-hidden="true" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* MIND-SWEEP HELPER MODAL */}
      {mindSweepOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="mindsweep-title"
          className="fixed inset-0 z-50 flex items-end md:items-center justify-center bg-black/75 backdrop-blur-sm p-0 md:p-4"
          onClick={(e) => {
            if (e.target === e.currentTarget) onCloseMindSweep();
          }}
        >
          <div className="w-full md:max-w-5xl max-h-[90vh] flex flex-col bg-[#0D0D0D] border-t md:border border-[#262626] rounded-t-3xl md:rounded-2xl shadow-2xl overflow-hidden">
            <div className="px-5 py-4 border-b border-[#262626] flex items-center justify-between">
              <div>
                <h2
                  id="mindsweep-title"
                  className="text-base font-semibold text-[#F5F5F5]"
                >
                  GTD Mind-Sweep Incompletion Triggers
                </h2>
                <p className="text-xs text-[#A3A3A3] mt-0.5">
                  Scan triggers and capture one thought per line in the sticky brain-dump panel.
                </p>
              </div>
              <button
                type="button"
                onClick={onCloseMindSweep}
                aria-label="Close mind-sweep helper"
                className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl border border-transparent text-[#A3A3A3] hover:text-[#F5F5F5] hover:border-[#38BDF8] hover:bg-[#38BDF8]/10 transition-colors"
              >
                <X className="w-5 h-5" aria-hidden="true" />
              </button>
            </div>

            <div className="p-5 overflow-y-auto flex-1">
              <div className="grid grid-cols-1 lg:grid-cols-5 gap-5 items-start">
                <div className="lg:col-span-3 grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                  {MIND_SWEEP_TRIGGERS.map((cat) => (
                    <div
                      key={`${cat.group}-${cat.title}`}
                      className="p-4 rounded-xl bg-[#000000] border border-[#262626] space-y-2.5"
                    >
                      <div className="text-xs font-medium text-[#A78BFA]">
                        {cat.group} · {cat.title}
                      </div>
                      <ul className="space-y-1">
                        {cat.prompts.map((prompt) => {
                          const checked = checkedPrompts.includes(prompt);
                          return (
                            <li key={prompt}>
                              <label className="flex items-start gap-2.5 text-xs text-[#F5F5F5] cursor-pointer px-2 py-1 rounded-lg border border-transparent hover:border-[#38BDF8] hover:bg-[#38BDF8]/10 transition-colors">
                                <input
                                  type="checkbox"
                                  checked={checked}
                                  onChange={() => toggleTriggerPrompt(prompt)}
                                  className="mt-0.5 rounded border-[#262626] bg-[#0D0D0D] accent-[#E5E5E5]"
                                />
                                <span className={checked ? 'text-[#A3A3A3] line-through' : ''}>
                                  {prompt}
                                </span>
                              </label>
                            </li>
                          );
                        })}
                      </ul>
                    </div>
                  ))}
                </div>

                <form
                  id="mindsweep-form"
                  onSubmit={handleMindSweepSubmit}
                  className="lg:col-span-2 lg:sticky lg:top-0 p-4 rounded-xl bg-[#000000] border border-[#262626] space-y-2.5"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <label
                      htmlFor="mindsweep-textarea"
                      className="block text-xs font-medium text-[#F5F5F5]"
                    >
                      Brain dump (one item per line · say &ldquo;next item&rdquo; to split)
                    </label>
                    <VoiceMicButton
                      showTextLabel
                      label="Dictate items"
                      onTranscript={(spoken) => {
                        const lines = splitMindSweepSpeech(spoken);
                        if (lines.length === 0) return;
                        setSweepDraft((prev) =>
                          appendDictatedText(prev, lines.join('\n'), 'newline')
                        );
                        setSweepVoiceError('');
                      }}
                      onError={(msg) => setSweepVoiceError(msg)}
                    />
                  </div>
                  {sweepVoiceError && (
                    <p className="text-xs text-[#FB7185]" role="alert">
                      {sweepVoiceError}
                    </p>
                  )}
                  <textarea
                    id="mindsweep-textarea"
                    rows={8}
                    value={sweepDraft}
                    onChange={(e) => setSweepDraft(e.target.value)}
                    placeholder={'Schedule annual eye exam\nOrder new printer toner\nAsk Maya about Q2 travel budget'}
                    className="w-full px-3.5 py-2.5 rounded-xl bg-[#0D0D0D] border border-[#262626] text-sm text-[#F5F5F5] placeholder-[#A3A3A3]/50 focus:outline-none focus:border-[#E5E5E5]"
                  />
                </form>
              </div>
            </div>

            <div className="px-5 py-4 border-t border-[#262626] flex items-center justify-between gap-3 bg-[#0D0D0D]">
              <span className="text-xs text-[#A3A3A3] flex items-center gap-1.5">
                <InboxIcon className="w-3.5 h-3.5" aria-hidden="true" />
                <span>
                  {sweepDraft.split('\n').filter((l) => l.trim()).length} items ready
                </span>
              </span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={onCloseMindSweep}
                  className="min-h-[44px] px-4 py-2 rounded-xl border border-transparent text-xs font-medium text-[#A3A3A3] hover:text-[#F5F5F5] hover:border-[#38BDF8] hover:bg-[#38BDF8]/10 transition-colors"
                >
                  Close
                </button>
                <button
                  type="submit"
                  form="mindsweep-form"
                  disabled={!sweepDraft.trim()}
                  className="min-h-[44px] px-4 py-2 rounded-xl bg-[#E5E5E5] border border-[#E5E5E5] text-[#000000] text-xs font-semibold hover:border-[#38BDF8] hover:bg-[#38BDF8]/10 hover:text-[#F5F5F5] disabled:opacity-40 disabled:cursor-not-allowed transition-colors whitespace-nowrap"
                >
                  Send All to Inbox
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
