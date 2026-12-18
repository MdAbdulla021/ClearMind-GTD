import { useMemo, useState } from 'react';
import { ExternalLink, Link2, Plus, Search, Trash2, X } from 'lucide-react';
import type { RecordedVoiceClip } from '../../hooks/useVoiceCapture';
import type { DriveLinkRef, ReferenceNote, VoiceNoteMeta } from '../../types/gtd';
import { parseGoogleDriveLink } from '../../utils/googleLinks';
import { useActionFeedback } from '../../hooks/useActionFeedback';
import { appendDictatedText, buildDefaultVoiceNoteTitle } from '../../utils/voiceLogic';
import { saveVoiceBlob } from '../../utils/voiceStorage';
import { VoiceMicButton, VoiceNotePlayer, VoiceNoteRecorder } from '../VoiceControls';

interface ReferencePanelProps {
  notes: ReferenceNote[];
  ownerUid?: string;
  onAdd: (
    title: string,
    tag: string,
    content: string,
    voiceNotes?: VoiceNoteMeta[],
    driveLinks?: DriveLinkRef[]
  ) => void;
  onUpdate: (
    id: string,
    patch: {
      title?: string;
      tag?: string;
      content?: string;
      driveLinks?: DriveLinkRef[];
    }
  ) => void;
  onAddVoiceNote: (noteId: string, voiceNote: VoiceNoteMeta) => void;
  onDeleteVoiceNote: (noteId: string, voiceNoteId: string) => void;
  onDelete: (id: string) => void;
}

