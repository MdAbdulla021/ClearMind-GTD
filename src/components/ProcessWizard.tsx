import { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  Archive,
  ArrowLeft,
  Calendar,
  CheckCircle2,
  Clock,
  FolderPlus,
  MapPin,
  Pause,
  Play,
  Sparkles,
  Trash2,
  UserCheck,
  Wand2,
  X,
} from 'lucide-react';
import type {
  CalendarItemKind,
  EnergyLevel,
  GtdContext,
  InboxItem,
  PriorityLevel,
  Project,
  SomedayCategory,
  TimeEstimate,
} from '../types/gtd';
import { parseGoogleMapsShareOrText } from '../utils/googleLinks';
import {
  ALL_CONTEXTS,
  addDaysToISO,
  getActionClarityHint,
  getLocalTodayISO,
} from '../utils/gtdLogic';
import {
  getInboxZeroReflection,
  heuristicClarifySuggestion,
  type AiClarifySuggestion,
} from '../utils/hookEngine';
import { appendDictatedText } from '../utils/voiceLogic';
import { VoiceMicButton, VoiceNotePlayer } from './VoiceControls';

interface ProcessWizardProps {
  open: boolean;
  inbox: InboxItem[];
  projects: Project[];
  frequentPlaces?: string[];
  clarifiedThisWeek?: number;
  onClose: () => void;
  onTrash: (inboxId: string) => void;
  onSomeday: (
    inboxId: string,
    title: string,
    category: SomedayCategory,
    notes?: string,
    keepVoiceNote?: boolean
  ) => void;
  onTickler: (
    inboxId: string,
    title: string,
    targetDateISO: string,
    notes?: string,
    keepVoiceNote?: boolean,
    alsoAddCalendar?: boolean
  ) => void;
  onReference: (
    inboxId: string,
    title: string,
    tag: string,
    content: string,
    keepVoiceNote?: boolean
  ) => void;
  onDoNowTwoMin: (
    inboxId: string,
    completedActionTitle: string,
    projectId?: string,
    keepVoiceNote?: boolean
  ) => void;
  onDelegate: (
    inboxId: string,
    title: string,
    person: string,
    notes?: string,
    projectId?: string,
    keepVoiceNote?: boolean
  ) => void;
  onDeferCalendar: (
    inboxId: string,
    ev: {
      title: string;
      dateISO: string;
      timeLabel?: string;
      kind: CalendarItemKind;
      location?: string;
    },
    alsoAddToGoogle?: boolean
  ) => void;
  googleCalendarConnected?: boolean;
  onDeferNextAction: (
    inboxId: string,
    action: {
      title: string;
      context: GtdContext;
      timeMinutes: TimeEstimate;
      energy: EnergyLevel;
      priority: PriorityLevel;
      projectId?: string;
      phoneNumber?: string;
      errandLocation?: string;
      agendaPerson?: string;
      notes?: string;
    },
    keepVoiceNote?: boolean
  ) => void;
  onCreateProject: (title: string, outcome: string) => string;
  onBlockWeeklyReview?: () => Promise<
    { ok: boolean; targetDateISO: string; syncedToGoogle: boolean } | void
  >;
  onOpenTickler?: () => void;
}

type StepMode =
  | 'root'
  | 'non-actionable'
  | 'someday-form'
  | 'tickler-form'
  | 'reference-form'
  | 'actionable'
  | 'two-min-timer'
  | 'delegate-form'
  | 'calendar-form'
  | 'next-action-form';

const SOMEDAY_CATEGORIES: SomedayCategory[] = [
  'Ideas',
  'Trips',
  'Books',
  'Skills',
  'Home',
  'Career',
];

