import {
  forwardRef,
  useEffect,
  useImperativeHandle,
  useRef,
  useState,
} from 'react';
import {
  AudioLines,
  Mic,
  MicOff,
  Pause,
  Play,
  Square,
  Trash2,
  Volume2,
  X,
} from 'lucide-react';
import {
  useAudioNoteRecorder,
  useSpeechDictation,
  type RecordedVoiceClip,
} from '../hooks/useVoiceCapture';
import type { VoiceNoteMeta } from '../types/gtd';
import { MAX_VOICE_NOTE_SECONDS, formatVoiceDuration } from '../utils/voiceLogic';
import { getVoiceBlob } from '../utils/voiceStorage';

interface VoiceMicButtonProps {
  onTranscript: (spokenSegment: string) => void;
  label?: string;
  size?: 'sm' | 'md';
  showTextLabel?: boolean;
  className?: string;
  onError?: (msg: string) => void;
}

export function VoiceMicButton({
  onTranscript,
  label = 'Dictate with voice',
  size = 'sm',
  showTextLabel = false,
  className = '',
  onError,
}: VoiceMicButtonProps) {
  const { isSupported, isListening, interimText, error, start, stop } =
    useSpeechDictation();

  useEffect(() => {
    if (error && onError) {
      onError(error);
    }
  }, [error, onError]);

  const sizeClass =
    size === 'md' ? 'min-h-[44px] min-w-[44px]' : 'min-h-[36px] min-w-[36px]';

  return (
    <div className="relative inline-flex items-center">
      <button
        type="button"
        onClick={() => {
          if (!isSupported) {
            onError?.(
              'Live voice typing is not supported in this browser. Use Voice Note audio instead.'
            );
            return;
          }
          if (isListening) {
            stop();
          } else {
            start(onTranscript);
          }
        }}
        aria-label={isListening ? `Stop ${label}` : label}
        aria-pressed={isListening}
        title={isListening ? 'Listening... tap to stop' : label}
        className={`${sizeClass} ${showTextLabel ? 'px-3 gap-1.5' : ''} rounded-xl border flex items-center justify-center transition-colors shrink-0 ${
          isListening
            ? 'bg-[#FB7185]/15 border-[#FB7185] text-[#FB7185] animate-pulse'
            : 'bg-[#181818] border-[#262626] text-[#A3A3A3] hover:text-[#F5F5F5] hover:border-[#38BDF8] hover:bg-[#38BDF8]/10'
        } ${className}`}
      >
        {isListening ? (
          <MicOff className="w-4 h-4 shrink-0" aria-hidden="true" />
        ) : (
          <Mic className="w-4 h-4 shrink-0" aria-hidden="true" />
        )}
        {showTextLabel && (
          <span className="text-xs font-medium whitespace-nowrap">
            {isListening ? 'Listening...' : label}
          </span>
        )}
      </button>

      {isListening && (
        <div
          role="status"
          aria-live="polite"
          className="absolute right-0 top-full mt-1.5 z-40 min-w-[180px] max-w-[260px] px-2.5 py-1.5 rounded-lg bg-[#0D0D0D] border border-[#FB7185]/50 shadow-xl text-[11px] text-[#F5F5F5] pointer-events-none"
        >
          <span className="inline-flex items-center gap-1.5 font-medium text-[#FB7185]">
            <span className="w-1.5 h-1.5 rounded-full bg-[#FB7185] animate-pulse" />
            {interimText ? `“${interimText}”` : 'Listening — speak now...'}
          </span>
        </div>
      )}
    </div>
  );
}

export interface VoiceNoteRecorderHandle {
  stopAndFlush: () => Promise<RecordedVoiceClip | null>;
  cancel: () => void;
}

interface VoiceNoteRecorderProps {
  onRecorded: (clip: RecordedVoiceClip) => void;
  onLiveTranscript?: (text: string) => void;
  autoStart?: boolean;
  onAutoStartConsumed?: () => void;
  label?: string;
  submitLabel?: string;
  compact?: boolean;
  onRecordingStateChange?: (recording: boolean) => void;
}

const LEVEL_BAR_MULTIPLIERS = [0.45, 0.8, 1.0, 0.7, 0.5];

export const VoiceNoteRecorder = forwardRef<
  VoiceNoteRecorderHandle,
  VoiceNoteRecorderProps