export function ReferencePanel({
  notes,
  ownerUid,
  onAdd,
  onUpdate,
  onAddVoiceNote,
  onDeleteVoiceNote,
  onDelete,
}: ReferencePanelProps) {
  const [query, setQuery] = useState('');
  const [selectedTag, setSelectedTag] = useState<string>('ALL');
  const [showAdd, setShowAdd] = useState(false);
  const [title, setTitle] = useState('');
  const [tag, setTag] = useState('General');
  const [content, setContent] = useState('');
  const [pendingClip, setPendingClip] = useState<RecordedVoiceClip | null>(null);
  const [pendingDriveLinks, setPendingDriveLinks] = useState<DriveLinkRef[]>([]);
  const [addDriveUrl, setAddDriveUrl] = useState('');
  const [cardDriveUrlMap, setCardDriveUrlMap] = useState<Record<string, string>>({});
  const [error, setError] = useState('');
  const { isDeleting, triggerDelete } = useActionFeedback();

  const tags = useMemo(() => {
    const set = new Set<string>();
    notes.forEach((n) => set.add(n.tag));
    return Array.from(set).sort();
  }, [notes]);

  const filteredNotes = useMemo(() => {
    const q = query.trim().toLowerCase();
    return notes
      .filter((n) => (selectedTag === 'ALL' ? true : n.tag === selectedTag))
      .filter(
        (n) =>
          !q ||
          n.title.toLowerCase().includes(q) ||
          n.tag.toLowerCase().includes(q) ||
          n.content.toLowerCase().includes(q)
      )
      .sort((a, b) => a.title.localeCompare(b.title));
  }, [notes, query, selectedTag]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim() || (!content.trim() && !pendingClip)) {
      setError('Enter a title and either reference text or a voice note.');
      return;
    }
    let voiceNotes: VoiceNoteMeta[] | undefined;
    if (pendingClip) {
      const meta: VoiceNoteMeta = {
        ...pendingClip.meta,
        transcript: content.trim() || undefined,
      };
      await saveVoiceBlob(meta.id, pendingClip.blob, {
        ownerUid,
        mimeType: meta.mimeType,
        durationSec: meta.durationSec,
        createdAtISO: meta.createdAtISO,
      });
      voiceNotes = [meta];
    }
    const finalContent =
      content.trim() ||
      (voiceNotes?.[0]
        ? buildDefaultVoiceNoteTitle(voiceNotes[0].durationSec)
        : '');
    onAdd(title, tag, finalContent, voiceNotes, pendingDriveLinks);
    setTitle('');
    setContent('');
    setPendingClip(null);
    setPendingDriveLinks([]);
    setAddDriveUrl('');
    setError('');
    setShowAdd(false);
  };

  const handleAttachToNewNote = () => {
    const parsed = parseGoogleDriveLink(addDriveUrl);
    if (!parsed) {
      setError('Enter a valid Google Drive, Docs, Sheets, or reference URL.');
      return;
    }
    setPendingDriveLinks((prev) =>
      prev.some((d) => d.url === parsed.url) ? prev : [...prev, parsed]
    );
    setAddDriveUrl('');
    setError('');
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h2 className="text-xl font-semibold text-[#F5F5F5]">
            General Reference (A–Z){' '}
            <span className="font-mono text-base tabular-nums text-[#E5E5E5]">
              ({notes.length})
            </span>
          </h2>
          <p className="text-xs text-[#A3A3A3] mt-0.5">
            Fast, searchable A–Z filing for non-actionable info you want on tap.
          </p>
        </div>

        <button
          type="button"
          onClick={() => setShowAdd((v) => !v)}
          className="min-h-[44px] px-4 py-2 rounded-xl bg-[#E5E5E5] border border-[#E5E5E5] text-[#000000] text-xs font-semibold hover:border-[#38BDF8] hover:bg-[#38BDF8]/10 hover:text-[#F5F5F5] transition-colors inline-flex items-center gap-1.5 self-start sm:self-auto whitespace-nowrap"
        >
          <Plus className="w-4 h-4 stroke-[2.5]" aria-hidden="true" />
          <span>Add Note</span>
        </button>
      </div>

      {/* Search & Tag Filter */}
      <div className="space-y-2.5">
        <div className="relative">
          <Search
            className="w-4 h-4 text-[#A3A3A3] absolute left-3.5 top-1/2 -translate-y-1/2"
            aria-hidden="true"
          />
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search reference notes A–Z..."
            aria-label="Search reference notes"
            className="w-full min-h-[44px] pl-10 pr-4 py-2 rounded-xl bg-[#0D0D0D] border border-[#262626] text-sm text-[#F5F5F5] placeholder-[#A3A3A3]/60 focus:outline-none focus:border-[#E5E5E5]"
          />
        </div>

        {tags.length > 0 && (
          <div className="flex flex-wrap gap-1.5">
            <button
              type="button"
              onClick={() => setSelectedTag('ALL')}
              className={`min-h-[36px] px-3 py-1 rounded-lg border text-xs font-medium transition-colors ${
                selectedTag === 'ALL'
                  ? 'bg-[#38BDF8]/15 border-[#38BDF8] text-[#38BDF8] font-semibold'
                  : 'bg-[#0D0D0D] border-[#262626] text-[#A3A3A3] hover:text-[#F5F5F5] hover:border-[#38BDF8] hover:bg-[#38BDF8]/10'
              }`}
            >
              All Tags
            </button>
            {tags.map((t) => (
              <button
                key={t}
                type="button"
                onClick={() => setSelectedTag(t)}
                className={`min-h-[36px] px-3 py-1 rounded-lg border text-xs font-medium transition-colors ${
                  selectedTag === t
                    ? 'bg-[#38BDF8]/15 border-[#38BDF8] text-[#38BDF8] font-semibold'
                    : 'bg-[#0D0D0D] border-[#262626] text-[#A3A3A3] hover:text-[#F5F5F5] hover:border-[#38BDF8] hover:bg-[#38BDF8]/10'
                }`}
              >
                {t}
              </button>
            ))}
          </div>
        )}
      </div>

      {showAdd && (
        <form
          onSubmit={(e) => void handleSubmit(e)}
          className="p-4 rounded-2xl bg-[#0D0D0D] border border-[#262626] space-y-3"
        >
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div className="sm:col-span-2">
              <label htmlFor="ref-title" className="block text-xs text-[#A3A3A3] mb-1">
                Title
              </label>
              <input
                id="ref-title"
                type="text"
                value={title}
                onChange={(e) => {
                  setTitle(e.target.value);
                  if (error) setError('');
                }}
                placeholder="e.g., Health Insurance Policy Specs"
                className="w-full min-h-[44px] px-3.5 py-2 rounded-xl bg-[#000000] border border-[#262626] text-sm text-[#F5F5F5]"
              />
            </div>
            <div>
              <label htmlFor="ref-tag" className="block text-xs text-[#A3A3A3] mb-1">
                Tag
              </label>
              <input
                id="ref-tag"
                type="text"
                value={tag}
                onChange={(e) => setTag(e.target.value)}
                placeholder="Finance, Tech, Travel..."
                className="w-full min-h-[44px] px-3.5 py-2 rounded-xl bg-[#000000] border border-[#262626] text-sm text-[#F5F5F5]"
              />
            </div>
            <div className="sm:col-span-3">
              <div className="flex items-center justify-between mb-1">
                <label htmlFor="ref-content" className="block text-xs text-[#A3A3A3]">
                  Details
                </label>
                <VoiceMicButton
                  label="Dictate reference details"
                  onTranscript={(spoken) => {
                    setContent((prev) =>
                      appendDictatedText(prev, spoken, 'newline')
                    );
                    if (error) setError('');
                  }}
                  onError={(msg) => setError(msg)}
                />
              </div>
              <textarea
                id="ref-content"
                rows={3}
                value={content}
                onChange={(e) => {
                  setContent(e.target.value);
                  if (error) setError('');
                }}
                placeholder="Policy numbers, specs, notes..."
                className="w-full px-3.5 py-2.5 rounded-xl bg-[#000000] border border-[#262626] text-sm text-[#F5F5F5]"
              />
            </div>
            <div className="sm:col-span-3 space-y-2">
              {pendingDriveLinks.length > 0 && (
                <div className="flex flex-wrap gap-1.5">
                  {pendingDriveLinks.map((link) => (
                    <span
                      key={link.id}
                      className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-[#000000] border border-[#262626] text-xs text-[#38BDF8]"
                    >
                      <Link2 className="w-3 h-3" aria-hidden="true" />
                      <span className="max-w-[180px] truncate">{link.title}</span>
                      <button
                        type="button"
                        onClick={() =>
                          setPendingDriveLinks((prev) =>
                            prev.filter((d) => d.id !== link.id)
                          )
                        }
                        aria-label={`Remove ${link.title}`}
                        className="text-[#A3A3A3] hover:text-[#FB7185]"
                      >
                        <X className="w-3 h-3" aria-hidden="true" />
                      </button>
                    </span>
                  ))}
                </div>
              )}
              <div className="flex gap-2">
                <input
                  type="url"
                  value={addDriveUrl}
                  onChange={(e) => setAddDriveUrl(e.target.value)}
                  placeholder="Optional: Attach Google Drive / Doc URL..."
                  aria-label="Attach Google Drive or Doc URL"
                  className="flex-1 min-h-[40px] px-3 py-1.5 rounded-xl bg-[#000000] border border-[#262626] text-xs text-[#F5F5F5] placeholder-[#A3A3A3]/60"
                />
                <button
                  type="button"
                  onClick={handleAttachToNewNote}
                  className="min-h-[40px] px-3 py-1.5 rounded-xl bg-[#181818] border border-[#262626] text-xs font-medium text-[#F5F5F5] hover:border-[#38BDF8] hover:bg-[#38BDF8]/10 transition-colors whitespace-nowrap shrink-0"
                >
                  Attach Link
                </button>
              </div>
              {pendingClip ? (
                <VoiceNotePlayer
                  voiceNote={pendingClip.meta}
                  pendingBlob={pendingClip.blob}
                  onDelete={() => setPendingClip(null)}
                  compact
                />
              ) : (
                <VoiceNoteRecorder
                  compact
                  label="Attach Voice Note"
                  onRecorded={(clip) => {
                    setPendingClip(clip);
                    if (error) setError('');
                  }}
                />
              )}
            </div>
          </div>
          {error && (
            <p className="text-xs text-[#FB7185]" role="alert">
              {error}
            </p>
          )}
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setShowAdd(false)}
              className="min-h-[40px] px-3.5 py-1.5 rounded-xl border border-transparent text-xs text-[#A3A3A3] hover:text-[#F5F5F5] hover:border-[#38BDF8] hover:bg-[#38BDF8]/10 transition-colors"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="min-h-[40px] px-4 py-1.5 rounded-xl bg-[#E5E5E5] border border-[#E5E5E5] text-[#000000] text-xs font-semibold hover:border-[#38BDF8] hover:bg-[#38BDF8]/10 hover:text-[#F5F5F5] transition-colors"
            >
              Save Reference
            </button>
          </div>
        </form>
      )}

      {filteredNotes.length === 0 ? (
        <div className="p-6 rounded-2xl bg-[#0D0D0D] border border-[#262626] text-sm text-[#A3A3A3]">
          No reference notes match your search.
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          {filteredNotes.map((note) => {
            const deleting = isDeleting(note.id);
            return (
              <div
                key={note.id}
                className={`p-4 rounded-2xl bg-[#0D0D0D] border transition-all duration-250 ease-out space-y-2.5 flex flex-col justify-between ${
                  deleting
                    ? 'border-[#DC2626] bg-[#DC2626]/15 opacity-0 scale-[0.95] pointer-events-none'
                    : 'border-[#262626] hover:border-[#38BDF8] hover:bg-[#38BDF8]/10 has-[[data-action-hover]:hover]:border-[#262626] has-[[data-action-hover]:hover]:bg-[#0D0D0D]'
                }`}
              >
                <div className="space-y-2">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <h3 className="text-sm font-semibold text-[#F5F5F5]">
                        {note.title}
                      </h3>
                      <p className="text-xs text-[#A3A3A3] mt-0.5">
                        <span className="text-[#E5E5E5]">{note.tag}</span>
                        <span aria-hidden="true"> · </span>
                        <span className="tabular-nums">Updated {note.updatedAtISO}</span>
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => triggerDelete(note.id, () => onDelete(note.id))}
                      data-action-hover="trash"
                      aria-label={`Delete reference note ${note.title}`}
                      className={`min-h-[36px] min-w-[36px] flex items-center justify-center rounded-lg border transition-colors ${
                        deleting
                          ? 'bg-[#DC2626] border-[#F87171] text-[#FFFFFF] animate-trash-shake'
                          : 'border-transparent text-[#A3A3A3] hover:text-[#FFFFFF] hover:border-[#F87171] hover:bg-[#DC2626]'
                      }`}
                    >
                      <Trash2 className="w-4 h-4" aria-hidden="true" />
                    </button>
                  </div>

                  <div className="flex items-start gap-2">
                    <textarea
                      rows={3}
                      value={note.content}
                      onChange={(e) =>
                        onUpdate(note.id, { content: e.target.value })
                      }
                      aria-label={`Edit content for ${note.title}`}
                      className="flex-1 px-3 py-2 rounded-xl bg-[#000000] border border-[#262626] text-xs text-[#F5F5F5] whitespace-pre-wrap focus:outline-none focus:border-[#E5E5E5]"
                    />
                    <div data-action-hover="voice">
                      <VoiceMicButton
                        label={`Dictate into ${note.title}`}
                        onTranscript={(spoken) =>
                          onUpdate(note.id, {
                            content: appendDictatedText(
                              note.content,
                              spoken,
                              'newline'
                            ),
                          })
                        }
                      />
                    </div>
                  </div>
                  {note.driveLinks && note.driveLinks.length > 0 && (
                    <div className="flex flex-wrap gap-1.5" data-action-hover="drive">
                      {note.driveLinks.map((link) => (
                        <div
                          key={link.id}
                          className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-[#000000] border border-[#262626] text-xs"
                        >
                          <a
                            href={link.url}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1 text-[#38BDF8] hover:underline"
                          >
                            <Link2 className="w-3 h-3 shrink-0" aria-hidden="true" />
                            <span className="max-w-[160px] truncate">{link.title}</span>
                            <ExternalLink className="w-3 h-3 shrink-0" aria-hidden="true" />
                          </a>
                          <button
                            type="button"
                            onClick={() =>
                              onUpdate(note.id, {
                                driveLinks: (note.driveLinks || []).filter(
                                  (d) => d.id !== link.id
                                ),
                              })
                            }
                            aria-label={`Remove link ${link.title}`}
                            className="text-[#A3A3A3] hover:text-[#FB7185]"
                          >
                            <X className="w-3 h-3" aria-hidden="true" />
                          </button>
                        </div>
                      ))}
                    </div>
                  )}
                  <div className="flex gap-1.5" data-action-hover="drive">
                    <input
                      type="url"
                      value={cardDriveUrlMap[note.id] || ''}
                      onChange={(e) =>
                        setCardDriveUrlMap((prev) => ({
                          ...prev,
                          [note.id]: e.target.value,
                        }))
                      }
                      placeholder="Attach Google Drive / Doc URL..."
                      aria-label={`Attach Google Drive URL to ${note.title}`}
                      className="flex-1 min-h-[34px] px-2.5 py-1 rounded-lg bg-[#000000] border border-[#262626] text-xs text-[#F5F5F5] placeholder-[#A3A3A3]/50"
                    />
                    <button
                      type="button"
                      onClick={() => {
                        const raw = cardDriveUrlMap[note.id] || '';
                        const parsed = parseGoogleDriveLink(raw);
                        if (!parsed) return;
                        const current = note.driveLinks || [];
                        if (!current.some((d) => d.url === parsed.url)) {
                          onUpdate(note.id, { driveLinks: [...current, parsed] });
                        }
                        setCardDriveUrlMap((prev) => ({ ...prev, [note.id]: '' }));
                      }}
                      className="min-h-[34px] px-2.5 py-1 rounded-lg bg-[#181818] border border-[#262626] text-xs text-[#F5F5F5] hover:border-[#38BDF8] hover:bg-[#38BDF8]/10 transition-colors whitespace-nowrap shrink-0"
                    >
                      Attach
                    </button>
                  </div>
                  {note.voiceNotes && note.voiceNotes.length > 0 && (
                    <div className="space-y-1.5" data-action-hover="voice">
                      {note.voiceNotes.map((vn) => (
                        <VoiceNotePlayer
                          key={vn.id}
                          voiceNote={vn}
                          compact
                          onDelete={() => onDeleteVoiceNote(note.id, vn.id)}
                        />
                      ))}
                    </div>
                  )}
                  <div data-action-hover="voice">
                    <VoiceNoteRecorder
                      compact
                      label="Add Voice Note"
                      onRecorded={async (clip) => {
                        await saveVoiceBlob(clip.meta.id, clip.blob, {
                          ownerUid,
                          mimeType: clip.meta.mimeType,
                          durationSec: clip.meta.durationSec,
                          createdAtISO: clip.meta.createdAtISO,
                        });
                        onAddVoiceNote(note.id, clip.meta);
                      }}
                    />
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
