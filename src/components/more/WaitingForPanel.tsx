import { useMemo, useState } from 'react';
import {
  CheckCircle2,
  Clock,
  Mail,
  Plus,
  Send,
  Share2,
  Trash2,
} from 'lucide-react';
import type { Project, WaitingForItem } from '../../types/gtd';
import { buildGmailComposeUrl } from '../../utils/googleLinks';
import { formatShortDate } from '../../utils/gtdLogic';
import { useActionFeedback } from '../../hooks/useActionFeedback';
import { VoiceNotePlayer } from '../VoiceControls';

interface WaitingForPanelProps {
  items: WaitingForItem[];
  projects: Project[];
  onAdd: (title: string, person: string, notes?: string, projectId?: string) => void;
  onToggleComplete: (id: string) => void;
  onFollowUp: (id: string) => void;
  onDelete: (id: string) => void;
}

export function WaitingForPanel({
  items,
  projects,
  onAdd,
  onToggleComplete,
  onFollowUp,
  onDelete,
}: WaitingForPanelProps) {
  const [showAdd, setShowAdd] = useState(false);
  const [title, setTitle] = useState('');
  const [person, setPerson] = useState('');
  const [notes, setNotes] = useState('');
  const [projectId, setProjectId] = useState('');
  const [error, setError] = useState('');
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const { isCompleting, isDeleting, triggerComplete, triggerDelete } =
    useActionFeedback();

  const handleShareItem = async (item: WaitingForItem) => {
    const shareText = `Waiting on ${item.person}: ${item.title}${
      item.notes ? ` (${item.notes})` : ''
    }`;
    if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
      try {
        await navigator.share({ title: item.title, text: shareText });
        return;
      } catch {
        // Fall back to clipboard if user dismissed or share unavailable.
      }
    }
    if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(shareText);
      setCopiedId(item.id);
      window.setTimeout(() => {
        setCopiedId((prev) => (prev === item.id ? null : prev));
      }, 2200);
    }
  };

  const projectMap = useMemo(() => {
    const map = new Map<string, Project>();
    projects.forEach((p) => map.set(p.id, p));
    return map;
  }, [projects]);

  const openItems = items.filter((w) => !w.completed);
  const doneItems = items.filter((w) => w.completed);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim() || !person.trim()) {
      setError('Enter both what you are waiting for and who owns it.');
      return;
    }
    onAdd(title, person, notes, projectId || undefined);
    setTitle('');
    setPerson('');
    setNotes('');
    setProjectId('');
    setError('');
    setShowAdd(false);
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h2 className="text-xl font-semibold text-[#F5F5F5]">
            Waiting For{' '}
            <span className="font-mono text-base tabular-nums text-[#FBBF24]">
              ({openItems.length})
            </span>
          </h2>
          <p className="text-xs text-[#A3A3A3] mt-0.5">
            Track delegated commitments, handoff dates, and follow-ups.
          </p>
        </div>

        <button
          type="button"
          onClick={() => setShowAdd((v) => !v)}
          className="min-h-[44px] px-4 py-2 rounded-xl bg-[#FBBF24] text-[#000000] text-xs font-semibold hover:bg-[#FBBF24]/90 inline-flex items-center gap-1.5 self-start sm:self-auto whitespace-nowrap"
        >
          <Plus className="w-4 h-4 stroke-[2.5]" aria-hidden="true" />
          <span>Add Waiting For</span>
        </button>
      </div>

      {showAdd && (
        <form
          onSubmit={handleSubmit}
          className="p-4 rounded-2xl bg-[#0D0D0D] border border-[#262626] space-y-3"
        >
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label htmlFor="wf-title" className="block text-xs text-[#A3A3A3] mb-1">
                What are you waiting for?
              </label>
              <input
                id="wf-title"
                type="text"
                value={title}
                onChange={(e) => {
                  setTitle(e.target.value);
                  if (error) setError('');
                }}
                placeholder="e.g., Revised design specs"
                className="w-full min-h-[44px] px-3.5 py-2 rounded-xl bg-[#000000] border border-[#262626] text-sm text-[#F5F5F5]"
              />
            </div>
            <div>
              <label htmlFor="wf-person" className="block text-xs text-[#A3A3A3] mb-1">
                Person / Vendor
              </label>
              <input
                id="wf-person"
                type="text"
                value={person}
                onChange={(e) => {
                  setPerson(e.target.value);
                  if (error) setError('');
                }}
                placeholder="e.g., Jordan Lee"
                className="w-full min-h-[44px] px-3.5 py-2 rounded-xl bg-[#000000] border border-[#262626] text-sm text-[#F5F5F5]"
              />
            </div>
            <div>
              <label htmlFor="wf-project" className="block text-xs text-[#A3A3A3] mb-1">
                Linked Project (optional)
              </label>
              <select
                id="wf-project"
                value={projectId}
                onChange={(e) => setProjectId(e.target.value)}
                className="w-full min-h-[44px] px-3 py-2 rounded-xl bg-[#000000] border border-[#262626] text-xs text-[#F5F5F5]"
              >
                <option value="">None</option>
                {projects
                  .filter((p) => p.status === 'active')
                  .map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.title}
                    </option>
                  ))}
              </select>
            </div>
            <div>
              <label htmlFor="wf-notes" className="block text-xs text-[#A3A3A3] mb-1">
                Notes (optional)
              </label>
              <input
                id="wf-notes"
                type="text"
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="Ticket #, context..."
                className="w-full min-h-[44px] px-3.5 py-2 rounded-xl bg-[#000000] border border-[#262626] text-sm text-[#F5F5F5]"
              />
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
              className="min-h-[40px] px-4 py-1.5 rounded-xl bg-[#FBBF24] text-[#000000] text-xs font-semibold"
            >
              Save
            </button>
          </div>
        </form>
      )}

      {openItems.length === 0 ? (
        <div className="p-6 rounded-2xl bg-[#0D0D0D] border border-[#262626] text-sm text-[#A3A3A3]">
          Nothing pending from others right now.
        </div>
      ) : (
        <div className="rounded-2xl bg-[#0D0D0D] border border-[#262626] divide-y divide-[#262626] overflow-hidden">
          {openItems.map((item) => {
            const proj = item.projectId ? projectMap.get(item.projectId) : undefined;
            const completing = isCompleting(item.id);
            const deleting = isDeleting(item.id);
            return (
              <div
                key={item.id}
                className={`px-4 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 ring-1 ring-inset transition-all duration-300 ease-out ${
                  completing
                    ? 'bg-[#22C55E]/15 ring-[#22C55E]/70 opacity-0 translate-x-4 scale-[0.98] pointer-events-none'
                    : deleting
                    ? 'bg-[#DC2626]/15 ring-[#DC2626]/70 opacity-0 -translate-x-4 scale-[0.97] pointer-events-none'
                    : 'ring-transparent hover:ring-[#38BDF8] hover:bg-[#38BDF8]/10 has-[[data-action-hover]:hover]:ring-transparent has-[[data-action-hover]:hover]:bg-transparent'
                }`}
              >
                <div className="flex items-start gap-2.5 min-w-0 flex-1">
                  <button
                    type="button"
                    data-action-hover="tick"
                    onClick={() =>
                      triggerComplete(item.id, () => onToggleComplete(item.id))
                    }
                    aria-label={`Mark received: ${item.title}`}
                    className={`min-h-[44px] min-w-[44px] -ml-2 -mt-1 rounded-xl border flex items-center justify-center transition-colors shrink-0 ${
                      completing
                        ? 'bg-[#22C55E] border-[#4ADE80] text-[#000000] animate-tick-pop'
                        : 'border-transparent text-[#A3A3A3] hover:text-[#000000] hover:border-[#4ADE80] hover:bg-[#22C55E]'
                    }`}
                  >
                    <CheckCircle2 className="w-5 h-5" aria-hidden="true" />
                  </button>
                  <div className="min-w-0 flex-1 pt-0.5">
                    <p
                      className={`text-sm font-medium transition-colors ${
                        completing
                          ? 'text-[#34D399] line-through'
                          : 'text-[#F5F5F5]'
                      }`}
                    >
                      {item.title}
                    </p>
                    <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 mt-1 text-xs text-[#A3A3A3]">
                      <span className="text-[#FBBF24] font-medium">
                        {item.person}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span className="inline-flex items-center gap-1 tabular-nums">
                        <Clock className="w-3 h-3" aria-hidden="true" />
                        Handed off {formatShortDate(item.delegatedAtISO)}
                      </span>
                      {item.lastFollowedUpISO && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className="text-[#34D399] tabular-nums">
                            Followed up {formatShortDate(item.lastFollowedUpISO)}
                          </span>
                        </>
                      )}
                      {proj && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className="text-[#A78BFA]">{proj.title}</span>
                        </>
                      )}
                    </div>
                    {item.notes && (
                      <p className="text-xs text-[#A3A3A3] mt-1">{item.notes}</p>
                    )}
                    {item.voiceNote && (
                      <div className="mt-2 max-w-md" data-action-hover="voice">
                        <VoiceNotePlayer voiceNote={item.voiceNote} compact />
                      </div>
                    )}
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-1.5 self-end sm:self-center shrink-0">
                  <a
                    href={buildGmailComposeUrl({
                      subject: `Follow-up: ${item.title}`,
                      body: `Hi ${item.person},\n\nChecking in on: ${item.title}${
                        item.notes ? `\n\nContext: ${item.notes}` : ''
                      }`,
                    })}
                    target="_blank"
                    rel="noopener noreferrer"
                    onClick={() => onFollowUp(item.id)}
                    aria-label={`Follow up with ${item.person} via Gmail`}
                    className="min-h-[40px] px-3 py-1.5 rounded-xl bg-[#181818] border border-[#262626] text-xs font-medium text-[#38BDF8] hover:border-[#38BDF8] hover:bg-[#38BDF8]/10 transition-colors inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
                  >
                    <Mail className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Gmail</span>
                  </a>
                  <button
                    type="button"
                    onClick={() => onFollowUp(item.id)}
                    className="min-h-[40px] px-3 py-1.5 rounded-xl bg-[#181818] border border-[#262626] text-xs font-medium text-[#F5F5F5] hover:border-[#38BDF8] hover:bg-[#38BDF8]/10 transition-colors inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
                  >
                    <Send className="w-3.5 h-3.5 text-[#FBBF24]" aria-hidden="true" />
                    <span>Follow Up</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleShareItem(item)}
                    aria-label={`Share or delegate ${item.title}`}
                    className="min-h-[40px] px-2.5 py-1.5 rounded-xl bg-[#181818] border border-[#262626] text-xs font-medium text-[#A3A3A3] hover:text-[#F5F5F5] hover:border-[#38BDF8] hover:bg-[#38BDF8]/10 transition-colors inline-flex items-center gap-1 whitespace-nowrap shrink-0"
                  >
                    <Share2 className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>{copiedId === item.id ? 'Copied' : 'Share'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => triggerDelete(item.id, () => onDelete(item.id))}
                    data-action-hover="trash"
                    aria-label={`Delete waiting item ${item.title}`}
                    className={`min-h-[40px] min-w-[40px] flex items-center justify-center rounded-xl border transition-colors ${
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
      )}

      {doneItems.length > 0 && (
        <div className="space-y-2 pt-2">
          <p className="text-xs font-medium text-[#A3A3A3]">
            Received / Completed ({doneItems.length})
          </p>
          <div className="rounded-2xl bg-[#0D0D0D] border border-[#262626] divide-y divide-[#262626] overflow-hidden">
            {doneItems.map((item) => {
              const completing = isCompleting(item.id);
              const deleting = isDeleting(item.id);
              return (
                <div
                  key={item.id}
                  className={`px-4 py-3 flex items-center justify-between gap-3 ring-1 ring-inset transition-all duration-250 ease-out ${
                    deleting
                      ? 'bg-[#DC2626]/15 ring-[#DC2626]/70 opacity-0 -translate-x-4 scale-[0.97] pointer-events-none'
                      : 'ring-transparent hover:ring-[#38BDF8] hover:bg-[#38BDF8]/10 has-[[data-action-hover]:hover]:ring-transparent has-[[data-action-hover]:hover]:bg-transparent'
                  }`}
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <button
                      type="button"
                      data-action-hover="tick"
                      onClick={() =>
                        triggerComplete(
                          item.id,
                          () => onToggleComplete(item.id),
                          { exitRow: false }
                        )
                      }
                      aria-label={`Reopen waiting item ${item.title}`}
                      className={`min-h-[40px] min-w-[40px] -ml-1.5 rounded-xl border flex items-center justify-center transition-colors ${
                        completing
                          ? 'bg-[#22C55E] border-[#4ADE80] text-[#000000] animate-tick-pop'
                          : 'border-transparent text-[#34D399] hover:text-[#000000] hover:border-[#4ADE80] hover:bg-[#22C55E]'
                      }`}
                    >
                      <CheckCircle2 className="w-4 h-4" aria-hidden="true" />
                    </button>
                    <span className="text-sm text-[#A3A3A3] line-through truncate">
                      {item.title} ({item.person})
                    </span>
                  </div>
                  <button
                    type="button"
                    data-action-hover="trash"
                    onClick={() => triggerDelete(item.id, () => onDelete(item.id))}
                    aria-label={`Delete completed waiting item ${item.title}`}
                    className={`min-h-[40px] min-w-[40px] rounded-xl border flex items-center justify-center transition-colors ${
                      deleting
                        ? 'bg-[#DC2626] border-[#F87171] text-[#FFFFFF] animate-trash-shake'
                        : 'border-transparent text-[#A3A3A3] hover:text-[#FFFFFF] hover:border-[#F87171] hover:bg-[#DC2626]'
                    }`}
                  >
                    <Trash2 className="w-4 h-4" aria-hidden="true" />
                  </button>
                </div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}
