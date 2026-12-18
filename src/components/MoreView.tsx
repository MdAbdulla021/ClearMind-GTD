import {
  Archive,
  ArrowLeft,
  BookOpen,
  CalendarClock,
  CheckSquare,
  Compass,
  Settings,
  Share2,
  Sparkles,
  UserCheck,
} from 'lucide-react';
import type { useGoogleIntegrations } from '../hooks/useGoogleIntegrations';
import type {
  DriveLinkRef,
  GtdStore,
  MoreSectionId,
  SomedayCategory,
  TabId,
  VoiceNoteMeta,
} from '../types/gtd';
import type { SyncStatusBadge } from '../utils/firestoreSync';
import {
  getEffectiveWeeklyReviewProgress,
  type HookReminderSchedule,
} from '../utils/hookEngine';
import { getProjectsMissingNextAction } from '../utils/gtdLogic';
import { ChecklistsPanel } from './more/ChecklistsPanel';
import { HorizonsPanel } from './more/HorizonsPanel';
import { ReferencePanel } from './more/ReferencePanel';
import { SettingsPanel } from './more/SettingsPanel';
import { SomedayPanel } from './more/SomedayPanel';
import { TicklerPanel } from './more/TicklerPanel';
import { WaitingForPanel } from './more/WaitingForPanel';
import { WeeklyReviewPanel } from './more/WeeklyReviewPanel';

interface MoreViewProps {
  section: MoreSectionId;
  ownerUid?: string;
  onSelectSection: (section: MoreSectionId) => void;
  onBackToHub: () => void;
  store: GtdStore;
  onAddWaitingFor: (title: string, person: string, notes?: string, projectId?: string) => void;
  onToggleWaitingComplete: (id: string) => void;
  onFollowUpWaiting: (id: string) => void;
  onDeleteWaiting: (id: string) => void;
  onAddSomeday: (title: string, category: SomedayCategory, notes?: string) => void;
  onPromoteSomeday: (id: string) => void;
  onDeleteSomeday: (id: string) => void;
  onAddTickler: (
    title: string,
    targetDateISO: string,
    notes?: string,
    alsoAddCalendar?: boolean
  ) => void;
  onDeleteTickler: (id: string) => void;
  google: ReturnType<typeof useGoogleIntegrations>;
  onAddReference: (
    title: string,
    tag: string,
    content: string,
    voiceNotes?: VoiceNoteMeta[],
    driveLinks?: DriveLinkRef[]
  ) => void;
  onUpdateReference: (
    id: string,
    patch: {
      title?: string;
      tag?: string;
      content?: string;
      driveLinks?: DriveLinkRef[];
    }
  ) => void;
  onAddReferenceVoiceNote: (noteId: string, voiceNote: VoiceNoteMeta) => void;
  onDeleteReferenceVoiceNote: (noteId: string, voiceNoteId: string) => void;
  onDeleteReference: (id: string) => void;
  onAddChecklist: (title: string, category: string, lines: string[]) => void;
  onToggleChecklistItem: (checklistId: string, itemId: string) => void;
  onResetChecklist: (checklistId: string) => void;
  onDeleteChecklist: (checklistId: string) => void;
  onAddHorizonArea: (name: string, standard: string) => void;
  onDeleteHorizonArea: (id: string) => void;
  onAddHorizonGoal: (title: string, timeframe: string, areaId?: string) => void;
  onDeleteHorizonGoal: (id: string) => void;
  onUpdateHorizonsText: (patch: { vision40k?: string; purpose50k?: string }) => void;
  onToggleReviewStep: (stepId: string) => void;
  onUpdateReviewNote: (note: string) => void;
  onFinishReview: () => void;
  endowedReviewStepIds?: string[];
  onBlockWeeklyReview?: () => Promise<
    { ok: boolean; targetDateISO: string; syncedToGoogle: boolean } | void
  >;
  userEmail: string;
  syncStatus: SyncStatusBadge;
  onSignOut: () => void;
  lockEnabled: boolean;
  lockHint?: string;
  onEnableLock: (passphrase: string, hint?: string) => Promise<void>;
  onChangeLock: (
    currentPassphrase: string,
    newPassphrase: string,
    hint?: string
  ) => Promise<{ ok: true } | { ok: false; error: string }>;
  onDisableLock: (
    currentPassphrase: string
  ) => Promise<{ ok: true } | { ok: false; error: string }>;
  onLockNow: () => void;
  onImport: (data: GtdStore) => void;
  onResetFresh: () => void;
  onResetSample: () => void;
  onJump: (tab: TabId, moreSection?: MoreSectionId) => void;
  isGuest?: boolean;
  onSignInFromGuest?: () => void;
  onShareApp?: () => void;
  onShareWeeklyReview?: () => void;
  frequentPlaces?: string[];
  onSaveFrequentPlaces?: (places: string[]) => void;
  reminderSchedule?: HookReminderSchedule;
  onSaveReminderSchedule?: (next: HookReminderSchedule) => void;
}

