import { useEffect, useRef, useState } from 'react';
import { X } from 'lucide-react';
import type { RecordedVoiceClip } from '../hooks/useVoiceCapture';
import type { VoiceNoteMeta } from '../types/gtd';
import { appendDictatedText, buildDefaultVoiceNoteTitle } from '../utils/voiceLogic';
import { saveVoiceBlob } from '../utils/voiceStorage';
import {
  VoiceMicButton,
  VoiceNotePlayer,
  VoiceNoteRecorder,
  type VoiceNoteRecorderHandle,
} from './VoiceControls';

interface QuickCaptureModalProps {
  open: boolean;
  ownerUid?: string;
  initialVoiceMode?: boolean;
  onClose: () => void;
  onCapture: (text: string, notes?: string, voiceNote?: VoiceNoteMeta) => void;
}

export function QuickCaptureModal({
  open,
  ownerUid,
  initialVoiceMode = false,
  onClose,
  onCapture,
}: QuickCaptureModalProps) {
  const [text, setText] = useState('');
  const [notes, setNotes] = useState('');
  const [showNotes, setShowNotes] = useState(false);
  const [pendingClip, setPendingClip] = useState<RecordedVoiceClip | null>(null);
  const [isRecordingAudio, setIsRecordingAudio] = useState(false);
  const [autoStartVoice, setAutoStartVoice] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const inputRef = useRef<HTMLInputElement>(null);
  const recorderRef = useRef<VoiceNoteRecorderHandle>(null);
  const userTypedRef = useRef(false);

  useEffect(() => {
    if (open) {
      setError('');
      setPendingClip(null);
      setSaving(false);
      userTypedRef.current = false;
      setAutoStartVoice(Boolean(initialVoiceMode));
      if (!initialVoiceMode) {
        const timer = window.setTimeout(() => {
          inputRef.current?.focus();
        }, 20);
        return () => window.clearTimeout(timer);
      }
    } else {
      setIsRecordingAudio(false);
      setAutoStartVoice(false);
    }
  }, [open, initialVoiceMode]);

  useEffect(() => {
    if (!open) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      }
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [open, onClose]);

  if (!open) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (saving) return;

    let clipToSave = pendingClip;
    try {
      if (isRecordingAudio && recorderRef.current) {
        setSaving(true);
        const flushed = await recorderRef.current.stopAndFlush();
        if (flushed) {
          clipToSave = flushed;
        }
        setIsRecordingAudio(false);
      }

      if (!text.trim() && !clipToSave) {
        setError('Type, dictate, or attach a voice note before capturing.');
        return;
      }

      let finalMeta: VoiceNoteMeta | undefined;
      if (clipToSave) {
        setSaving(true);
        const resolvedTranscript =
          text.trim() || clipToSave.meta.transcript || undefined;
        finalMeta = {
          ...clipToSave.meta,
          transcript: resolvedTranscript,
        };
        await saveVoiceBlob(finalMeta.id, clipToSave.blob, {
          ownerUid,
          mimeType: finalMeta.mimeType,
          durationSec: finalMeta.durationSec,
          createdAtISO: finalMeta.createdAtISO,
        });
      }

      const titleToSave =
        text.trim() ||
        (finalMeta
          ? buildDefaultVoiceNoteTitle(finalMeta.durationSec, finalMeta.transcript)
          : '');

      onCapture(titleToSave, notes, finalMeta);
      setText('');
      setNotes('');
      setPendingClip(null);
      setShowNotes(false);
      setError('');
      onClose();
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="quick-capture-title"
      className="fixed inset-0 z-50 flex items-end md:items-center justify-center bg-black/70 backdrop-blur-sm p-0 md:p-4"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full md:max-w-lg bg-[#0D0D0D] border-t md:border border-[#262626] rounded-t-3xl md:rounded-2xl p-5 md:p-6 shadow-2xl">
        <div className="flex items-center justify-between mb-4">
          <div>
            <h2
              id="quick-capture-title"
              className="text-base font-semibold text-[#F5F5F5]"
            >
              Quick Capture to Inbox
            </h2>
            <p className="text-xs text-[#A3A3A3] mt-0.5">
              Type, dictate, or attach a voice note — clarify and organize later.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close capture modal"
            className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl border border-transparent text-[#A3A3A3] hover:text-[#F5F5F5] hover:border-[#38BDF8] hover:bg-[#38BDF8]/10 transition-colors"
          >
            <X className="w-5 h-5" aria-hidden="true" />
          </button>
        </div>

        <form onSubmit={(e) => void handleSubmit(e)} className="space-y-4">
          <div>
            <label htmlFor="quick-capture-input" className="sr-only">
              Thought or item to capture
            </label>
            <div className="flex items-center gap-2">
              <input
                ref={inputRef}
                id="quick-capture-input"
                type="text"
                value={text}
                onChange={(e) => {
                  userTypedRef.current = true;
                  setText(e.target.value);
                  if (error) setError('');
                }}
                placeholder="e.g., Call mechanic about winter tires..."
                className="flex-1 min-h-[48px] px-4 py-3 rounded-xl bg-[#000000] border border-[#262626] text-sm text-[#F5F5F5] placeholder-[#A3A3A3]/60 focus:outline-none focus:border-[#E5E5E5]"
              />
              <VoiceMicButton
                size="md"
                label="Dictate thought"
                onTranscript={(spoken) => {
                  userTypedRef.current = true;
                  setText((prev) => appendDictatedText(prev, spoken));
                  if (error) setError('');
                }}
                onError={(msg) => setError(msg)}
              />
            </div>
            {error && (
              <p className="text-xs text-[#FB7185] mt-1.5" role="alert">
                {error}
              </p>
            )}
          </div>

          <div className="space-y-2">
            {pendingClip ? (
              <VoiceNotePlayer
                voiceNote={pendingClip.meta}
                pendingBlob={pendingClip.blob}
                onDelete={() => {
                  setIsRecordingAudio(false);
                  setPendingClip(null);
                }}
                compact
              />
            ) : (
              <VoiceNoteRecorder
                ref={recorderRef}
                autoStart={autoStartVoice}
                onAutoStartConsumed={() => setAutoStartVoice(false)}
                label="Record Voice Note"
                submitLabel="Stop & Attach"
                onRecordingStateChange={setIsRecordingAudio}
                onLiveTranscript={(spoken) => {
                  if (!userTypedRef.current) {
                    setText(spoken);
                  }
                }}
                onRecorded={(clip) => {
                  setIsRecordingAudio(false);
                  setPendingClip(clip);
                  if (!text.trim() && clip.meta.transcript) {
                    setText(clip.meta.transcript);
                  }
                  if (error) setError('');
                }}
              />
            )}
          </div>

          {showNotes ? (
            <div>
              <div className="flex items-center justify-between mb-1.5">
                <label
                  htmlFor="quick-capture-notes"
                  className="block text-xs text-[#A3A3A3]"
                >
                  Optional context note
                </label>
                <VoiceMicButton
                  label="Dictate note"
                  onTranscript={(spoken) =>
                    setNotes((prev) => appendDictatedText(prev, spoken))
                  }
                  onError={(msg) => setError(msg)}
                />
              </div>
              <textarea
                id="quick-capture-notes"
                rows={2}
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="Details, link, or phone number..."
                className="w-full px-3.5 py-2.5 rounded-xl bg-[#000000] border border-[#262626] text-sm text-[#F5F5F5] placeholder-[#A3A3A3]/60 focus:outline-none focus:border-[#E5E5E5]"
              />
            </div>
          ) : (
            <button
              type="button"
              onClick={() => setShowNotes(true)}
              className="px-2.5 py-1.5 rounded-lg border border-transparent text-xs font-medium text-[#A3A3A3] hover:text-[#F5F5F5] hover:border-[#38BDF8] hover:bg-[#38BDF8]/10 transition-colors"
            >
              + Add optional note
            </button>
          )}

          <div className="flex items-center justify-end gap-3 pt-1">
            <button
              type="button"
              onClick={onClose}
              className="min-h-[44px] px-4 py-2 rounded-xl border border-transparent text-sm font-medium text-[#A3A3A3] hover:text-[#F5F5F5] hover:border-[#38BDF8] hover:bg-[#38BDF8]/10 transition-colors"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="min-h-[44px] px-5 py-2 rounded-xl bg-[#E5E5E5] border border-[#E5E5E5] text-[#000000] font-semibold text-sm hover:border-[#38BDF8] hover:bg-[#38BDF8]/10 hover:text-[#F5F5F5] disabled:opacity-40 disabled:cursor-not-allowed transition-colors whitespace-nowrap"
            >
              {isRecordingAudio && !pendingClip
                ? 'Stop & Capture'
                : 'Capture to Inbox'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
