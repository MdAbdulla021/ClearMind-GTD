import { useCallback, useEffect, useRef, useState } from 'react';
import type { VoiceNoteMeta } from '../types/gtd';
import { createId } from '../utils/gtdLogic';
import { MAX_VOICE_NOTE_SECONDS } from '../utils/voiceLogic';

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

export function useSpeechDictation() {
  const [isSupported] = useState(() => isSpeechDictationSupported());
  const [isListening, setIsListening] = useState(false);
  const [interimText, setInterimText] = useState('');
  const [error, setError] = useState<string | null>(null);

  const recognitionRef = useRef<SpeechRecognitionInstanceLike | null>(null);
  const onSegmentRef = useRef<((text: string) => void) | null>(null);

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
          'Live voice typing is not supported in this browser. Use Record Voice Note instead.'
        );
        return false;
      }

      if (recognitionRef.current) {
        stop();
      }

      setError(null);
      setInterimText('');
      onSegmentRef.current = onFinalSegment;

      try {
        const recognition = new Ctor();
        recognition.continuous = true;
        recognition.interimResults = true;
        recognition.lang =
          (typeof navigator !== 'undefined' && navigator.language) || 'en-US';

        recognition.onresult = (event) => {
          let interim = '';
          for (let i = event.resultIndex; i < event.results.length; i++) {
            const res = event.results[i];
            const text = res?.[0]?.transcript || '';
            if (res.isFinal) {
              const trimmed = text.trim();
              if (trimmed) {
                onSegmentRef.current?.(trimmed);
              }
            } else {
              interim += text;
            }
          }
          setInterimText(interim.trim());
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
              'Live voice typing needs internet. Use Record Voice Note offline instead.'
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
}) {
  const [isSupported] = useState(() => isAudioRecordingSupported());
  const [isRecording, setIsRecording] = useState(false);
  const [elapsedSec, setElapsedSec] = useState(0);
  const [error, setError] = useState<string | null>(null);

  const recorderRef = useRef<MediaRecorder | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const chunksRef = useRef<BlobPart[]>([]);
  const timerRef = useRef<number | null>(null);
  const startTimeRef = useRef<number>(0);
  const cancelledRef = useRef(false);
  const onRecordedRef = useRef(options?.onRecorded);
  onRecordedRef.current = options?.onRecorded;

  const stopStreamTracks = useCallback(() => {
    if (timerRef.current !== null) {
      window.clearInterval(timerRef.current);
      timerRef.current = null;
    }
    streamRef.current?.getTracks().forEach((track) => {
      try {
        track.stop();
      } catch {
        // Ignore track stop errors
      }
    });
    streamRef.current = null;
  }, []);

  const stopRecording = useCallback(() => {
    const rec = recorderRef.current;
    if (rec && rec.state !== 'inactive') {
      try {
        rec.stop();
      } catch {
        stopStreamTracks();
        setIsRecording(false);
      }
    }
  }, [stopStreamTracks]);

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
    stopStreamTracks();
    setIsRecording(false);
    setElapsedSec(0);
  }, [stopStreamTracks]);

  const startRecording = useCallback(async (): Promise<boolean> => {
    if (!isSupported) {
      setError('Audio recording is not supported in this browser.');
      return false;
    }
    if (recorderRef.current && recorderRef.current.state !== 'inactive') {
      return false;
    }

    setError(null);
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
        const chunks = chunksRef.current;
        chunksRef.current = [];
        recorderRef.current = null;
        stopStreamTracks();
        setIsRecording(false);
        setElapsedSec(0);

        if (wasCancelled || chunks.length === 0) {
          return;
        }

        const blob = new Blob(chunks, { type: resolvedMime });
        if (blob.size === 0) {
          setError('Recorded audio was empty. Try again.');
          return;
        }

        const now = new Date().toISOString();
        const meta: VoiceNoteMeta = {
          id: createId('vn'),
          durationSec,
          mimeType: blob.type || resolvedMime,
          createdAtISO: now,
        };
        onRecordedRef.current?.({ meta, blob });
      };

      recorder.onerror = () => {
        cancelledRef.current = true;
        recorderRef.current = null;
        stopStreamTracks();
        setIsRecording(false);
        setElapsedSec(0);
        setError('Could not record audio from microphone.');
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
          stopRecording();
        }
      }, 250);

      return true;
    } catch (err) {
      stopStreamTracks();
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
  }, [isSupported, stopRecording, stopStreamTracks]);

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
      stopStreamTracks();
    };
  }, [stopStreamTracks]);

  return {
    isSupported,
    isRecording,
    elapsedSec,
    error,
    clearError: () => setError(null),
    startRecording,
    stopRecording,
    cancelRecording,
  };
}
