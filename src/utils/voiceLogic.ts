import type { GtdStore, VoiceNoteMeta } from '../types/gtd';

export const MAX_VOICE_NOTE_SECONDS = 180;

export function formatVoiceDuration(seconds: number): string {
  const safe = Math.max(0, Math.round(seconds || 0));
  const mins = Math.floor(safe / 60);
  const secs = String(safe % 60).padStart(2, '0');
  return `${mins}:${secs}`;
}

export function formatBytesCompact(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 KB';
  if (bytes < 1024 * 1024) {
    return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  }
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export function appendDictatedText(
  existing: string,
  spoken: string,
  mode: 'space' | 'newline' = 'space'
): string {
  const cleanSpoken = spoken.trim();
  if (!cleanSpoken) return existing;
  if (!existing.trim()) return cleanSpoken;
  if (mode === 'newline') {
    return `${existing.replace(/\s+$/, '')}\n${cleanSpoken}`;
  }
  const needsSpace = !/\s$/.test(existing);
  return `${existing}${needsSpace ? ' ' : ''}${cleanSpoken}`;
}

export function splitMindSweepSpeech(spoken: string): string[] {
  const normalized = spoken
    .replace(/\b(?:next item|new line|next line|new item)\b/gi, '\n')
    .replace(/[;•]+/g, '\n');

  return normalized
    .split('\n')
    .map((line) => line.trim().replace(/^[-*]\s+/, ''))
    .filter(Boolean);
}

export function buildDefaultVoiceNoteTitle(
  durationSec: number,
  transcript?: string
): string {
  const clean = transcript?.trim();
  if (clean) {
    const words = clean.split(/\s+/);
    if (words.length <= 10) return clean;
    return `${words.slice(0, 10).join(' ')}...`;
  }
  return `Voice note (${formatVoiceDuration(durationSec)})`;
}

export function collectReferencedVoiceNoteIds(store: GtdStore): Set<string> {
  const ids = new Set<string>();
  const addMeta = (meta?: VoiceNoteMeta) => {
    if (meta?.id) ids.add(meta.id);
  };
  const addList = (list?: VoiceNoteMeta[]) => {
    list?.forEach(addMeta);
  };

  store.inbox.forEach((item) => addMeta(item.voiceNote));
  store.nextActions.forEach((item) => addMeta(item.voiceNote));
  store.waitingFor.forEach((item) => addMeta(item.voiceNote));
  store.someday.forEach((item) => addMeta(item.voiceNote));
  store.tickler.forEach((item) => addMeta(item.voiceNote));
  store.projects.forEach((proj) => addList(proj.voiceNotes));
  store.reference.forEach((note) => addList(note.voiceNotes));

  return ids;
}
