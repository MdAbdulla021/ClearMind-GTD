import { useCallback, useEffect, useRef, useState } from 'react';
import type { VoiceNoteMeta } from '../types/gtd';
import { createId } from '../utils/gtdLogic';
import {
  MAX_VOICE_NOTE_SECONDS,
  mergeRecognitionResults,
  type RecognitionResultEntry,
} from '../utils/voiceLogic';

interface SpeechRecognitionAlternativeLike {
  transcript: string;
}

interface SpeechRecognitionResultLike {
  isFinal: boolean;
  0: SpeechRecognitionAlternativeLike;
}

interface SpeechRecognitionEventLike {
  resultIndex: number;
  results: ArrayLike<SpeechRecognitionResultLike>;
}

interface SpeechRecognitionErrorEventLike {
  error: string;
}

interface SpeechRecognitionInstanceLike {
  continuous: boolean;
  interimResults: boolean;
  lang: string;
  onresult: ((event: SpeechRecognitionEventLike) => void) | null;
  onerror: ((event: SpeechRecognitionErrorEventLike) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
  abort: () => void;
}

type SpeechRecognitionConstructorLike = new () => SpeechRecognitionInstanceLike;

function getSpeechRecognitionCtor(): SpeechRecognitionConstructorLike | null {
  if (typeof window === 'undefined') return null;
  const win = window as unknown as {
    SpeechRecognition?: SpeechRecognitionConstructorLike;
    webkitSpeechRecognition?: SpeechRecognitionConstructorLike;
  };
  return win.SpeechRecognition || win.webkitSpeechRecognition || null;
}

export function isSpeechDictationSupported(): boolean {
  return Boolean(getSpeechRecognitionCtor());
}

export function isAudioRecordingSupported(): boolean {
  return (
    typeof window !== 'undefined' &&
    typeof navigator !== 'undefined' &&
    Boolean(navigator.mediaDevices?.getUserMedia) &&
    typeof MediaRecorder !== 'undefined'
  );
}

function isLikelyMobileDevice(): boolean {
  if (typeof navigator === 'undefined') return false;
  return /Android|iPhone|iPad|iPod/i.test(navigator.userAgent);
}

function selectSupportedAudioMimeType(): string {
  if (typeof MediaRecorder === 'undefined') return 'audio/webm';
  const candidates = [
    'audio/webm;codecs=opus',
    'audio/webm',
    'audio/mp4',
    'audio/ogg;codecs=opus',
  ];
  for (const type of candidates) {
    if (
      typeof MediaRecorder.isTypeSupported === 'function' &&
      MediaRecorder.isTypeSupported(type)
    ) {
      return type;
    }
  }
  return '';
}

function extractRecognitionEntries(
  results: ArrayLike<SpeechRecognitionResultLike>
): RecognitionResultEntry[] {
  const list: RecognitionResultEntry[] = [];
  for (let i = 0; i < results.length; i++) {
    const r = results[i];
    if (!r) continue;
    list.push({
      isFinal: Boolean(r.isFinal),
      transcript: r[0]?.transcript || '',
    });
  }
  return list;
}

export function useSpeechDictation() {
  const [isSupported] = useState(() => isSpeechDictationSupported());
  const [isListening, setIsListening] = useState(false);
  const [interimText, setInterimText] = useState('');
  const [error, setError] = useState<string | null>(null);

  const recognitionRef = useRef<SpeechRecognitionInstanceLike | null>(null);
  const onSegmentRef = useRef<((text: string) => void) | null>(null);
  const emittedFinalRef = useRef('');

  const stop = useCallback(() => {
    try {
      recognitionRef.current?.stop();
    } catch {
      // Ignore already-stopped recognition errors
    }
    recognitionRef.current = null;
    setIsListening(false);
    setInterimText('');
  }, []);

  const start = useCallback(
    (onFinalSegment: (text: string) => void) => {
      const Ctor = getSpeechRecognitionCtor();
      if (!Ctor) {
        setError(
          'Live speech typing is not supported in this browser. Use Audio Voice Note instead.'
        );
        return false;
      }

      if (recognitionRef.current) {
        stop();
      }

      setError(null);
      setInterimText('');
      emittedFinalRef.current = '';
      onSegmentRef.current = onFinalSegment;

      try {
        const recognition = new Ctor();
        recognition.continuous = true;
        recognition.interimResults = true;
        recognition.lang =
          (typeof navigator !== 'undefined' && navigator.language) || 'en-US';

        recognition.onresult = (event) => {
          const { finalText, interimText: nextInterim } =
            mergeRecognitionResults(extractRecognitionEntries(event.results));

          const prevEmitted = emittedFinalRef.current;
          if (finalText && finalText !== prevEmitted) {
            if (
              prevEmitted &&
              finalText.toLowerCase().startsWith(prevEmitted.toLowerCase())
            ) {
              const delta = finalText.slice(prevEmitted.length).trim();
              if (delta) {
                onSegmentRef.current?.(delta);
              }
            } else {
              onSegmentRef.current?.(finalText);
            }
            emittedFinalRef.current = finalText;
          }
          setInterimText(nextInterim);
        };

        recognition.onerror = (event) => {
          if (event.error === 'aborted' || event.error === 'no-speech') {
            return;
          }
          if (
            event.error === 'not-allowed' ||
            event.error === 'service-not-allowed'
          ) {
            setError(
              'Microphone permission denied. Allow mic access in browser settings.'
            );
          } else if (event.error === 'network') {
            setError(
              'Live voice typing needs internet. Use Audio Voice Note offline instead.'
            );
          } else if (event.error === 'audio-capture') {
            setError('No microphone detected on this device.');
          } else {
            setError('Voice typing stopped unexpectedly.');
          }
          recognitionRef.current = null;
          setIsListening(false);
          setInterimText('');
        };

        recognition.onend = () => {
          recognitionRef.current = null;
          setIsListening(false);
          setInterimText('');
        };

        recognitionRef.current = recognition;
        recognition.start();
        setIsListening(true);
        return true;
      } catch {
        setError('Could not start microphone dictation.');
        recognitionRef.current = null;
        setIsListening(false);
        return false;
      }
    },
    [stop]
  );

  useEffect(() => {
    return () => {
      try {
        recognitionRef.current?.abort();
      } catch {
        // Ignore cleanup errors
      }
      recognitionRef.current = null;
    };
  }, []);

  return {
    isSupported,
    isListening,
    interimText,
    error,
    clearError: () => setError(null),
    start,
    stop,
  };
}

export interface RecordedVoiceClip {
  meta: VoiceNoteMeta;
  blob: Blob;
}

export function useAudioNoteRecorder(options?: {
  onRecorded?: (clip: RecordedVoiceClip) => void;
  onTranscriptUpdate?: (text: string) => void;
}) {
  const [isSupported] = useState(() => isAudioRecordingSupported());
  const [isRecording, setIsRecording] = useState(false);
  const [elapsedSec, setElapsedSec] = useState(0);
  const [audioLevel, setAudioLevel] = useState(0);
  const [liveTranscript, setLiveTranscript] = useState('');
  const [error, setError] = useState<string | null>(null);

  const recorderRef = useRef<MediaRecorder | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const chunksRef = useRef<BlobPart[]>([]);
  const timerRef = useRef<number | null>(null);
  const levelTimerRef = useRef<number | null>(null);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const companionRecRef = useRef<SpeechRecognitionInstanceLike | null>(null);
  const liveTranscriptRef = useRef('');
  const startTimeRef = useRef<number>(0);
  const cancelledRef = useRef(false);
  const stopResolverRef = useRef<((clip: RecordedVoiceClip | null) => void) | null>(
    null
  );
  const onRecordedRef = useRef(options?.onRecorded);
  onRecordedRef.current = options?.onRecorded;
  const onTranscriptUpdateRef = useRef(options?.onTranscriptUpdate);
  onTranscriptUpdateRef.current = options?.onTranscriptUpdate;

  const stopResources = useCallback(() => {
    if (timerRef.current !== null) {
      window.clearInterval(timerRef.current);
      timerRef.current = null;
    }
    if (levelTimerRef.current !== null) {
      window.clearInterval(levelTimerRef.current);
      levelTimerRef.current = null;
    }
    if (companionRecRef.current) {
      try {
        companionRecRef.current.abort();
      } catch {
        // Ignore companion speech cleanup errors
      }
      companionRecRef.current = null;
    }
    if (audioCtxRef.current) {
      void audioCtxRef.current.close().catch(() => {});
      audioCtxRef.current = null;
    }
    streamRef.current?.getTracks().forEach((track) => {
      try {
        track.stop();
      } catch {
        // Ignore track stop errors
      }
    });
    streamRef.current = null;
    setAudioLevel(0);
  }, []);

  const stopRecording = useCallback((): Promise<RecordedVoiceClip | null> => {
    const rec = recorderRef.current;
    if (!rec || rec.state === 'inactive') {
      return Promise.resolve(null);
    }
    return new Promise((resolve) => {
      stopResolverRef.current = resolve;
      try {
        rec.stop();
      } catch {
        stopResolverRef.current = null;
        stopResources();
        setIsRecording(false);
        resolve(null);
      }
    });
  }, [stopResources]);

  const cancelRecording = useCallback(() => {
    cancelledRef.current = true;
    chunksRef.current = [];
    const rec = recorderRef.current;
    if (rec && rec.state !== 'inactive') {
      try {
        rec.stop();
      } catch {
        // Ignore stop errors
      }
    }
    recorderRef.current = null;
    stopResources();
    setIsRecording(false);
    setElapsedSec(0);
    setLiveTranscript('');
    liveTranscriptRef.current = '';
    if (stopResolverRef.current) {
      stopResolverRef.current(null);
      stopResolverRef.current = null;
    }
  }, [stopResources]);

  const startRecording = useCallback(async (): Promise<boolean> => {
    if (!isSupported) {
      setError('Audio recording is not supported in this browser.');
      return false;
    }
    if (recorderRef.current && recorderRef.current.state !== 'inactive') {
      return false;
    }

    setError(null);
    setLiveTranscript('');
    liveTranscriptRef.current = '';
    cancelledRef.current = false;
    chunksRef.current = [];

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      streamRef.current = stream;

      const preferredMime = selectSupportedAudioMimeType();
      const recorder = preferredMime
        ? new MediaRecorder(stream, { mimeType: preferredMime })
        : new MediaRecorder(stream);

      const resolvedMime =
        recorder.mimeType || preferredMime || 'audio/webm';

      // Set up live mic level meter via Web Audio API
      try {
        const AudioCtx =
          window.AudioContext ||
          (window as unknown as { webkitAudioContext?: typeof AudioContext })
            .webkitAudioContext;
        if (AudioCtx) {
          const ctx = new AudioCtx();
          audioCtxRef.current = ctx;
          const source = ctx.createMediaStreamSource(stream);
          const analyser = ctx.createAnalyser();
          analyser.fftSize = 256;
          source.connect(analyser);
          const data = new Uint8Array(analyser.frequencyBinCount);
          levelTimerRef.current = window.setInterval(() => {
            analyser.getByteFrequencyData(data);
            let sum = 0;
            for (let i = 0; i < data.length; i++) {
              sum += data[i];
            }
            const avg = sum / Math.max(1, data.length);
            setAudioLevel(Math.min(1, avg / 64));
          }, 80);
        }
      } catch {
        // Level meter is decorative; ignore AudioContext errors
      }

      // On desktop, attempt silent companion live speech transcription alongside recording
      if (!isLikelyMobileDevice()) {
        const Ctor = getSpeechRecognitionCtor();
        if (Ctor) {
          try {
            const companion = new Ctor();
            companion.continuous = true;
            companion.interimResults = true;
            companion.lang =
              (typeof navigator !== 'undefined' && navigator.language) || 'en-US';
            companion.onresult = (event) => {
              const { finalText, interimText } = mergeRecognitionResults(
                extractRecognitionEntries(event.results)
              );
              const combined = [finalText, interimText]
                .filter(Boolean)
                .join(' ')
                .trim();
              liveTranscriptRef.current = combined;
              setLiveTranscript(combined);
              if (finalText) {
                onTranscriptUpdateRef.current?.(finalText);
              }
            };
            companion.onerror = () => {
              companionRecRef.current = null;
            };
            companionRecRef.current = companion;
            companion.start();
          } catch {
            companionRecRef.current = null;
          }
        }
      }

      recorder.ondataavailable = (ev) => {
        if (ev.data && ev.data.size > 0) {
          chunksRef.current.push(ev.data);
        }
      };

      recorder.onstop = () => {
        const wasCancelled = cancelledRef.current;
        const durationSec = Math.max(
          1,
          Math.round((Date.now() - startTimeRef.current) / 1000)
        );
        const finalTranscript = liveTranscriptRef.current.trim() || undefined;
        const chunks = chunksRef.current;
        chunksRef.current = [];
        recorderRef.current = null;
        stopResources();
        setIsRecording(false);
        setElapsedSec(0);

        const resolveStop = stopResolverRef.current;
        stopResolverRef.current = null;

        if (wasCancelled || chunks.length === 0) {
          resolveStop?.(null);
          return;
        }

        const blob = new Blob(chunks, { type: resolvedMime });
        if (blob.size === 0) {
          setError('Recorded audio was empty. Try again.');
          resolveStop?.(null);
          return;
        }

        const now = new Date().toISOString();
        const meta: VoiceNoteMeta = {
          id: createId('vn'),
          durationSec,
          mimeType: blob.type || resolvedMime,
          transcript: finalTranscript,
          createdAtISO: now,
        };
        const clip: RecordedVoiceClip = { meta, blob };
        if (resolveStop) {
          resolveStop(clip);
        } else {
          onRecordedRef.current?.(clip);
        }
      };

      recorder.onerror = () => {
        cancelledRef.current = true;
        recorderRef.current = null;
        stopResources();
        setIsRecording(false);
        setElapsedSec(0);
        setError('Could not record audio from microphone.');
        if (stopResolverRef.current) {
          stopResolverRef.current(null);
          stopResolverRef.current = null;
        }
      };

      recorderRef.current = recorder;
      startTimeRef.current = Date.now();
      setElapsedSec(0);
      setIsRecording(true);
      recorder.start(250);

      timerRef.current = window.setInterval(() => {
        const secs = Math.floor((Date.now() - startTimeRef.current) / 1000);
        setElapsedSec(secs);
        if (secs >= MAX_VOICE_NOTE_SECONDS) {
          void stopRecording();
        }
      }, 250);

      return true;
    } catch (err) {
      stopResources();
      setIsRecording(false);
      setElapsedSec(0);
      const name =
        typeof err === 'object' && err && 'name' in err
          ? String((err as { name?: unknown }).name)
          : '';
      if (name === 'NotAllowedError' || name === 'PermissionDeniedError') {
        setError(
          'Microphone permission denied. Allow mic access in browser settings.'
        );
      } else if (name === 'NotFoundError') {
        setError('No microphone found on this device.');
      } else {
        setError('Could not access microphone.');
      }
      return false;
    }
  }, [isSupported, stopRecording, stopResources]);

  useEffect(() => {
    return () => {
      cancelledRef.current = true;
      try {
        if (recorderRef.current && recorderRef.current.state !== 'inactive') {
          recorderRef.current.stop();
        }
      } catch {
        // Ignore cleanup errors
      }
      stopResources();
    };
  }, [stopResources]);

  return {
    isSupported,
    isRecording,
    elapsedSec,
    audioLevel,
    liveTranscript,
    error,
    clearError: () => setError(null),
    startRecording,
    stopRecording,
    cancelRecording,
  };
}