>(function VoiceNoteRecorder(
  {
    onRecorded,
    onLiveTranscript,
    autoStart = false,
    onAutoStartConsumed,
    label = 'Record Voice Note',
    submitLabel = 'Stop & Attach',
    compact = false,
    onRecordingStateChange,
  },
  ref
) {
  const {
    isSupported,
    isRecording,
    elapsedSec,
    audioLevel,
    liveTranscript,
    error,
    clearError,
    startRecording,
    stopRecording,
    cancelRecording,
  } = useAudioNoteRecorder({
    onRecorded,
    onTranscriptUpdate: onLiveTranscript,
  });

  const autoStartedRef = useRef(false);
  const onRecordingStateChangeRef = useRef(onRecordingStateChange);
  onRecordingStateChangeRef.current = onRecordingStateChange;

  useImperativeHandle(
    ref,
    () => ({
      stopAndFlush: stopRecording,
      cancel: cancelRecording,
    }),
    [stopRecording, cancelRecording]
  );

  useEffect(() => {
    onRecordingStateChangeRef.current?.(isRecording);
  }, [isRecording]);

  useEffect(() => {
    return () => {
      onRecordingStateChangeRef.current?.(false);
    };
  }, []);

  useEffect(() => {
    if (autoStart && isSupported && !autoStartedRef.current) {
      autoStartedRef.current = true;
      onAutoStartConsumed?.();
      void startRecording();
    }
    if (!autoStart) {
      autoStartedRef.current = false;
    }
  }, [autoStart, isSupported, startRecording, onAutoStartConsumed]);

  if (!isSupported) {
    return (
      <p className="text-xs text-[#A3A3A3]">
        Audio recording requires HTTPS or localhost in a modern browser.
      </p>
    );
  }

  return (
    <div className="space-y-1.5">
      {!isRecording ? (
        <button
          type="button"
          onClick={() => {
            clearError();
            void startRecording();
          }}
          className={`${
            compact ? 'min-h-[38px] px-3 py-1.5' : 'min-h-[42px] px-3.5 py-2'
          } rounded-xl bg-[#181818] border border-[#262626] text-xs font-medium text-[#F5F5F5] hover:border-[#38BDF8] hover:bg-[#38BDF8]/10 transition-colors inline-flex items-center gap-2 whitespace-nowrap`}
        >
          <AudioLines className="w-3.5 h-3.5 text-[#E5E5E5]" aria-hidden="true" />
          <span>{label}</span>
        </button>
      ) : (
        <div
          role="status"
          aria-live="polite"
          className="p-3 rounded-xl bg-[#FB7185]/10 border border-[#FB7185]/45 space-y-2"
        >
          <div className="flex flex-wrap items-center justify-between gap-2.5">
            <div className="flex items-center gap-2.5 min-w-0">
              <span
                className="w-2.5 h-2.5 rounded-full bg-[#FB7185] animate-pulse shrink-0"
                aria-hidden="true"
              />
              <span className="text-xs font-medium text-[#F5F5F5]">
                Recording
              </span>
              <div
                className="flex items-center gap-0.5 h-4"
                aria-hidden="true"
              >
                {LEVEL_BAR_MULTIPLIERS.map((mult, idx) => {
                  const pct = Math.max(
                    22,
                    Math.min(100, Math.round((0.18 + audioLevel * mult) * 100))
                  );
                  return (
                    <span
                      key={idx}
                      className="w-1 rounded-full bg-[#FB7185] transition-all duration-75"
                      style={{ height: `${pct}%` }}
                    />
                  );
                })}
              </div>
              <span className="font-mono text-xs tabular-nums text-[#FB7185]">
                {formatVoiceDuration(elapsedSec)} /{' '}
                {formatVoiceDuration(MAX_VOICE_NOTE_SECONDS)}
              </span>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={cancelRecording}
                className="min-h-[36px] px-2.5 py-1 rounded-lg border border-[#262626] bg-[#000000] text-xs text-[#A3A3A3] hover:text-[#F5F5F5] hover:border-[#38BDF8] hover:bg-[#38BDF8]/10 transition-colors inline-flex items-center gap-1"
              >
                <X className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Cancel</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  void stopRecording().then((clip) => {
                    if (clip) onRecorded(clip);
                  });
                }}
                className="min-h-[36px] px-3 py-1 rounded-lg bg-[#FB7185] text-[#000000] text-xs font-semibold hover:bg-[#FB7185]/90 transition-colors inline-flex items-center gap-1.5"
              >
                <Square className="w-3 h-3 fill-current" aria-hidden="true" />
                <span>{submitLabel}</span>
              </button>
            </div>
          </div>

          {liveTranscript && (
            <p className="text-[11px] text-[#F5F5F5]/90 bg-[#000000]/50 rounded-lg px-2.5 py-1.5">
              “{liveTranscript}”
            </p>
          )}
        </div>
      )}

      {error && (
        <p className="text-xs text-[#FB7185]" role="alert">
          {error}
        </p>
      )}
    </div>
  );
});

interface VoiceNotePlayerProps {
  voiceNote: VoiceNoteMeta;
  pendingBlob?: Blob | null;
  onDelete?: () => void;
  compact?: boolean;
}

