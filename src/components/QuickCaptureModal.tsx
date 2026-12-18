import { useEffect, useMemo, useRef, useState } from 'react';
import { Link2, MapPin, StickyNote, X } from 'lucide-react';
import type { RecordedVoiceClip } from '../hooks/useVoiceCapture';
import type { InboxItem, VoiceNoteMeta } from '../types/gtd';
import { parseGoogleMapsShareOrText } from '../utils/googleLinks';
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
  initialText?: string;
  frequentPlaces?: string[];
  onClose: () => void;
  onCapture: (
    text: string,
    notes?: string,
    voiceNote?: VoiceNoteMeta,
    meta?: {
      source?: InboxItem['source'];
      sharedUrl?: string;
      detectedLocation?: string;
    }
  ) => void;
}

export function QuickCaptureModal({
  open,
  ownerUid,
  initialVoiceMode = false,
  initialText = '',
  frequentPlaces = ['Home', 'Office', 'Grocery', 'Pharmacy'],
  onClose,
  onCapture,
}: QuickCaptureModalProps) {
  const [text, setText] = useState('');
  const [notes, setNotes] = useState('');
  const [linkUrl, setLinkUrl] = useState('');
  const [placeChip, setPlaceChip] = useState('');
  const [showPlacePicker, setShowPlacePicker] = useState(false);
  const [showLinkInput, setShowLinkInput] = useState(false);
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
      setText(initialText || '');
      setLinkUrl('');
      setPlaceChip('');
      setShowPlacePicker(false);
      setShowLinkInput(false);
      userTypedRef.current = Boolean(initialText);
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
  }, [open, initialVoiceMode, initialText]);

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

  const detectedMaps = useMemo(() => {
    const fromLink = linkUrl ? parseGoogleMapsShareOrText(linkUrl) : { isMapsLink: false };
    if (fromLink.isMapsLink) return fromLink;
    return parseGoogleMapsShareOrText(text);
  }, [linkUrl, text]);

  if (!open) return null;

  const resolvedLocation =
    placeChip.trim() || detectedMaps.placeName || undefined;
  const resolvedUrl =
    linkUrl.trim() || detectedMaps.url || undefined;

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

      if (!text.trim() && !clipToSave && !resolvedUrl) {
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
        (detectedMaps.placeName ? `Errand at ${detectedMaps.placeName}` : '') ||
        resolvedUrl ||
        (finalMeta
          ? buildDefaultVoiceNoteTitle(finalMeta.durationSec, finalMeta.transcript)
          : '');

      const noteSegments = [
        notes.trim(),
        resolvedUrl && resolvedUrl !== titleToSave ? resolvedUrl : '',
      ].filter(Boolean);

      onCapture(
        titleToSave,
        noteSegments.length > 0 ? noteSegments.join(' · ') : undefined,
        finalMeta,
        resolvedUrl || resolvedLocation
          ? {
              source: 'local',
              sharedUrl: resolvedUrl,
              detectedLocation: resolvedLocation,
            }
          : undefined
      );

      setText('');
      setNotes('');
      setLinkUrl('');
      setPlaceChip('');
      setPendingClip(null);
      setShowNotes(false);
      setShowPlacePicker(false);
      setShowLinkInput(false);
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
      className="fixed inset-0 z-50 flex items-end md:items-center justify-center bg-black/75 backdrop-blur-sm p-0 md:p-4"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full md:max-w-lg bg-[#0D0D0D] border-t md:border border-[#262626] rounded-t-3xl md:rounded-2xl p-5 md:p-6 shadow-2xl max-h-[90vh] overflow-y-auto">
        <div className="md:hidden pb-3 flex justify-center">
          <span className="w-10 h-1.5 rounded-full bg-[#262626]" />
        </div>

        <div className="flex items-center justify-between mb-4">
          <div>
            <h2
              id="quick-capture-title"
              className="text-base font-semibold text-[#F5F5F5]"
            >
              Quick Capture
            </h2>
            <p className="text-xs text-[#A3A3A3] mt-0.5">
              Drop the mental itch out of your head — organize later.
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
                placeholder="Empty your head in 2 seconds..."
                className="flex-1 min-h-[48px] px-4 py-3 rounded-xl bg-[#000000] border border-[#262626] text-sm text-[#F5F5F5] placeholder-[#A3A3A3]/60 focus:outline-none focus:border-[#E5E5E5]"
              />
              <VoiceMicButton
                size="md"
                label="Transcribe voice to text"
                onTranscript={(spoken) => {
                  userTypedRef.current = true;
                  setText((prev) => appendDictatedText(prev, spoken));
                  if (error) setError('');
                }}
                onError={(msg) => setError(msg)}
              />
            </div>

            {detectedMaps.isMapsLink && (
              <p className="text-xs text-[#38BDF8] mt-1.5 flex items-center gap-1.5">
                <MapPin className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                <span>
                  Google Maps place detected
                  {detectedMaps.placeName ? `: ${detectedMaps.placeName}` : ''}
                </span>
              </p>
            )}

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
                label="Save Audio Clip"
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

          {/* 1-Tap Instagram-style Attachment Chips */}
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setShowPlacePicker((v) => !v)}
              className={`min-h-[36px] px-3 py-1.5 rounded-full border text-xs font-medium inline-flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 ${
                showPlacePicker || placeChip
                  ? 'bg-[#38BDF8]/15 border-[#38BDF8] text-[#F5F5F5]'
                  : 'bg-[#141414] border-[#262626] text-[#A3A3A3] hover:text-[#F5F5F5] hover:border-[#38BDF8]'
              }`}
            >
              <MapPin className="w-3.5 h-3.5" aria-hidden="true" />
              <span>{placeChip || 'Place'}</span>
            </button>

            <button
              type="button"
              onClick={() => setShowLinkInput((v) => !v)}
              className={`min-h-[36px] px-3 py-1.5 rounded-full border text-xs font-medium inline-flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 ${
                showLinkInput || linkUrl
                  ? 'bg-[#38BDF8]/15 border-[#38BDF8] text-[#F5F5F5]'
                  : 'bg-[#141414] border-[#262626] text-[#A3A3A3] hover:text-[#F5F5F5] hover:border-[#38BDF8]'
              }`}
            >
              <Link2 className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Link / Photo URL</span>
            </button>

            <button
              type="button"
              onClick={() => setShowNotes((v) => !v)}
              className={`min-h-[36px] px-3 py-1.5 rounded-full border text-xs font-medium inline-flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 ${
                showNotes || notes
                  ? 'bg-[#38BDF8]/15 border-[#38BDF8] text-[#F5F5F5]'
                  : 'bg-[#141414] border-[#262626] text-[#A3A3A3] hover:text-[#F5F5F5] hover:border-[#38BDF8]'
              }`}
            >
              <StickyNote className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Note</span>
            </button>
          </div>

          {showPlacePicker && (
            <div className="p-3 rounded-xl bg-[#000000] border border-[#262626] space-y-2">
              <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
                {frequentPlaces.map((place) => (
                  <button
                    key={place}
                    type="button"
                    onClick={() =>
                      setPlaceChip((prev) => (prev === place ? '' : place))
                    }
                    className={`min-h-[34px] px-3 rounded-full border text-xs font-medium whitespace-nowrap shrink-0 transition-colors ${
                      placeChip === place
                        ? 'bg-[#E5E5E5] border-[#E5E5E5] text-[#000000]'
                        : 'bg-[#141414] border-[#262626] text-[#A3A3A3] hover:text-[#F5F5F5] hover:border-[#38BDF8]'
                    }`}
                  >
                    {place}
                  </button>
                ))}
              </div>
              <input
                type="text"
                value={placeChip}
                onChange={(e) => setPlaceChip(e.target.value)}
                placeholder="Or type any store, address, or place..."
                className="w-full px-3 py-2 rounded-lg bg-[#0D0D0D] border border-[#262626] text-xs text-[#F5F5F5] placeholder-[#A3A3A3]/60 focus:outline-none focus:border-[#E5E5E5]"
              />
            </div>
          )}

          {showLinkInput && (
            <div>
              <label htmlFor="quick-capture-link" className="sr-only">
                Attach link or photo URL
              </label>
              <input
                id="quick-capture-link"
                type="url"
                value={linkUrl}
                onChange={(e) => setLinkUrl(e.target.value)}
                placeholder="Paste Google Maps, Drive, Docs, YouTube, or photo URL..."
                className="w-full px-3.5 py-2.5 rounded-xl bg-[#000000] border border-[#262626] text-xs text-[#F5F5F5] placeholder-[#A3A3A3]/60 focus:outline-none focus:border-[#E5E5E5]"
              />
            </div>
          )}

          {showNotes && (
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
                placeholder="Details, phone number, or follow-up context..."
                className="w-full px-3.5 py-2.5 rounded-xl bg-[#000000] border border-[#262626] text-sm text-[#F5F5F5] placeholder-[#A3A3A3]/60 focus:outline-none focus:border-[#E5E5E5]"
              />
            </div>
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
