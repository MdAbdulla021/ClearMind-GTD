import { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowUpRight,
  Calendar,
  CheckCircle2,
  Share2,
  Sparkles,
} from 'lucide-react';
import { WEEKLY_REVIEW_STEPS } from '../../data/gtdConstants';
import type { MoreSectionId, TabId, WeeklyReviewState } from '../../types/gtd';
import { formatShortDate } from '../../utils/gtdLogic';
import { useActionFeedback } from '../../hooks/useActionFeedback';
import { appendDictatedText } from '../../utils/voiceLogic';
import { VoiceMicButton } from '../VoiceControls';

interface WeeklyReviewPanelProps {
  review: WeeklyReviewState;
  inboxCount: number;
  missingActionProjectsCount: number;
  endowedStepIds?: string[];
  onBlockWeeklyReview?: () => Promise<
    { ok: boolean; targetDateISO: string; syncedToGoogle: boolean } | void
  >;
  onToggleStep: (stepId: string) => void;
  onUpdateNote: (note: string) => void;
  onFinishReview: () => void;
  onJump: (tab: TabId, moreSection?: MoreSectionId) => void;
  onShareWeeklyReview?: () => void;
}

export function WeeklyReviewPanel({
  review,
  inboxCount,
  missingActionProjectsCount,
  endowedStepIds = [],
  onBlockWeeklyReview,
  onToggleStep,
  onUpdateNote,
  onFinishReview,
  onJump,
  onShareWeeklyReview,
}: WeeklyReviewPanelProps) {
  const [justFinished, setJustFinished] = useState(false);
  const [blockingReview, setBlockingReview] = useState(false);
  const [blockFeedback, setBlockFeedback] = useState('');
  const { isCompleting, triggerComplete } = useActionFeedback();

  const endowedSet = useMemo(() => new Set(endowedStepIds), [endowedStepIds]);
  const effectiveCheckedSet = useMemo(() => {
    const set = new Set(review.completedStepIds);
    endowedStepIds.forEach((id) => set.add(id));
    return set;
  }, [review.completedStepIds, endowedStepIds]);

  const completedCount = effectiveCheckedSet.size;
  const totalCount = WEEKLY_REVIEW_STEPS.length;
  const allChecked = completedCount === totalCount;
  const progressPct = Math.round((completedCount / totalCount) * 100);

  const phases: Array<'Get Clear' | 'Get Current' | 'Get Creative'> = [
    'Get Clear',
    'Get Current',
    'Get Creative',
  ];

  const handleFinish = () => {
    onFinishReview();
    setJustFinished(true);
  };

  const handleBlockNextReview = async () => {
    if (!onBlockWeeklyReview || blockingReview) return;
    setBlockingReview(true);
    try {
      const res = await onBlockWeeklyReview();
      if (res && res.ok) {
        setBlockFeedback(
          res.syncedToGoogle
            ? `Scheduled 30m Weekly Review on Google Calendar (${formatShortDate(res.targetDateISO)}).`
            : `Scheduled 30m Weekly Review on ${formatShortDate(res.targetDateISO)}.`
        );
      }
    } finally {
      setBlockingReview(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
        <div>
          <h2 className="text-xl font-semibold text-[#F5F5F5]">
            Guided Weekly Review
          </h2>
          <p className="text-xs text-[#A3A3A3] mt-0.5">
            The critical success factor in GTD — keep your system Clean, Clear, Current & Complete.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2.5">
          {review.lastCompletedISO && (
            <p className="text-xs text-[#34D399] tabular-nums">
              Last completed {formatShortDate(review.lastCompletedISO)}
            </p>
          )}
          {onBlockWeeklyReview && (
            <button
              type="button"
              onClick={() => void handleBlockNextReview()}
              disabled={blockingReview}
              className="min-h-[36px] px-3 py-1.5 rounded-xl bg-[#0D0D0D] border border-[#262626] text-xs font-medium text-[#F5F5F5] hover:border-[#38BDF8] hover:bg-[#38BDF8]/10 transition-colors inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
            >
              <Calendar className="w-3.5 h-3.5 text-[#38BDF8]" aria-hidden="true" />
              <span>{blockingReview ? 'Scheduling...' : 'Block 30m Review'}</span>
            </button>
          )}
          {review.lastCompletedISO && onShareWeeklyReview && !justFinished && (
            <button
              type="button"
              onClick={onShareWeeklyReview}
              className="min-h-[36px] px-3 py-1.5 rounded-xl bg-[#0D0D0D] border border-[#262626] text-xs font-medium text-[#F5F5F5] hover:border-[#38BDF8] hover:bg-[#38BDF8]/10 transition-colors inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
            >
              <Share2 className="w-3.5 h-3.5 text-[#34D399]" aria-hidden="true" />
              <span>Share Review</span>
            </button>
          )}
        </div>
      </div>

      {blockFeedback && (
        <p className="text-xs text-[#34D399]" role="status">
          {blockFeedback}
        </p>
      )}

      {/* Celebration Banner */}
      {justFinished && (
        <div className="p-5 rounded-2xl bg-[#34D399]/10 border border-[#34D399]/40 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-start gap-3">
            <Sparkles className="w-5 h-5 text-[#34D399] shrink-0 mt-0.5" aria-hidden="true" />
            <div>
              <h3 className="text-sm font-semibold text-[#F5F5F5]">
                Clean, Clear, Current & Complete
              </h3>
              <p className="text-xs text-[#A3A3A3] mt-0.5">
                Weekly Review logged for today. Enjoy a stress-free, trusted system for the week ahead.
              </p>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-3 self-end sm:self-center">
            {onShareWeeklyReview && (
              <button
                type="button"
                onClick={onShareWeeklyReview}
                className="min-h-[38px] px-3.5 py-1.5 rounded-xl bg-[#34D399] text-[#000000] text-xs font-semibold hover:bg-[#38BDF8] hover:text-[#000000] transition-colors inline-flex items-center gap-1.5 whitespace-nowrap"
              >
                <Share2 className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Share Weekly Review</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => setJustFinished(false)}
              className="text-xs font-medium text-[#34D399] hover:underline"
            >
              Dismiss
            </button>
          </div>
        </div>
      )}

      {/* System Health Snapshot */}
      <div className="p-4 rounded-2xl bg-[#0D0D0D] border border-[#262626] space-y-3">
        <div className="flex items-center justify-between text-xs">
          <span className="font-medium text-[#F5F5F5]">
            Review Progress ({completedCount}/{totalCount} steps)
          </span>
          <span className="font-mono tabular-nums text-[#E5E5E5]">
            {progressPct}%
          </span>
        </div>
        <div className="h-2 rounded-full bg-[#000000] overflow-hidden">
          <div
            className="h-full bg-[#E5E5E5] transition-all duration-200"
            style={{ width: `${progressPct}%` }}
          />
        </div>
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-[#A3A3A3] pt-1">
          <span>
            Inbox:{' '}
            <strong
              className={`font-mono tabular-nums ${
                inboxCount === 0 ? 'text-[#34D399]' : 'text-[#E5E5E5]'
              }`}
            >
              {inboxCount === 0 ? 'Zero' : `${inboxCount} remaining`}
            </strong>
          </span>
          <span aria-hidden="true">·</span>
          <span className="inline-flex items-center gap-1">
            {missingActionProjectsCount > 0 && (
              <AlertTriangle className="w-3.5 h-3.5 text-[#FBBF24]" aria-hidden="true" />
            )}
            Projects without Next Action:{' '}
            <strong
              className={`font-mono tabular-nums ${
                missingActionProjectsCount === 0
                  ? 'text-[#34D399]'
                  : 'text-[#FBBF24]'
              }`}
            >
              {missingActionProjectsCount}
            </strong>
          </span>
        </div>
      </div>

      {/* Checklist Phases */}
      <div className="space-y-5">
        {phases.map((phase) => {
          const steps = WEEKLY_REVIEW_STEPS.filter((s) => s.phase === phase);
          return (
            <section key={phase} className="space-y-2.5">
              <h3 className="text-sm font-semibold text-[#A78BFA] px-1">
                {phase}
              </h3>
              <div className="rounded-2xl bg-[#0D0D0D] border border-[#262626] divide-y divide-[#262626] overflow-hidden">
                {steps.map((step) => {
                  const isEndowed = endowedSet.has(step.id);
                  const checked = effectiveCheckedSet.has(step.id);
                  const completing = isCompleting(step.id);
                  return (
                    <div
                      key={step.id}
                      className={`px-4 py-3.5 flex items-start justify-between gap-3 ring-1 ring-inset transition-all duration-200 ${
                        completing
                          ? 'bg-[#22C55E]/15 ring-[#22C55E]/70'
                          : 'ring-transparent hover:ring-[#38BDF8] hover:bg-[#38BDF8]/10 has-[[data-action-hover]:hover]:ring-transparent has-[[data-action-hover]:hover]:bg-transparent'
                      }`}
                    >
                      <div className="flex items-start gap-2.5 min-w-0 flex-1">
                        <button
                          type="button"
                          data-action-hover="tick"
                          onClick={() =>
                            triggerComplete(
                              step.id,
                              () => onToggleStep(step.id),
                              { exitRow: false }
                            )
                          }
                          aria-label={`Toggle review step: ${step.title}`}
                          className={`min-h-[44px] min-w-[44px] -ml-2 -mt-1 rounded-xl border flex items-center justify-center shrink-0 transition-colors ${
                            completing
                              ? 'bg-[#22C55E] border-[#4ADE80] text-[#000000] animate-tick-pop'
                              : checked
                              ? 'border-transparent text-[#34D399] hover:text-[#000000] hover:border-[#4ADE80] hover:bg-[#22C55E]'
                              : 'border-transparent text-[#A3A3A3] hover:text-[#000000] hover:border-[#4ADE80] hover:bg-[#22C55E]'
                          }`}
                        >
                          <CheckCircle2 className="w-5 h-5" aria-hidden="true" />
                        </button>
                        <div className="min-w-0 pt-0.5">
                          <div className="flex flex-wrap items-center gap-2">
                            <p
                              className={`text-sm font-medium ${
                                checked
                                  ? 'text-[#A3A3A3] line-through'
                                  : 'text-[#F5F5F5]'
                              }`}
                            >
                              {step.title}
                            </p>
                            {isEndowed && !review.completedStepIds.includes(step.id) && (
                              <span className="text-[11px] font-medium text-[#34D399]">
                                Auto-verified
                              </span>
                            )}
                          </div>
                          <p className="text-xs text-[#A3A3A3] mt-0.5">
                            {step.description}
                          </p>
                        </div>
                      </div>

                      {step.targetTab && (
                        <button
                          type="button"
                          onClick={() =>
                            onJump(step.targetTab!, step.targetMoreSection)
                          }
                          className="min-h-[38px] px-3 py-1.5 rounded-lg bg-[#181818] border border-[#262626] text-xs font-medium text-[#E5E5E5] hover:border-[#38BDF8] hover:bg-[#38BDF8]/10 hover:text-[#F5F5F5] transition-colors inline-flex items-center gap-1 shrink-0 whitespace-nowrap"
                        >
                          <span>Open</span>
                          <ArrowUpRight className="w-3.5 h-3.5" aria-hidden="true" />
                        </button>
                      )}
                    </div>
                  );
                })}
              </div>
            </section>
          );
        })}
      </div>

      {/* Review Reflection & Complete CTA */}
      <div className="p-4 rounded-2xl bg-[#0D0D0D] border border-[#262626] space-y-4">
        <div>
          <div className="flex items-center justify-between mb-1.5">
            <label
              htmlFor="wr-reflection"
              className="block text-xs font-medium text-[#F5F5F5]"
            >
              Weekly reflection &amp; focus note
            </label>
            <VoiceMicButton
              label="Dictate weekly reflection"
              onTranscript={(spoken) =>
                onUpdateNote(
                  appendDictatedText(review.reflectionNote, spoken, 'newline')
                )
              }
            />
          </div>
          <textarea
            id="wr-reflection"
            rows={2}
            value={review.reflectionNote}
            onChange={(e) => onUpdateNote(e.target.value)}
            placeholder="Key wins, adjustments, or focus areas for the coming week..."
            className="w-full px-3.5 py-2.5 rounded-xl bg-[#000000] border border-[#262626] text-sm text-[#F5F5F5]"
          />
        </div>

        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <p className="text-xs text-[#A3A3A3]">
            {allChecked
              ? 'All review steps checked off!'
              : 'Complete each step above, then record your Weekly Review.'}
          </p>
          <button
            type="button"
            onClick={handleFinish}
            className="min-h-[44px] px-5 py-2.5 rounded-xl bg-[#34D399] text-[#000000] text-sm font-semibold hover:bg-[#34D399]/90 whitespace-nowrap"
          >
            Complete Weekly Review
          </button>
        </div>
      </div>
    </div>
  );
}