export function VoiceNotePlayer({
  voiceNote,
  pendingBlob,
  onDelete,
  compact = false,
}: VoiceNotePlayerProps) {
  const [audioUrl, setAudioUrl] = useState<string | null>(null);
  const [loading, setLoading] = useState(!pendingBlob);
  const [playing, setPlaying] = useState(false);
  const [playError, setPlayError] = useState<string | null>(null);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(voiceNote.durationSec || 0);
  const audioRef = useRef<HTMLAudioElement | null>(null);

  useEffect(() => {
    let cancelled = false;
    let createdUrl: string | null = null;
    setPlaying(false);
    setPlayError(null);
    setCurrentTime(0);
    setDuration(voiceNote.durationSec || 0);

    if (pendingBlob) {
      createdUrl = URL.createObjectURL(pendingBlob);
      setAudioUrl(createdUrl);
      setLoading(false);
      return () => {
        if (createdUrl) URL.revokeObjectURL(createdUrl);
      };
    }

    setLoading(true);
    void getVoiceBlob(voiceNote.id).then((res) => {
      if (cancelled) return;
      if (res?.blob) {
        createdUrl = URL.createObjectURL(res.blob);
        setAudioUrl(createdUrl);
      } else {
        setAudioUrl(null);
      }
      setLoading(false);
    });

    return () => {
      cancelled = true;
      if (createdUrl) URL.revokeObjectURL(createdUrl);
    };
  }, [voiceNote.id, voiceNote.durationSec, pendingBlob]);

  const togglePlay = () => {
    const el = audioRef.current;
    if (!el || !audioUrl) return;
    setPlayError(null);
    if (playing) {
      el.pause();
      setPlaying(false);
    } else {
      void el
        .play()
        .then(() => setPlaying(true))
        .catch(() => {
          setPlaying(false);
          setPlayError('Unable to play this audio format in this browser.');
        });
    }
  };

  const maxSec = Math.max(1, Math.round(duration || voiceNote.durationSec || 1));

  const handleSeek = (e: React.ChangeEvent<HTMLInputElement>) => {
    const next = Math.min(maxSec, Math.max(0, Number(e.target.value)));
    setCurrentTime(next);
    if (audioRef.current && Number.isFinite(next)) {
      try {
        audioRef.current.currentTime = next;
      } catch {
        // Ignore seek errors on unbuffered streams
      }
    }
  };

  return (
    <div
      className={`rounded-xl bg-[#000000] border border-[#262626] ${
        compact ? 'px-2.5 py-2' : 'px-3 py-2.5'
      } space-y-1.5`}
    >
      <div className="flex items-center gap-2.5">
        {audioUrl ? (
          <>
            <audio
              ref={audioRef}
              src={audioUrl}
              preload="metadata"
              playsInline
              onLoadedMetadata={(e) => {
                const d = e.currentTarget.duration;
                if (Number.isFinite(d) && d > 0) {
                  setDuration(d);
                }
              }}
              onTimeUpdate={(e) => setCurrentTime(e.currentTarget.currentTime)}
              onEnded={() => {
                setPlaying(false);
                setCurrentTime(0);
              }}
              onError={() => {
                setPlaying(false);
                setPlayError('Audio clip could not be decoded.');
              }}
            />
            <button
              type="button"
              onClick={togglePlay}
              aria-label={playing ? 'Pause voice note' : 'Play voice note'}
              className="min-h-[34px] min-w-[34px] rounded-lg bg-[#181818] border border-[#262626] text-[#F5F5F5] hover:border-[#38BDF8] hover:bg-[#38BDF8]/10 transition-colors flex items-center justify-center shrink-0"
            >
              {playing ? (
                <Pause className="w-3.5 h-3.5" aria-hidden="true" />
              ) : (
                <Play className="w-3.5 h-3.5 ml-0.5" aria-hidden="true" />
              )}
            </button>

            <div className="flex-1 min-w-0 flex items-center gap-2">
              <input
                type="range"
                min={0}
                max={maxSec}
                step={0.1}
                value={Math.min(currentTime, maxSec)}
                onChange={handleSeek}
                aria-label="Seek voice note playback"
                className="w-full h-1.5 accent-[#38BDF8] cursor-pointer"
              />
              <span className="font-mono text-[11px] tabular-nums text-[#A3A3A3] shrink-0">
                {formatVoiceDuration(currentTime)} /{' '}
                {formatVoiceDuration(duration || voiceNote.durationSec)}
              </span>
            </div>
          </>
        ) : (
          <div className="flex-1 min-w-0 flex items-center gap-2 text-xs text-[#A3A3A3]">
            <Volume2 className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
            <span className="truncate">
              {loading
                ? 'Loading audio...'
                : `Voice memo (${formatVoiceDuration(voiceNote.durationSec)}) · saved on original device`}
            </span>
          </div>
        )}

        {onDelete && (
          <button
            type="button"
            onClick={onDelete}
            data-action-hover="trash"
            aria-label="Delete voice note"
            className="min-h-[32px] min-w-[32px] rounded-lg border border-transparent text-[#A3A3A3] hover:text-[#FFFFFF] hover:border-[#F87171] hover:bg-[#DC2626] flex items-center justify-center transition-colors shrink-0"
          >
            <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
          </button>
        )}
      </div>

      {playError && (
        <p className="text-[11px] text-[#FB7185]" role="alert">
          {playError}
        </p>
      )}

      {voiceNote.transcript && (
        <p className="text-[11px] text-[#A3A3A3] pl-1 leading-relaxed">
          “{voiceNote.transcript}”
        </p>
      )}
    </div>
  );
}