export function MoreView(props: MoreViewProps) {
  const { section, onSelectSection, store } = props;

  const openWaitingCount = store.waitingFor.filter((w) => !w.completed).length;
  const pendingTicklerCount = store.tickler.filter((t) => !t.surfacedOnISO).length;
  const reviewProgress = getEffectiveWeeklyReviewProgress(store);
  const missingActionsCount = getProjectsMissingNextAction(
    store.projects,
    store.nextActions
  ).length;

  const cards: Array<{
    id: MoreSectionId;
    title: string;
    subtitle: string;
    meta: string;
    accent: string;
    icon: typeof UserCheck;
  }> = [
    {
      id: 'waiting',
      title: 'Waiting For',
      subtitle: 'Delegated items, owners & follow-up logs',
      meta: `${openWaitingCount} open`,
      accent: 'text-[#FBBF24]',
      icon: UserCheck,
    },
    {
      id: 'someday',
      title: 'Someday / Maybe',
      subtitle: 'Trips, books, skills & ideas parking lot',
      meta: `${store.someday.length} items`,
      accent: 'text-[#A78BFA]',
      icon: Sparkles,
    },
    {
      id: 'tickler',
      title: '43-Folder Tickler',
      subtitle: '31 daily + 12 monthly future reminders',
      meta: `${pendingTicklerCount} scheduled`,
      accent: 'text-[#FBBF24]',
      icon: CalendarClock,
    },
    {
      id: 'reference',
      title: 'Reference (A–Z)',
      subtitle: 'Searchable tagged notes & specs',
      meta: `${store.reference.length} notes`,
      accent: 'text-[#E5E5E5]',
      icon: Archive,
    },
    {
      id: 'checklists',
      title: 'Checklists',
      subtitle: 'Reusable travel & focus templates',
      meta: `${store.checklists.length} lists`,
      accent: 'text-[#34D399]',
      icon: CheckSquare,
    },
    {
      id: 'horizons',
      title: 'Six Horizons of Focus',
      subtitle: 'Runway actions up to 50k ft Life Purpose',
      meta: `${store.horizons.areas20k.length} areas · ${store.horizons.goals30k.length} goals`,
      accent: 'text-[#A78BFA]',
      icon: Compass,
    },
    {
      id: 'review',
      title: 'Guided Weekly Review',
      subtitle: 'Step-by-step Clean, Clear, Current & Complete',
      meta: `${reviewProgress.completedCount}/${reviewProgress.totalCount} steps`,
      accent: 'text-[#34D399]',
      icon: BookOpen,
    },
    {
      id: 'settings',
      title: 'Backup, Sync & Privacy',
      subtitle: 'Google Calendar/Tasks, JSON sync, PWA & PIN lock',
      meta: props.google.connected
        ? 'Google linked'
        : props.lockEnabled
        ? 'PIN locked'
        : 'Offline ready',
      accent: 'text-[#E5E5E5]',
      icon: Settings,
    },
  ];

  if (section === 'hub') {
    return (
      <div className="space-y-6">
        <header className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
          <div>
            <p className="text-xs font-medium text-[#A3A3A3]">
              Organize, Review & Higher Horizons
            </p>
            <h1 className="text-2xl sm:text-3xl font-semibold tracking-tight text-[#F5F5F5] mt-1">
              More GTD Tools
            </h1>
          </div>
          {props.onShareApp && (
            <button
              type="button"
              onClick={props.onShareApp}
              className="min-h-[42px] px-4 py-2 rounded-xl bg-[#0D0D0D] border border-[#262626] text-xs font-medium text-[#F5F5F5] hover:border-[#38BDF8] hover:bg-[#38BDF8]/10 transition-colors inline-flex items-center gap-2 self-start sm:self-auto whitespace-nowrap shrink-0"
            >
              <Share2 className="w-4 h-4 text-[#38BDF8]" aria-hidden="true" />
              <span>Share ClearMind GTD</span>
            </button>
          )}
        </header>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
          {cards.map((card) => {
            const Icon = card.icon;
            return (
              <button
                key={card.id}
                type="button"
                onClick={() => onSelectSection(card.id)}
                className="p-4 rounded-2xl bg-[#0D0D0D] border border-[#262626] hover:border-[#38BDF8] hover:bg-[#38BDF8]/10 text-left transition-colors flex items-start gap-3.5"
              >
                <div className="w-10 h-10 rounded-xl bg-[#181818] flex items-center justify-center shrink-0">
                  <Icon className={`w-5 h-5 ${card.accent}`} aria-hidden="true" />
                </div>
                <div className="min-w-0 flex-1">
                  <div className="flex items-baseline justify-between gap-2">
                    <h2 className="text-sm font-semibold text-[#F5F5F5]">
                      {card.title}
                    </h2>
                    <span className="font-mono text-xs tabular-nums text-[#A3A3A3] shrink-0">
                      {card.meta}
                    </span>
                  </div>
                  <p className="text-xs text-[#A3A3A3] mt-1">{card.subtitle}</p>
                </div>
              </button>
            );
          })}
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <button
          type="button"
          onClick={props.onBackToHub}
          className="min-h-[40px] px-3 py-1.5 rounded-xl bg-[#0D0D0D] border border-[#262626] text-xs font-medium text-[#F5F5F5] hover:border-[#38BDF8] hover:bg-[#38BDF8]/10 transition-colors inline-flex items-center gap-1.5"
        >
          <ArrowLeft className="w-3.5 h-3.5" aria-hidden="true" />
          <span>All Tools</span>
        </button>

        {/* Quick switcher on desktop */}
        <div className="hidden lg:flex flex-wrap gap-1.5">
          {cards.map((c) => (
            <button
              key={c.id}
              type="button"
              onClick={() => onSelectSection(c.id)}
              className={`min-h-[36px] px-2.5 py-1 rounded-lg border text-xs font-medium transition-colors whitespace-nowrap ${
                section === c.id
                  ? 'bg-[#38BDF8]/15 border-[#38BDF8] text-[#38BDF8] font-semibold'
                  : 'bg-[#0D0D0D] border-[#262626] text-[#A3A3A3] hover:text-[#F5F5F5] hover:border-[#38BDF8] hover:bg-[#38BDF8]/10'
              }`}
            >
              {c.title}
            </button>
          ))}
        </div>
      </div>

      {section === 'waiting' && (
        <WaitingForPanel
          items={store.waitingFor}
          projects={store.projects}
          onAdd={props.onAddWaitingFor}
          onToggleComplete={props.onToggleWaitingComplete}
          onFollowUp={props.onFollowUpWaiting}
          onDelete={props.onDeleteWaiting}
        />
      )}

      {section === 'someday' && (
        <SomedayPanel
          items={store.someday}
          onAdd={props.onAddSomeday}
          onPromoteToProject={props.onPromoteSomeday}
          onDelete={props.onDeleteSomeday}
        />
      )}

      {section === 'tickler' && (
        <TicklerPanel
          items={store.tickler}
          onAdd={props.onAddTickler}
          onDelete={props.onDeleteTickler}
          googleCalendarConnected={
            props.google.connected && props.google.config.calendarEnabled
          }
        />
      )}

      {section === 'reference' && (
        <ReferencePanel
          notes={store.reference}
          ownerUid={props.ownerUid}
          onAdd={props.onAddReference}
          onUpdate={props.onUpdateReference}
          onAddVoiceNote={props.onAddReferenceVoiceNote}
          onDeleteVoiceNote={props.onDeleteReferenceVoiceNote}
          onDelete={props.onDeleteReference}
        />
      )}

      {section === 'checklists' && (
        <ChecklistsPanel
          checklists={store.checklists}
          onAddChecklist={props.onAddChecklist}
          onToggleItem={props.onToggleChecklistItem}
          onResetChecklist={props.onResetChecklist}
          onDeleteChecklist={props.onDeleteChecklist}
        />
      )}

      {section === 'horizons' && (
        <HorizonsPanel
          horizons={store.horizons}
          nextActions={store.nextActions}
          projects={store.projects}
          onAddArea={props.onAddHorizonArea}
          onDeleteArea={props.onDeleteHorizonArea}
          onAddGoal={props.onAddHorizonGoal}
          onDeleteGoal={props.onDeleteHorizonGoal}
          onUpdateText={props.onUpdateHorizonsText}
          onJumpToNext={() => props.onJump('next')}
          onJumpToProjects={() => props.onJump('projects')}
        />
      )}

      {section === 'review' && (
        <WeeklyReviewPanel
          review={store.weeklyReview}
          inboxCount={store.inbox.length}
          missingActionProjectsCount={missingActionsCount}
          endowedStepIds={props.endowedReviewStepIds}
          onBlockWeeklyReview={props.onBlockWeeklyReview}
          onToggleStep={props.onToggleReviewStep}
          onUpdateNote={props.onUpdateReviewNote}
          onFinishReview={props.onFinishReview}
          onJump={props.onJump}
          onShareWeeklyReview={props.onShareWeeklyReview}
        />
      )}

      {section === 'settings' && (
        <SettingsPanel
          store={store}
          ownerUid={props.ownerUid}
          userEmail={props.userEmail}
          syncStatus={props.syncStatus}
          onSignOut={props.onSignOut}
          isGuest={props.isGuest}
          onSignInFromGuest={props.onSignInFromGuest}
          lockEnabled={props.lockEnabled}
          lockHint={props.lockHint}
          onEnableLock={props.onEnableLock}
          onChangeLock={props.onChangeLock}
          onDisableLock={props.onDisableLock}
          onLockNow={props.onLockNow}
          onImport={props.onImport}
          onResetFresh={props.onResetFresh}
          onResetSample={props.onResetSample}
          google={props.google}
          frequentPlaces={props.frequentPlaces}
          onSaveFrequentPlaces={props.onSaveFrequentPlaces}
          reminderSchedule={props.reminderSchedule}
          onSaveReminderSchedule={props.onSaveReminderSchedule}
        />
      )}
    </div>
  );
}