export function ProcessWizard({
  open,
  inbox,
  projects,
  frequentPlaces = ['Home', 'Office', 'Grocery', 'Pharmacy'],
  clarifiedThisWeek = 0,
  onClose,
  onTrash,
  onSomeday,
  onTickler,
  onReference,
  onDoNowTwoMin,
  onDelegate,
  onDeferCalendar,
  onDeferNextAction,
  onCreateProject,
  googleCalendarConnected = false,
  onBlockWeeklyReview,
  onOpenTickler,
}: ProcessWizardProps) {
  const currentItem = inbox[0];
  const todayISO = getLocalTodayISO();

  const [step, setStep] = useState<StepMode>('root');

  // Swipe gesture state for root card
  const swipeStartXRef = useRef<number | null>(null);
  const [swipeDx, setSwipeDx] = useState(0);

  // Opt-in AI Clarify Assist state
  const [aiLoading, setAiLoading] = useState(false);
  const [aiNotice, setAiNotice] = useState<string | null>(null);
  const [aiSuggestion, setAiSuggestion] = useState<AiClarifySuggestion | null>(null);
  const aiAbortRef = useRef<AbortController | null>(null);

  // Actionable clarify fields
  const [isMultiStep, setIsMultiStep] = useState(false);
  const [selectedProjectId, setSelectedProjectId] = useState('');
  const [newProjectTitle, setNewProjectTitle] = useState('');
  const [newProjectOutcome, setNewProjectOutcome] = useState('');
  const [actionTitle, setActionTitle] = useState('');

  // Someday form
  const [somedayCat, setSomedayCat] = useState<SomedayCategory>('Ideas');

  // Tickler form
  const [ticklerDate, setTicklerDate] = useState(() => addDaysToISO(todayISO, 7));

  // Reference form
  const [refTag, setRefTag] = useState('General');
  const [refContent, setRefContent] = useState('');

  // 2-min timer + celebration
  const [secondsLeft, setSecondsLeft] = useState(120);
  const [timerRunning, setTimerRunning] = useState(false);
  const [twoMinBanner, setTwoMinBanner] = useState<string | null>(null);

  // Delegate form
  const [delegatePerson, setDelegatePerson] = useState('');
  const [delegateNote, setDelegateNote] = useState('');

  // Calendar form
  const [calDate, setCalDate] = useState(todayISO);
  const [calTime, setCalTime] = useState('');
  const [calKind, setCalKind] = useState<CalendarItemKind>('appointment');

  // Next Action form
  const [context, setContext] = useState<GtdContext>('@At Computer');
  const [timeMinutes, setTimeMinutes] = useState<TimeEstimate>(15);
  const [energy, setEnergy] = useState<EnergyLevel>('medium');
  const [priority, setPriority] = useState<PriorityLevel>('medium');
  const [phoneNumber, setPhoneNumber] = useState('');
  const [errandLocation, setErrandLocation] = useState('');
  const [agendaPerson, setAgendaPerson] = useState('');
  const [keepVoiceAudio, setKeepVoiceAudio] = useState(true);
  const [keepActionVoiceAudio, setKeepActionVoiceAudio] = useState(false);
  const [ticklerAddCalendar, setTicklerAddCalendar] = useState(false);
  const [deferAlsoGoogleCal, setDeferAlsoGoogleCal] = useState(true);

  const [reviewBookedMsg, setReviewBookedMsg] = useState<string | null>(null);
  const [formError, setFormError] = useState('');

  const zeroReflection = useMemo(
    () => getInboxZeroReflection(clarifiedThisWeek),
    [clarifiedThisWeek]
  );

  // Reset wizard fields whenever top item changes or modal opens
  useEffect(() => {
    if (!open || !currentItem) return;
    const mapsFromItem = parseGoogleMapsShareOrText(
      `${currentItem.text} ${currentItem.notes || ''} ${currentItem.sharedUrl || ''}`
    );
    const detectedPlace =
      currentItem.detectedLocation || mapsFromItem.placeName || '';

    setStep('root');
    setSwipeDx(0);
    aiAbortRef.current?.abort();
    aiAbortRef.current = null;
    setAiLoading(false);
    setAiNotice(null);
    setAiSuggestion(null);
    setIsMultiStep(false);
    setSelectedProjectId('');
    setNewProjectTitle('');
    setNewProjectOutcome('');
    setActionTitle(currentItem.text);
    setSomedayCat('Ideas');
    setTicklerDate(addDaysToISO(getLocalTodayISO(), 7));
    setRefTag('General');
    setRefContent(currentItem.notes || currentItem.sharedUrl || '');
    setSecondsLeft(120);
    setTimerRunning(false);
    setDelegatePerson('');
    setDelegateNote(currentItem.notes || '');
    setCalDate(getLocalTodayISO());
    setCalTime('');
    setCalKind('appointment');
    setContext(detectedPlace ? '@Errands' : '@At Computer');
    setTimeMinutes(15);
    setEnergy('medium');
    setPriority('medium');
    setPhoneNumber('');
    setErrandLocation(detectedPlace);
    setAgendaPerson('');
    setKeepVoiceAudio(true);
    setKeepActionVoiceAudio(false);
    setTicklerAddCalendar(false);
    setDeferAlsoGoogleCal(true);
    setFormError('');
  }, [open, currentItem?.id]);

  useEffect(() => {
    if (!open) {
      aiAbortRef.current?.abort();
      aiAbortRef.current = null;
      setAiLoading(false);
      setTwoMinBanner(null);
      setReviewBookedMsg(null);
    }
  }, [open]);

  // 2-Minute Countdown Timer
  useEffect(() => {
    if (!open || step !== 'two-min-timer' || !timerRunning) return;
    const id = window.setInterval(() => {
      setSecondsLeft((s) => (s > 0 ? s - 1 : 0));
    }, 1000);
    return () => window.clearInterval(id);
  }, [open, step, timerRunning]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  }, [open, onClose]);

  if (!open) return null;

  const ensureProjectId = (): string | undefined => {
    if (!isMultiStep) return undefined;
    if (selectedProjectId === '__NEW__') {
      if (!newProjectTitle.trim()) return undefined;
      return onCreateProject(
        newProjectTitle.trim(),
        newProjectOutcome.trim() || `Complete ${newProjectTitle.trim()}`
      );
    }
    return selectedProjectId || undefined;
  };

  const validateActionableStep = (): boolean => {
    if (!actionTitle.trim()) {
      setFormError('Describe the very next physical action.');
      return false;
    }
    if (isMultiStep && selectedProjectId === '__NEW__' && !newProjectTitle.trim()) {
      setFormError('Enter a title for the new Project.');
      return false;
    }
    setFormError('');
    return true;
  };

  const runAiClarifyAssist = async () => {
    if (!currentItem || aiLoading) return;
    const itemIdAtStart = currentItem.id;
    aiAbortRef.current?.abort();
    const controller = new AbortController();
    aiAbortRef.current = controller;
    const timeoutId = window.setTimeout(() => controller.abort(), 8000);

    setAiLoading(true);
    setAiNotice(null);

    try {
      const response = await fetch('/api/clarify', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        signal: controller.signal,
        body: JSON.stringify({
          text: currentItem.text,
          notes: currentItem.notes,
          activeProjects: projects
            .filter((p) => p.status === 'active')
            .map((p) => ({ title: p.title })),
          frequentPlaces,
        }),
      });

      if (controller.signal.aborted || currentItem.id !== itemIdAtStart) return;

      if (!response.ok) {
        const data = (await response.json().catch(() => ({}))) as {
          error?: string;
        };
        const fallback = heuristicClarifySuggestion(
          currentItem.text,
          currentItem.notes,
          frequentPlaces
        );
        setAiSuggestion(fallback);
        setAiNotice(
          data.error ||
            'AI assist unavailable — loaded instant local GTD suggestion (editable).'
        );
        return;
      }

      const rawJson = (await response.json()) as
        | { suggestion?: AiClarifySuggestion }
        | AiClarifySuggestion;
      const resolved =
        rawJson && typeof rawJson === 'object' && 'suggestion' in rawJson && rawJson.suggestion
          ? rawJson.suggestion
          : (rawJson as AiClarifySuggestion);

      if (!resolved || typeof resolved.suggestedTitle !== 'string') {
        const fallback = heuristicClarifySuggestion(
          currentItem.text,
          currentItem.notes,
          frequentPlaces
        );
        setAiSuggestion(fallback);
        setAiNotice(
          'AI assist unavailable — loaded instant local GTD suggestion (editable).'
        );
        return;
      }

      setAiSuggestion(resolved);
    } catch {
      if (currentItem.id !== itemIdAtStart) return;
      const fallback = heuristicClarifySuggestion(
        currentItem.text,
        currentItem.notes,
        frequentPlaces
      );
      setAiSuggestion(fallback);
      setAiNotice(
        'AI assist timed out or offline — loaded instant local GTD suggestion (editable).'
      );
    } finally {
      window.clearTimeout(timeoutId);
      if (aiAbortRef.current === controller) {
        aiAbortRef.current = null;
      }
      setAiLoading(false);
    }
  };

  const applyAiSuggestion = (sug: AiClarifySuggestion) => {
    setActionTitle(sug.suggestedTitle || currentItem.text);
    setContext(sug.suggestedContext);
    setTimeMinutes(sug.timeMinutes);
    setEnergy(sug.energy);
    setPriority(sug.priority);
    if (sug.suggestedLocation) setErrandLocation(sug.suggestedLocation);
    if (sug.suggestedPerson) setDelegatePerson(sug.suggestedPerson);
    if (sug.suggestedTag) setRefTag(sug.suggestedTag);
    if (sug.isMultiStepProject) {
      setIsMultiStep(true);
      setSelectedProjectId('__NEW__');
      setNewProjectTitle(sug.suggestedProjectTitle || currentItem.text);
      setNewProjectOutcome(
        sug.suggestedProjectOutcome || `Complete ${currentItem.text}`
      );
    }

    switch (sug.recommendedBucket) {
      case 'two-min':
        setSecondsLeft(120);
        setTimerRunning(true);
        setStep('two-min-timer');
        break;
      case 'calendar':
        setStep('calendar-form');
        break;
      case 'delegate':
        setStep('delegate-form');
        break;
      case 'someday':
        setStep('someday-form');
        break;
      case 'reference':
        setStep('reference-form');
        break;
      case 'tickler':
        setStep('tickler-form');
        break;
      default:
        setStep('next-action-form');
        break;
    }
  };

  const handleRootPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    swipeStartXRef.current = e.clientX;
  };
  const handleRootPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (swipeStartXRef.current === null) return;
    const dx = e.clientX - swipeStartXRef.current;
    setSwipeDx(Math.max(-120, Math.min(120, dx)));
  };
  const handleRootPointerEnd = () => {
    if (swipeStartXRef.current === null) return;
    const dx = swipeDx;
    swipeStartXRef.current = null;
    setSwipeDx(0);
    if (dx > 70) {
      setStep('actionable');
    } else if (dx < -70) {
      setStep('non-actionable');
    }
  };

  const handleBlockReview = async () => {
    if (!onBlockWeeklyReview) return;
    const res = await onBlockWeeklyReview();
    if (res && res.ok) {
      setReviewBookedMsg(
        res.syncedToGoogle
          ? `Weekly Review booked on Google Calendar (${res.targetDateISO}).`
          : `Weekly Review added to Hard Landscape (${res.targetDateISO}).`
      );
    }
  };

  const clarityHint = getActionClarityHint(actionTitle);
  const mins = Math.floor(secondsLeft / 60);
  const secs = String(secondsLeft % 60).padStart(2, '0');

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="process-wizard-title"
      className="fixed inset-0 z-50 flex items-end md:items-center justify-center bg-black/75 backdrop-blur-sm p-0 md:p-4"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full md:max-w-2xl max-h-[92vh] flex flex-col bg-[#0D0D0D] border-t md:border border-[#262626] rounded-t-3xl md:rounded-2xl shadow-2xl overflow-hidden">
        <div className="md:hidden pt-3 pb-1 flex justify-center">
          <span className="w-10 h-1.5 rounded-full bg-[#262626]" />
        </div>

        {/* Header */}
        <div className="px-5 py-3.5 border-b border-[#262626] flex items-center justify-between">
          <div>
            <h2
              id="process-wizard-title"
              className="text-base font-semibold text-[#F5F5F5]"
            >
              Clarify & Process Inbox
            </h2>
            <p className="text-xs text-[#A3A3A3] mt-0.5 tabular-nums">
              {inbox.length > 0
                ? `${inbox.length} ${inbox.length === 1 ? 'item' : 'items'} left · Swipe or tap to clarify`
                : 'Inbox Zero achieved'}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close process wizard"
            className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl border border-transparent text-[#A3A3A3] hover:text-[#F5F5F5] hover:border-[#38BDF8] hover:bg-[#38BDF8]/10 transition-colors"
          >
            <X className="w-5 h-5" aria-hidden="true" />
          </button>
        </div>

        {/* Body */}
        <div className="p-5 overflow-y-auto space-y-5 flex-1">
          {twoMinBanner && (
            <div className="px-3.5 py-2.5 rounded-xl bg-[#34D399]/10 border border-[#34D399]/35 text-xs text-[#34D399] font-medium">
              {twoMinBanner}
            </div>
          )}

          {!currentItem ? (
            <div className="py-8 text-center space-y-4">
              <div className="w-12 h-12 rounded-full bg-[#34D399]/15 text-[#34D399] flex items-center justify-center mx-auto">
                <CheckCircle2 className="w-6 h-6" aria-hidden="true" />
              </div>
              <div className="space-y-1">
                <h3 className="text-lg font-semibold text-[#F5F5F5]">
                  {zeroReflection.title}
                </h3>
                <p className="text-sm text-[#A3A3A3] max-w-sm mx-auto">
                  {zeroReflection.subtitle}
                </p>
                <p className="text-xs text-[#A3A3A3]/80 max-w-sm mx-auto">
                  {zeroReflection.tip}
                </p>
              </div>

              {reviewBookedMsg && (
                <p className="text-xs text-[#38BDF8]">{reviewBookedMsg}</p>
              )}

              {/* Post-Reward Investment Prompts */}
              <div className="pt-2 flex flex-wrap items-center justify-center gap-2.5">
                {onBlockWeeklyReview && (
                  <button
                    type="button"
                    onClick={() => void handleBlockReview()}
                    className="min-h-[42px] px-4 py-2 rounded-xl bg-[#141414] border border-[#262626] text-xs font-medium text-[#F5F5F5] hover:border-[#38BDF8] hover:bg-[#38BDF8]/10 transition-colors"
                  >
                    Block 30m for Weekly Review on Calendar
                  </button>
                )}
                {onOpenTickler && (
                  <button
                    type="button"
                    onClick={() => {
                      onClose();
                      onOpenTickler();
                    }}
                    className="min-h-[42px] px-4 py-2 rounded-xl bg-[#141414] border border-[#262626] text-xs font-medium text-[#FBBF24] hover:border-[#38BDF8] hover:bg-[#38BDF8]/10 transition-colors"
                  >
                    File a Future Tickler
                  </button>
                )}
                <button
                  type="button"
                  onClick={onClose}
                  className="min-h-[42px] px-5 py-2 rounded-xl bg-[#E5E5E5] text-[#000000] text-xs font-semibold hover:bg-[#38BDF8] transition-colors"
                >
                  Done
                </button>
              </div>
            </div>
          ) : (
            <>
              {/* Swipeable Current Item Card */}
              <div
                onPointerDown={step === 'root' ? handleRootPointerDown : undefined}
                onPointerMove={step === 'root' ? handleRootPointerMove : undefined}
                onPointerUp={step === 'root' ? handleRootPointerEnd : undefined}
                onPointerCancel={step === 'root' ? handleRootPointerEnd : undefined}
                style={
                  step === 'root' && swipeDx !== 0
                    ? {
                        transform: `translateX(${swipeDx}px) rotate(${swipeDx * 0.03}deg)`,
                      }
                    : undefined
                }
                className={`p-4 rounded-xl bg-[#000000] border transition-colors touch-pan-y select-none ${
                  swipeDx > 40
                    ? 'border-[#34D399]'
                    : swipeDx < -40
                    ? 'border-[#A78BFA]'
                    : 'border-[#262626]'
                }`}
              >
                <div className="flex items-center justify-between gap-2 text-xs text-[#A3A3A3] mb-1">
                  <span>Current Top Inbox Item</span>
                  <div className="flex items-center gap-2">
                    {currentItem.fromTickler && (
                      <span className="text-[#FBBF24]">Surfaced from Tickler</span>
                    )}
                    {currentItem.detectedLocation && (
                      <span className="text-[#38BDF8] inline-flex items-center gap-1">
                        <MapPin className="w-3 h-3" aria-hidden="true" />
                        {currentItem.detectedLocation}
                      </span>
                    )}
                  </div>
                </div>
                <p className="text-base font-semibold text-[#F5F5F5]">
                  {currentItem.text}
                </p>
                {currentItem.notes && (
                  <p className="text-xs text-[#A3A3A3] mt-1.5">
                    {currentItem.notes}
                  </p>
                )}
                {currentItem.voiceNote && (
                  <div className="mt-2.5">
                    <VoiceNotePlayer voiceNote={currentItem.voiceNote} compact />
                  </div>
                )}

                {step === 'root' && (
                  <div className="mt-3 pt-2.5 border-t border-[#262626] flex items-center justify-between gap-2">
                    <span className="text-[11px] text-[#A3A3A3]">
                      Swipe left: Non-actionable · Swipe right: Actionable
                    </span>
                    <button
                      type="button"
                      onClick={() => void runAiClarifyAssist()}
                      disabled={aiLoading}
                      className="min-h-[34px] px-3 py-1 rounded-full bg-[#141414] border border-[#262626] hover:border-[#38BDF8] text-xs font-medium text-[#38BDF8] inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 disabled:opacity-50"
                    >
                      <Wand2 className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>{aiLoading ? 'Thinking...' : 'AI Clarify Assist'}</span>
                    </button>
                  </div>
                )}
              </div>

              {/* Opt-in AI Clarify Suggestion Card */}
              {aiNotice && (
                <p className="text-xs text-[#FBBF24]">{aiNotice}</p>
              )}

              {aiSuggestion && step === 'root' && (
                <div className="p-4 rounded-xl bg-[#141414] border border-[#38BDF8]/40 space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-[#38BDF8] flex items-center gap-1.5">
                      <Sparkles className="w-3.5 h-3.5" aria-hidden="true" />
                      Suggested Clarification
                    </span>
                    <span className="text-[11px] font-mono text-[#A3A3A3]">
                      {aiSuggestion.recommendedBucket} · {aiSuggestion.suggestedContext} ·{' '}
                      {aiSuggestion.timeMinutes >= 60
                        ? '1h+'
                        : `${aiSuggestion.timeMinutes}m`}
                    </span>
                  </div>
                  <p className="text-sm font-medium text-[#F5F5F5]">
                    {aiSuggestion.suggestedTitle}
                  </p>
                  <p className="text-xs text-[#A3A3A3]">{aiSuggestion.rationale}</p>
                  {aiSuggestion.projectSteps.length > 0 && (
                    <p className="text-xs text-[#A78BFA]">
                      Project steps: {aiSuggestion.projectSteps.join(' → ')}
                    </p>
                  )}
                  <div className="flex items-center justify-end gap-2 pt-1">
                    <button
                      type="button"
                      onClick={() => setAiSuggestion(null)}
                      className="min-h-[36px] px-3 rounded-lg text-xs text-[#A3A3A3] hover:text-[#F5F5F5]"
                    >
                      Ignore
                    </button>
                    <button
                      type="button"
                      onClick={() => applyAiSuggestion(aiSuggestion)}
                      className="min-h-[36px] px-3.5 rounded-lg bg-[#E5E5E5] text-[#000000] text-xs font-semibold hover:bg-[#38BDF8] transition-colors"
                    >
                      Apply & Edit
                    </button>
                  </div>
                </div>
              )}

              {formError && (
                <p
                  role="alert"
                  className="px-3.5 py-2.5 rounded-xl bg-[#FB7185]/10 border border-[#FB7185]/30 text-xs text-[#FB7185]"
                >
                  {formError}
                </p>
              )}

              {/* STEP: ROOT QUESTION + 1-TAP COLOR-CODED ACTION DECK */}
              {step === 'root' && (
                <div className="space-y-4">
                  <p className="text-sm font-medium text-[#F5F5F5]">
                    Is this actionable?
                  </p>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <button
                      type="button"
                      onClick={() => setStep('non-actionable')}
                      className="min-h-[60px] p-4 rounded-xl bg-[#181818] border border-[#262626] hover:border-[#38BDF8] hover:bg-[#38BDF8]/10 text-left transition-colors"
                    >
                      <span className="block text-sm font-semibold text-[#F5F5F5]">
                        No — Not Actionable
                      </span>
                      <span className="block text-xs text-[#A3A3A3] mt-0.5">
                        Trash, Someday/Maybe, Tickler, or Reference
                      </span>
                    </button>

                    <button
                      type="button"
                      onClick={() => setStep('actionable')}
                      className="min-h-[60px] p-4 rounded-xl bg-[#181818] border border-[#262626] hover:border-[#38BDF8] hover:bg-[#38BDF8]/10 text-left transition-colors"
                    >
                      <span className="block text-sm font-semibold text-[#F5F5F5]">
                        Yes — Actionable
                      </span>
                      <span className="block text-xs text-[#A3A3A3] mt-0.5">
                        Define outcome, 2-min rule, delegate, or defer
                      </span>
                    </button>
                  </div>

                  {/* 1-Tap Tinder/Mailbox Quick Deck */}
                  <div className="space-y-2 pt-1">
                    <p className="text-[11px] font-medium text-[#A3A3A3]">
                      Or 1-tap route directly
                    </p>
                    <div className="flex flex-wrap gap-1.5">
                      <button
                        type="button"
                        onClick={() => {
                          setSecondsLeft(120);
                          setTimerRunning(true);
                          setStep('two-min-timer');
                        }}
                        className="min-h-[38px] px-3 rounded-xl bg-[#141414] border border-[#262626] hover:border-[#34D399] text-xs font-medium text-[#34D399] whitespace-nowrap"
                      >
                        Do 2m
                      </button>
                      <button
                        type="button"
                        onClick={() => setStep('next-action-form')}
                        className="min-h-[38px] px-3 rounded-xl bg-[#141414] border border-[#262626] hover:border-[#38BDF8] text-xs font-medium text-[#38BDF8] whitespace-nowrap"
                      >
                        Next Action
                      </button>
                      <button
                        type="button"
                        onClick={() => setStep('calendar-form')}
                        className="min-h-[38px] px-3 rounded-xl bg-[#141414] border border-[#262626] hover:border-[#FB7185] text-xs font-medium text-[#FB7185] whitespace-nowrap"
                      >
                        Calendar
                      </button>
                      <button
                        type="button"
                        onClick={() => setStep('delegate-form')}
                        className="min-h-[38px] px-3 rounded-xl bg-[#141414] border border-[#262626] hover:border-[#FBBF24] text-xs font-medium text-[#FBBF24] whitespace-nowrap"
                      >
                        Delegate
                      </button>
                      <button
                        type="button"
                        onClick={() => setStep('someday-form')}
                        className="min-h-[38px] px-3 rounded-xl bg-[#141414] border border-[#262626] hover:border-[#A78BFA] text-xs font-medium text-[#A78BFA] whitespace-nowrap"
                      >
                        Someday
                      </button>
                      <button
                        type="button"
                        onClick={() => setStep('reference-form')}
                        className="min-h-[38px] px-3 rounded-xl bg-[#141414] border border-[#262626] hover:border-[#E5E5E5] text-xs font-medium text-[#E5E5E5] whitespace-nowrap"
                      >
                        Reference
                      </button>
                      <button
                        type="button"
                        onClick={() => onTrash(currentItem.id)}
                        className="min-h-[38px] px-3 rounded-xl bg-[#141414] border border-[#262626] hover:border-[#FB7185] text-xs font-medium text-[#A3A3A3] hover:text-[#FB7185] whitespace-nowrap"
                      >
                        Trash
                      </button>
                    </div>
                  </div>
                </div>
              )}

              {/* STEP: NON-ACTIONABLE CHOICES */}
              {step === 'non-actionable' && (
                <div className="space-y-3">
                  <button
                    type="button"
                    onClick={() => setStep('root')}
                    className="px-2 py-1 rounded-lg border border-transparent text-xs text-[#A3A3A3] hover:text-[#F5F5F5] hover:border-[#38BDF8] hover:bg-[#38BDF8]/10 transition-colors inline-flex items-center gap-1"
                  >
                    <ArrowLeft className="w-3.5 h-3.5" aria-hidden="true" />
                    Back
                  </button>
                  <p className="text-sm font-medium text-[#F5F5F5]">
                    Where does this non-actionable item belong?
                  </p>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <button
                      type="button"
                      onClick={() => onTrash(currentItem.id)}
                      className="min-h-[56px] p-3.5 rounded-xl bg-[#181818] border border-[#262626] hover:border-[#FB7185] hover:bg-[#FB7185]/10 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#38BDF8] transition-colors text-left flex items-center gap-3"
                    >
                      <Trash2 className="w-4 h-4 text-[#FB7185] shrink-0" aria-hidden="true" />
                      <div>
                        <span className="block text-sm font-medium text-[#F5F5F5]">
                          Trash
                        </span>
                        <span className="block text-xs text-[#A3A3A3]">
                          Delete permanently
                        </span>
                      </div>
                    </button>

                    <button
                      type="button"
                      onClick={() => setStep('someday-form')}
                      className="min-h-[56px] p-3.5 rounded-xl bg-[#181818] border border-[#262626] hover:border-[#38BDF8] hover:bg-[#38BDF8]/10 transition-colors text-left flex items-center gap-3"
                    >
                      <Sparkles className="w-4 h-4 text-[#A78BFA] shrink-0" aria-hidden="true" />
                      <div>
                        <span className="block text-sm font-medium text-[#F5F5F5]">
                          Someday / Maybe
                        </span>
                        <span className="block text-xs text-[#A3A3A3]">
                          Incubate for later review
                        </span>
                      </div>
                    </button>

                    <button
                      type="button"
                      onClick={() => setStep('tickler-form')}
                      className="min-h-[56px] p-3.5 rounded-xl bg-[#181818] border border-[#262626] hover:border-[#38BDF8] hover:bg-[#38BDF8]/10 transition-colors text-left flex items-center gap-3"
                    >
                      <Clock className="w-4 h-4 text-[#FBBF24] shrink-0" aria-hidden="true" />
                      <div>
                        <span className="block text-sm font-medium text-[#F5F5F5]">
                          Tickler File
                        </span>
                        <span className="block text-xs text-[#A3A3A3]">
                          Resurface on a future date
                        </span>
                      </div>
                    </button>

                    <button
                      type="button"
                      onClick={() => setStep('reference-form')}
                      className="min-h-[56px] p-3.5 rounded-xl bg-[#181818] border border-[#262626] hover:border-[#38BDF8] hover:bg-[#38BDF8]/10 transition-colors text-left flex items-center gap-3"
                    >
                      <Archive className="w-4 h-4 text-[#E5E5E5] shrink-0" aria-hidden="true" />
                      <div>
                        <span className="block text-sm font-medium text-[#F5F5F5]">
                          Reference
                        </span>
                        <span className="block text-xs text-[#A3A3A3]">
                          Save as A–Z tagged note
                        </span>
                      </div>
                    </button>
                  </div>
                </div>
              )}

              {/* SOMEDAY FORM */}
              {step === 'someday-form' && (
                <div className="space-y-4">
                  <button
                    type="button"
                    onClick={() => setStep('non-actionable')}
                    className="text-xs text-[#A3A3A3] hover:text-[#F5F5F5] inline-flex items-center gap-1"
                  >
                    <ArrowLeft className="w-3.5 h-3.5" aria-hidden="true" />
                    Back
                  </button>
                  <div>
                    <label
                      htmlFor="proc-someday-cat"
                      className="block text-xs text-[#A3A3A3] mb-1.5"
                    >
                      Someday/Maybe category
                    </label>
                    <select
                      id="proc-someday-cat"
                      value={somedayCat}
                      onChange={(e) => setSomedayCat(e.target.value as SomedayCategory)}
                      className="w-full min-h-[44px] px-3 py-2 rounded-xl bg-[#000000] border border-[#262626] text-sm text-[#F5F5F5]"
                    >
                      {SOMEDAY_CATEGORIES.map((c) => (
                        <option key={c} value={c}>
                          {c}
                        </option>
                      ))}
                    </select>
                  </div>
                  {currentItem.voiceNote && (
                    <label className="flex items-center gap-2 text-xs text-[#A3A3A3] cursor-pointer">
                      <input
                        type="checkbox"
                        checked={keepVoiceAudio}
                        onChange={(e) => setKeepVoiceAudio(e.target.checked)}
                        className="rounded border-[#262626] bg-[#0D0D0D] accent-[#A78BFA]"
                      />
                      <span>Keep attached voice audio clip</span>
                    </label>
                  )}
                  <button
                    type="button"
                    onClick={() =>
                      onSomeday(
                        currentItem.id,
                        currentItem.text,
                        somedayCat,
                        currentItem.notes,
                        keepVoiceAudio
                      )
                    }
                    className="w-full min-h-[44px] px-4 py-2.5 rounded-xl bg-[#A78BFA] text-[#000000] text-sm font-semibold hover:bg-[#A78BFA]/90"
                  >
                    Move to Someday / Maybe
                  </button>
                </div>
              )}

              {/* TICKLER FORM */}
              {step === 'tickler-form' && (
                <div className="space-y-4">
                  <button
                    type="button"
                    onClick={() => setStep('non-actionable')}
                    className="text-xs text-[#A3A3A3] hover:text-[#F5F5F5] inline-flex items-center gap-1"
                  >
                    <ArrowLeft className="w-3.5 h-3.5" aria-hidden="true" />
                    Back
                  </button>
                  <div>
                    <label
                      htmlFor="proc-tickler-date"
                      className="block text-xs text-[#A3A3A3] mb-1.5"
                    >
                      Date to resurface in Inbox
                    </label>
                    <input
                      id="proc-tickler-date"
                      type="date"
                      value={ticklerDate}
                      onChange={(e) => setTicklerDate(e.target.value)}
                      className="w-full min-h-[44px] px-3 py-2 rounded-xl bg-[#000000] border border-[#262626] text-sm text-[#F5F5F5]"
                    />
                  </div>
                  {currentItem.voiceNote && (
                    <label className="flex items-center gap-2 text-xs text-[#A3A3A3] cursor-pointer">
                      <input
                        type="checkbox"
                        checked={keepVoiceAudio}
                        onChange={(e) => setKeepVoiceAudio(e.target.checked)}
                        className="rounded border-[#262626] bg-[#0D0D0D] accent-[#FBBF24]"
                      />
                      <span>Keep attached voice audio clip</span>
                    </label>
                  )}
                  {googleCalendarConnected && (
                    <label className="flex items-center gap-2 text-xs text-[#A3A3A3] cursor-pointer">
                      <input
                        type="checkbox"
                        checked={ticklerAddCalendar}
                        onChange={(e) => setTicklerAddCalendar(e.target.checked)}
                        className="rounded border-[#262626] bg-[#0D0D0D] accent-[#FBBF24]"
                      />
                      <span>Also add all-day reminder on Google Calendar</span>
                    </label>
                  )}
                  <button
                    type="button"
                    onClick={() => {
                      if (!ticklerDate) {
                        setFormError('Pick a future date for the Tickler folder.');
                        return;
                      }
                      onTickler(
                        currentItem.id,
                        currentItem.text,
                        ticklerDate,
                        currentItem.notes,
                        keepVoiceAudio,
                        googleCalendarConnected && ticklerAddCalendar
                      );
                    }}
                    className="w-full min-h-[44px] px-4 py-2.5 rounded-xl bg-[#FBBF24] text-[#000000] text-sm font-semibold hover:bg-[#FBBF24]/90"
                  >
                    File in 43-Folder Tickler
                  </button>
                </div>
              )}

              {/* REFERENCE FORM */}
              {step === 'reference-form' && (
                <div className="space-y-4">
                  <button
                    type="button"
                    onClick={() => setStep('non-actionable')}
                    className="text-xs text-[#A3A3A3] hover:text-[#F5F5F5] inline-flex items-center gap-1"
                  >
                    <ArrowLeft className="w-3.5 h-3.5" aria-hidden="true" />
                    Back
                  </button>
                  <div>
                    <label
                      htmlFor="proc-ref-tag"
                      className="block text-xs text-[#A3A3A3] mb-1.5"
                    >
                      A–Z Tag / Topic
                    </label>
                    <input
                      id="proc-ref-tag"
                      type="text"
                      value={refTag}
                      onChange={(e) => setRefTag(e.target.value)}
                      placeholder="e.g., Finance, Travel, Health"
                      className="w-full min-h-[44px] px-3.5 py-2 rounded-xl bg-[#000000] border border-[#262626] text-sm text-[#F5F5F5]"
                    />
                  </div>
                  <div>
                    <div className="flex items-center justify-between mb-1.5">
                      <label
                        htmlFor="proc-ref-content"
                        className="block text-xs text-[#A3A3A3]"
                      >
                        Reference notes
                      </label>
                      <VoiceMicButton
                        label="Dictate reference notes"
                        onTranscript={(spoken) =>
                          setRefContent((prev) => appendDictatedText(prev, spoken))
                        }
                        onError={(msg) => setFormError(msg)}
                      />
                    </div>
                    <textarea
                      id="proc-ref-content"
                      rows={3}
                      value={refContent}
                      onChange={(e) => setRefContent(e.target.value)}
                      placeholder="Details worth keeping..."
                      className="w-full px-3.5 py-2.5 rounded-xl bg-[#000000] border border-[#262626] text-sm text-[#F5F5F5]"
                    />
                  </div>
                  {currentItem.voiceNote && (
                    <label className="flex items-center gap-2 text-xs text-[#A3A3A3] cursor-pointer">
                      <input
                        type="checkbox"
                        checked={keepVoiceAudio}
                        onChange={(e) => setKeepVoiceAudio(e.target.checked)}
                        className="rounded border-[#262626] bg-[#0D0D0D] accent-[#E5E5E5]"
                      />
                      <span>Keep attached voice audio clip in Reference</span>
                    </label>
                  )}
                  <button
                    type="button"
                    onClick={() =>
                      onReference(
                        currentItem.id,
                        currentItem.text,
                        refTag,
                        refContent || currentItem.text,
                        keepVoiceAudio
                      )
                    }
                    className="w-full min-h-[44px] px-4 py-2.5 rounded-xl bg-[#E5E5E5] text-[#000000] text-sm font-semibold hover:bg-[#FFFFFF]"
                  >
                    Save to Reference
                  </button>
                </div>
              )}

              {/* STEP: ACTIONABLE CLARIFY */}
              {step === 'actionable' && (
                <div className="space-y-4">
                  <button
                    type="button"
                    onClick={() => setStep('root')}
                    className="text-xs text-[#A3A3A3] hover:text-[#F5F5F5] inline-flex items-center gap-1"
                  >
                    <ArrowLeft className="w-3.5 h-3.5" aria-hidden="true" />
                    Back
                  </button>

                  <div className="p-3.5 rounded-xl bg-[#000000] border border-[#262626] space-y-3">
                    <label className="flex items-center gap-2.5 text-sm font-medium text-[#F5F5F5] cursor-pointer">
                      <input
                        type="checkbox"
                        checked={isMultiStep}
                        onChange={(e) => setIsMultiStep(e.target.checked)}
                        className="rounded border-[#262626] bg-[#0D0D0D] accent-[#A78BFA]"
                      />
                      <span>Requires more than 1 step (link or create Project)</span>
                    </label>

                    {isMultiStep && (
                      <div className="space-y-2.5 pt-1">
                        <label
                          htmlFor="proc-project-select"
                          className="block text-xs text-[#A3A3A3]"
                        >
                          Select or create Project
                        </label>
                        <select
                          id="proc-project-select"
                          value={selectedProjectId}
                          onChange={(e) => setSelectedProjectId(e.target.value)}
                          className="w-full min-h-[44px] px-3 py-2 rounded-xl bg-[#0D0D0D] border border-[#262626] text-sm text-[#F5F5F5]"
                        >
                          <option value="">Choose an active project...</option>
                          <option value="__NEW__">+ Create New Project</option>
                          {projects
                            .filter((p) => p.status === 'active')
                            .map((p) => (
                              <option key={p.id} value={p.id}>
                                {p.title}
                              </option>
                            ))}
                        </select>

                        {selectedProjectId === '__NEW__' && (
                          <div className="space-y-2 pt-1">
                            <input
                              type="text"
                              value={newProjectTitle}
                              onChange={(e) => setNewProjectTitle(e.target.value)}
                              placeholder="Project title (e.g., Replace winter tires)"
                              aria-label="New project title"
                              className="w-full min-h-[44px] px-3.5 py-2 rounded-xl bg-[#0D0D0D] border border-[#262626] text-sm text-[#F5F5F5]"
                            />
                            <input
                              type="text"
                              value={newProjectOutcome}
                              onChange={(e) => setNewProjectOutcome(e.target.value)}
                              placeholder="Desired outcome (what does 'done' look like?)"
                              aria-label="Desired outcome"
                              className="w-full min-h-[44px] px-3.5 py-2 rounded-xl bg-[#0D0D0D] border border-[#262626] text-sm text-[#F5F5F5]"
                            />
                          </div>
                        )}
                      </div>
                    )}
                  </div>

                  <div>
                    <label
                      htmlFor="proc-next-action-input"
                      className="block text-xs font-medium text-[#F5F5F5] mb-1.5"
                    >
                      What is the very next physical, visible action?
                    </label>
                    <div className="flex items-center gap-2">
                      <input
                        id="proc-next-action-input"
                        type="text"
                        value={actionTitle}
                        onChange={(e) => setActionTitle(e.target.value)}
                        placeholder="e.g., Call tire shop on North Ave for winter tire quotes"
                        className="flex-1 min-h-[48px] px-4 py-2.5 rounded-xl bg-[#000000] border border-[#262626] text-sm text-[#F5F5F5] focus:outline-none focus:border-[#E5E5E5]"
                      />
                      <VoiceMicButton
                        size="md"
                        label="Dictate next physical action"
                        onTranscript={(spoken) =>
                          setActionTitle((prev) => appendDictatedText(prev, spoken))
                        }
                        onError={(msg) => setFormError(msg)}
                      />
                    </div>
                    {clarityHint && (
                      <p className="mt-2 flex items-start gap-2 text-xs text-[#FBBF24]">
                        <AlertCircle className="w-3.5 h-3.5 shrink-0 mt-0.5" aria-hidden="true" />
                        <span>{clarityHint}</span>
                      </p>
                    )}
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 pt-1">
                    <button
                      type="button"
                      onClick={() => {
                        if (!validateActionableStep()) return;
                        setSecondsLeft(120);
                        setTimerRunning(true);
                        setStep('two-min-timer');
                      }}
                      className="min-h-[60px] p-3 rounded-xl bg-[#181818] border border-[#262626] hover:border-[#38BDF8] hover:bg-[#38BDF8]/10 transition-colors text-left"
                    >
                      <span className="block text-sm font-semibold text-[#34D399]">
                        Do in 2 Min
                      </span>
                      <span className="block text-xs text-[#A3A3A3] mt-0.5">
                        Start 2:00 timer now
                      </span>
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        if (!validateActionableStep()) return;
                        setStep('delegate-form');
                      }}
                      className="min-h-[60px] p-3 rounded-xl bg-[#181818] border border-[#262626] hover:border-[#38BDF8] hover:bg-[#38BDF8]/10 transition-colors text-left"
                    >
                      <span className="block text-sm font-semibold text-[#FBBF24]">
                        Delegate It
                      </span>
                      <span className="block text-xs text-[#A3A3A3] mt-0.5">
                        Move to Waiting For
                      </span>
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        if (!validateActionableStep()) return;
                        setStep('next-action-form');
                      }}
                      className="min-h-[60px] p-3 rounded-xl bg-[#181818] border border-[#262626] hover:border-[#38BDF8] hover:bg-[#38BDF8]/10 transition-colors text-left"
                    >
                      <span className="block text-sm font-semibold text-[#F5F5F5]">
                        Defer It
                      </span>
                      <span className="block text-xs text-[#A3A3A3] mt-0.5">
                        Context list or Calendar
                      </span>
                    </button>
                  </div>
                </div>
              )}

              {/* STEP: 2-MINUTE COUNTDOWN TIMER */}
              {step === 'two-min-timer' && (
                <div className="space-y-5 text-center py-2">
                  <div className="flex justify-start">
                    <button
                      type="button"
                      onClick={() => {
                        setTimerRunning(false);
                        setStep('actionable');
                      }}
                      className="text-xs text-[#A3A3A3] hover:text-[#F5F5F5] inline-flex items-center gap-1"
                    >
                      <ArrowLeft className="w-3.5 h-3.5" aria-hidden="true" />
                      Back
                    </button>
                  </div>

                  <div>
                    <p className="text-xs font-medium text-[#34D399]">
                      Two-Minute Rule
                    </p>
                    <p className="text-sm font-medium text-[#F5F5F5] mt-1">
                      {actionTitle}
                    </p>
                  </div>

                  <div className="font-mono text-5xl font-semibold tabular-nums text-[#F5F5F5]">
                    {mins}:{secs}
                  </div>

                  <div className="flex flex-wrap items-center justify-center gap-3">
                    <button
                      type="button"
                      onClick={() => setTimerRunning((r) => !r)}
                      className="min-h-[44px] px-4 py-2 rounded-xl bg-[#181818] border border-[#262626] text-sm font-medium text-[#F5F5F5] hover:border-[#38BDF8] hover:bg-[#38BDF8]/10 transition-colors inline-flex items-center gap-2"
                    >
                      {timerRunning ? (
                        <>
                          <Pause className="w-4 h-4" aria-hidden="true" />
                          <span>Pause</span>
                        </>
                      ) : (
                        <>
                          <Play className="w-4 h-4" aria-hidden="true" />
                          <span>Resume</span>
                        </>
                      )}
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        const pid = ensureProjectId();
                        const titleDone = actionTitle.trim() || currentItem.text;
                        onDoNowTwoMin(currentItem.id, titleDone, pid);
                        setTwoMinBanner(`2-Minute Win logged: "${titleDone}"`);
                      }}
                      className="min-h-[44px] px-5 py-2 rounded-xl bg-[#34D399] text-[#000000] text-sm font-semibold hover:bg-[#34D399]/90 inline-flex items-center gap-2"
                    >
                      <CheckCircle2 className="w-4 h-4" aria-hidden="true" />
                      <span>Mark Done & Clear</span>
                    </button>
                  </div>
                </div>
              )}

              {/* STEP: DELEGATE TO WAITING FOR */}
              {step === 'delegate-form' && (
                <div className="space-y-4">
                  <button
                    type="button"
                    onClick={() => setStep('actionable')}
                    className="text-xs text-[#A3A3A3] hover:text-[#F5F5F5] inline-flex items-center gap-1"
                  >
                    <ArrowLeft className="w-3.5 h-3.5" aria-hidden="true" />
                    Back
                  </button>
                  <div>
                    <label
                      htmlFor="proc-delegate-person"
                      className="block text-xs text-[#A3A3A3] mb-1.5"
                    >
                      Who are you waiting on?
                    </label>
                    <input
                      id="proc-delegate-person"
                      type="text"
                      value={delegatePerson}
                      onChange={(e) => setDelegatePerson(e.target.value)}
                      placeholder="e.g., Maya, Jordan Lee, Mechanic shop"
                      className="w-full min-h-[44px] px-3.5 py-2 rounded-xl bg-[#000000] border border-[#262626] text-sm text-[#F5F5F5]"
                    />
                  </div>
                  <div>
                    <div className="flex items-center justify-between mb-1.5">
                      <label
                        htmlFor="proc-delegate-note"
                        className="block text-xs text-[#A3A3A3]"
                      >
                        Handoff note (optional · auto-stamped {todayISO})
                      </label>
                      <VoiceMicButton
                        label="Dictate handoff note"
                        onTranscript={(spoken) =>
                          setDelegateNote((prev) => appendDictatedText(prev, spoken))
                        }
                        onError={(msg) => setFormError(msg)}
                      />
                    </div>
                    <input
                      id="proc-delegate-note"
                      type="text"
                      value={delegateNote}
                      onChange={(e) => setDelegateNote(e.target.value)}
                      placeholder="e.g., Sent email with requirements"
                      className="w-full min-h-[44px] px-3.5 py-2 rounded-xl bg-[#000000] border border-[#262626] text-sm text-[#F5F5F5]"
                    />
                  </div>
                  {currentItem.voiceNote && (
                    <label className="flex items-center gap-2 text-xs text-[#A3A3A3] cursor-pointer">
                      <input
                        type="checkbox"
                        checked={keepVoiceAudio}
                        onChange={(e) => setKeepVoiceAudio(e.target.checked)}
                        className="rounded border-[#262626] bg-[#0D0D0D] accent-[#FBBF24]"
                      />
                      <span>Keep attached voice audio clip</span>
                    </label>
                  )}
                  <button
                    type="button"
                    onClick={() => {
                      if (!delegatePerson.trim()) {
                        setFormError('Enter who owns the delegated item.');
                        return;
                      }
                      const pid = ensureProjectId();
                      onDelegate(
                        currentItem.id,
                        actionTitle,
                        delegatePerson,
                        delegateNote,
                        pid,
                        keepVoiceAudio
                      );
                    }}
                    className="w-full min-h-[44px] px-4 py-2.5 rounded-xl bg-[#FBBF24] text-[#000000] text-sm font-semibold hover:bg-[#FBBF24]/90 inline-flex items-center justify-center gap-2"
                  >
                    <UserCheck className="w-4 h-4" aria-hidden="true" />
                    <span>Move to Waiting For</span>
                  </button>
                </div>
              )}

              {/* STEP: DEFER TO NEXT ACTION OR CALENDAR */}
              {step === 'next-action-form' && (
                <div className="space-y-4">
                  <div className="flex items-center justify-between">
                    <button
                      type="button"
                      onClick={() => setStep('actionable')}
                      className="text-xs text-[#A3A3A3] hover:text-[#F5F5F5] inline-flex items-center gap-1"
                    >
                      <ArrowLeft className="w-3.5 h-3.5" aria-hidden="true" />
                      Back
                    </button>
                    <button
                      type="button"
                      onClick={() => setStep('calendar-form')}
                      className="text-xs font-medium text-[#FB7185] hover:underline inline-flex items-center gap-1"
                    >
                      <Calendar className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>Or send to Calendar (date/time specific)</span>
                    </button>
                  </div>

                  <div>
                    <span className="block text-xs text-[#A3A3A3] mb-1.5">
                      Context List
                    </span>
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5">
                      {ALL_CONTEXTS.map((c) => (
                        <button
                          key={c}
                          type="button"
                          onClick={() => setContext(c)}
                          className={`min-h-[36px] px-2.5 rounded-full border text-xs font-medium whitespace-nowrap text-center transition-colors ${
                            context === c
                              ? 'bg-[#38BDF8]/15 border-[#38BDF8] text-[#38BDF8] font-semibold'
                              : 'bg-[#141414] border-[#262626] text-[#A3A3A3] hover:text-[#F5F5F5]'
                          }`}
                        >
                          {c}
                        </button>
                      ))}
                    </div>
                  </div>

                  {context === '@Calls' && (
                    <div>
                      <label
                        htmlFor="proc-phone"
                        className="block text-xs text-[#A3A3A3] mb-1.5"
                      >
                        Phone number (optional)
                      </label>
                      <input
                        id="proc-phone"
                        type="text"
                        value={phoneNumber}
                        onChange={(e) => setPhoneNumber(e.target.value)}
                        placeholder="(555) 123-4567"
                        className="w-full min-h-[44px] px-3.5 py-2 rounded-xl bg-[#000000] border border-[#262626] text-sm text-[#F5F5F5]"
                      />
                    </div>
                  )}

                  {context === '@Errands' && (
                    <div className="space-y-2">
                      <label
                        htmlFor="proc-errand-loc"
                        className="block text-xs text-[#A3A3A3]"
                      >
                        Errand stop / store (1-tap frequent places or type any)
                      </label>
                      <div className="flex flex-wrap gap-1.5">
                        {frequentPlaces.map((place) => (
                          <button
                            key={place}
                            type="button"
                            onClick={() => setErrandLocation(place)}
                            className={`min-h-[34px] px-3 rounded-full border text-xs font-medium whitespace-nowrap ${
                              errandLocation === place
                                ? 'bg-[#E5E5E5] border-[#E5E5E5] text-[#000000]'
                                : 'bg-[#141414] border-[#262626] text-[#A3A3A3] hover:border-[#38BDF8]'
                            }`}
                          >
                            {place}
                          </button>
                        ))}
                      </div>
                      <input
                        id="proc-errand-loc"
                        type="text"
                        value={errandLocation}
                        onChange={(e) => setErrandLocation(e.target.value)}
                        placeholder="e.g., Hardware Store, Pharmacy"
                        className="w-full min-h-[44px] px-3.5 py-2 rounded-xl bg-[#000000] border border-[#262626] text-sm text-[#F5F5F5]"
                      />
                    </div>
                  )}

                  {context === '@Agendas' && (
                    <div>
                      <label
                        htmlFor="proc-agenda-person"
                        className="block text-xs text-[#A3A3A3] mb-1.5"
                      >
                        Person or meeting
                      </label>
                      <input
                        id="proc-agenda-person"
                        type="text"
                        value={agendaPerson}
                        onChange={(e) => setAgendaPerson(e.target.value)}
                        placeholder="e.g., Maya (1:1), Weekly Ops"
                        className="w-full min-h-[44px] px-3.5 py-2 rounded-xl bg-[#000000] border border-[#262626] text-sm text-[#F5F5F5]"
                      />
                    </div>
                  )}

                  <div className="grid grid-cols-3 gap-2.5">
                    <div>
                      <label
                        htmlFor="proc-time"
                        className="block text-xs text-[#A3A3A3] mb-1"
                      >
                        Time
                      </label>
                      <select
                        id="proc-time"
                        value={timeMinutes}
                        onChange={(e) =>
                          setTimeMinutes(Number(e.target.value) as TimeEstimate)
                        }
                        className="w-full min-h-[44px] px-2.5 py-2 rounded-xl bg-[#000000] border border-[#262626] text-xs text-[#F5F5F5]"
                      >
                        <option value={5}>5 min</option>
                        <option value={15}>15 min</option>
                        <option value={30}>30 min</option>
                        <option value={60}>1h+</option>
                      </select>
                    </div>
                    <div>
                      <label
                        htmlFor="proc-energy"
                        className="block text-xs text-[#A3A3A3] mb-1"
                      >
                        Energy
                      </label>
                      <select
                        id="proc-energy"
                        value={energy}
                        onChange={(e) => setEnergy(e.target.value as EnergyLevel)}
                        className="w-full min-h-[44px] px-2.5 py-2 rounded-xl bg-[#000000] border border-[#262626] text-xs text-[#F5F5F5]"
                      >
                        <option value="low">Low</option>
                        <option value="medium">Medium</option>
                        <option value="high">High</option>
                      </select>
                    </div>
                    <div>
                      <label
                        htmlFor="proc-priority"
                        className="block text-xs text-[#A3A3A3] mb-1"
                      >
                        Priority
                      </label>
                      <select
                        id="proc-priority"
                        value={priority}
                        onChange={(e) => setPriority(e.target.value as PriorityLevel)}
                        className="w-full min-h-[44px] px-2.5 py-2 rounded-xl bg-[#000000] border border-[#262626] text-xs text-[#F5F5F5]"
                      >
                        <option value="high">High</option>
                        <option value="medium">Medium</option>
                        <option value="low">Low</option>
                      </select>
                    </div>
                  </div>

                  {currentItem.voiceNote && (
                    <label className="flex items-center gap-2 text-xs text-[#A3A3A3] cursor-pointer">
                      <input
                        type="checkbox"
                        checked={keepActionVoiceAudio}
                        onChange={(e) => setKeepActionVoiceAudio(e.target.checked)}
                        className="rounded border-[#262626] bg-[#0D0D0D] accent-[#38BDF8]"
                      />
                      <span>Keep attached voice audio clip on this Next Action</span>
                    </label>
                  )}

                  <button
                    type="button"
                    onClick={() => {
                      const pid = ensureProjectId();
                      onDeferNextAction(
                        currentItem.id,
                        {
                          title: actionTitle.trim(),
                          context,
                          timeMinutes,
                          energy,
                          priority,
                          projectId: pid,
                          phoneNumber: phoneNumber.trim() || undefined,
                          errandLocation: errandLocation.trim() || undefined,
                          agendaPerson: agendaPerson.trim() || undefined,
                          notes: currentItem.notes,
                        },
                        keepActionVoiceAudio
                      );
                    }}
                    className="w-full min-h-[44px] px-4 py-2.5 rounded-xl bg-[#38BDF8] border border-[#38BDF8] text-[#000000] text-sm font-semibold hover:bg-[#56CCF9] transition-colors"
                  >
                    Add to {context} Next Actions
                  </button>
                </div>
              )}

              {/* STEP: DEFER TO CALENDAR */}
              {step === 'calendar-form' && (
                <div className="space-y-4">
                  <button
                    type="button"
                    onClick={() => setStep('next-action-form')}
                    className="text-xs text-[#A3A3A3] hover:text-[#F5F5F5] inline-flex items-center gap-1"
                  >
                    <ArrowLeft className="w-3.5 h-3.5" aria-hidden="true" />
                    Back to Context Actions
                  </button>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label
                        htmlFor="proc-cal-date"
                        className="block text-xs text-[#A3A3A3] mb-1"
                      >
                        Date
                      </label>
                      <input
                        id="proc-cal-date"
                        type="date"
                        value={calDate}
                        onChange={(e) => setCalDate(e.target.value)}
                        className="w-full min-h-[44px] px-3 py-2 rounded-xl bg-[#000000] border border-[#262626] text-sm text-[#F5F5F5]"
                      />
                    </div>
                    <div>
                      <label
                        htmlFor="proc-cal-time"
                        className="block text-xs text-[#A3A3A3] mb-1"
                      >
                        Time (optional)
                      </label>
                      <input
                        id="proc-cal-time"
                        type="text"
                        value={calTime}
                        onChange={(e) => setCalTime(e.target.value)}
                        placeholder="e.g., 14:00 – 15:00"
                        className="w-full min-h-[44px] px-3 py-2 rounded-xl bg-[#000000] border border-[#262626] text-sm text-[#F5F5F5]"
                      />
                    </div>
                  </div>
                  <div>
                    <label
                      htmlFor="proc-cal-kind"
                      className="block text-xs text-[#A3A3A3] mb-1"
                    >
                      Calendar entry type
                    </label>
                    <select
                      id="proc-cal-kind"
                      value={calKind}
                      onChange={(e) => setCalKind(e.target.value as CalendarItemKind)}
                      className="w-full min-h-[44px] px-3 py-2 rounded-xl bg-[#000000] border border-[#262626] text-sm text-[#F5F5F5]"
                    >
                      <option value="appointment">Time-specific appointment</option>
                      <option value="day-action">Day-specific action</option>
                      <option value="day-info">Day-specific info</option>
                    </select>
                  </div>
                  {googleCalendarConnected && (
                    <label className="flex items-center gap-2 text-xs text-[#A3A3A3] cursor-pointer">
                      <input
                        type="checkbox"
                        checked={deferAlsoGoogleCal}
                        onChange={(e) => setDeferAlsoGoogleCal(e.target.checked)}
                        className="rounded border-[#262626] bg-[#0D0D0D] accent-[#FB7185]"
                      />
                      <span>Also add to Google Calendar</span>
                    </label>
                  )}
                  <button
                    type="button"
                    onClick={() =>
                      onDeferCalendar(
                        currentItem.id,
                        {
                          title: actionTitle.trim(),
                          dateISO: calDate || todayISO,
                          timeLabel: calTime.trim() || undefined,
                          kind: calKind,
                          location: errandLocation.trim() || undefined,
                        },
                        googleCalendarConnected && deferAlsoGoogleCal
                      )
                    }
                    className="w-full min-h-[44px] px-4 py-2.5 rounded-xl bg-[#FB7185] text-[#000000] text-sm font-semibold hover:bg-[#FB7185]/90 inline-flex items-center justify-center gap-2"
                  >
                    <FolderPlus className="w-4 h-4" aria-hidden="true" />
                    <span>Place on Hard Landscape Calendar</span>
                  </button>
                </div>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
}
