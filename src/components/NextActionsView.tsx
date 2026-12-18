import { useMemo, useState } from 'react';
import {
  CheckCircle2,
  Clock,
  Mail,
  MapPin,
  Navigation,
  Phone,
  Plus,
  SlidersHorizontal,
  Trash2,
  Users,
  X,
  Zap,
} from 'lucide-react';
import type { GoogleSyncRunState } from '../hooks/useGoogleIntegrations';
import { useActionFeedback } from '../hooks/useActionFeedback';
import type {
  EnergyLevel,
  GtdContext,
  NextAction,
  PriorityLevel,
  Project,
  TimeEstimate,
} from '../types/gtd';
import {
  buildGmailComposeUrl,
  buildGoogleMapsDirectionsUrl,
  buildTelHref,
} from '../utils/googleLinks';
import { ALL_CONTEXTS, filterAndSortNextActions } from '../utils/gtdLogic';
import { appendDictatedText } from '../utils/voiceLogic';
import { GoogleSyncActionChip, GoogleSyncAlert } from './GoogleSyncBanner';
import { VoiceMicButton, VoiceNotePlayer } from './VoiceControls';

interface NextActionsViewProps {
  nextActions: NextAction[];
  projects: Project[];
  frequentPlaces?: string[];
  onToggleComplete: (id: string) => void;
  onDeleteAction: (id: string) => void;
  onAddAction: (action: {
    title: string;
    context: GtdContext;
    timeMinutes: TimeEstimate;
    energy: EnergyLevel;
    priority: PriorityLevel;
    projectId?: string;
    phoneNumber?: string;
    errandLocation?: string;
    agendaPerson?: string;
  }) => void;
  googleConnected: boolean;
  googleConnecting: boolean;
  googleTasksNextEnabled: boolean;
  googleSyncState: GoogleSyncRunState;
  googleSyncError: string | null;
  googleErrorHelpUrl: string | null;
  onConnectGoogle: () => void;
  onSyncGoogleTasks: () => void;
}

const TIME_OPTIONS: Array<{ value: TimeEstimate | 'ALL'; label: string }> = [
  { value: 'ALL', label: 'Any time' },
  { value: 5, label: '5m' },
  { value: 15, label: '15m' },
  { value: 30, label: '30m' },
  { value: 60, label: '1h+' },
];

const ENERGY_OPTIONS: Array<{ value: EnergyLevel | 'ALL'; label: string }> = [
  { value: 'ALL', label: 'Any energy' },
  { value: 'low', label: 'Low' },
  { value: 'medium', label: 'Medium' },
  { value: 'high', label: 'High' },
];

export function NextActionsView({
  nextActions,
  projects,
  frequentPlaces = ['Home', 'Office', 'Grocery', 'Pharmacy'],
  onToggleComplete,
  onDeleteAction,
  onAddAction,
  googleConnected,
  googleConnecting,
  googleTasksNextEnabled,
  googleSyncState,
  googleSyncError,
  googleErrorHelpUrl,
  onConnectGoogle,
  onSyncGoogleTasks,
}: NextActionsViewProps) {
  const [selectedContext, setSelectedContext] = useState<GtdContext | 'ALL'>('ALL');
  const [maxTime, setMaxTime] = useState<TimeEstimate | 'ALL'>('ALL');
  const [energy, setEnergy] = useState<EnergyLevel | 'ALL'>('ALL');
  const [selectedPlace, setSelectedPlace] = useState<string>('ALL');
  const [showCompleted, setShowCompleted] = useState(false);
  const [showAddForm, setShowAddForm] = useState(false);
  const [showMobileFilterSheet, setShowMobileFilterSheet] = useState(false);

  const [title, setTitle] = useState('');
  const [context, setContext] = useState<GtdContext>('@At Computer');
  const [timeMinutes, setTimeMinutes] = useState<TimeEstimate>(15);
  const [energyInput, setEnergyInput] = useState<EnergyLevel>('medium');
  const [priority, setPriority] = useState<PriorityLevel>('medium');
  const [projectId, setProjectId] = useState('');
  const [phoneNumber, setPhoneNumber] = useState('');
  const [errandLocation, setErrandLocation] = useState('');
  const [agendaPerson, setAgendaPerson] = useState('');
  const [error, setError] = useState('');
  const { isCompleting, isDeleting, triggerComplete, triggerDelete } =
    useActionFeedback();

  const projectMap = useMemo(() => {
    const map = new Map<string, Project>();
    projects.forEach((p) => map.set(p.id, p));
    return map;
  }, [projects]);

  const openActions = useMemo(
    () => nextActions.filter((a) => !a.completed),
    [nextActions]
  );

  const filteredOpenActions = useMemo(() => {
    const byCriteria = filterAndSortNextActions(openActions, {
      context: selectedContext,
      maxTime,
      energy,
    });
    if (selectedPlace === 'ALL') return byCriteria;
    return byCriteria.filter(
      (a) =>
        a.errandLocation?.toLowerCase() === selectedPlace.toLowerCase()
    );
  }, [openActions, selectedContext, maxTime, energy, selectedPlace]);

  const completedActions = useMemo(
    () => nextActions.filter((a) => a.completed),
    [nextActions]
  );

  const contextsToDisplay =
    selectedContext === 'ALL' ? ALL_CONTEXTS : [selectedContext];

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim()) {
      setError('Describe the next physical action.');
      return;
    }
    onAddAction({
      title: title.trim(),
      context,
      timeMinutes,
      energy: energyInput,
      priority,
      projectId: projectId || undefined,
      phoneNumber: phoneNumber.trim() || undefined,
      errandLocation: errandLocation.trim() || undefined,
      agendaPerson: agendaPerson.trim() || undefined,
    });
    setTitle('');
    setPhoneNumber('');
    setErrandLocation('');
    setAgendaPerson('');
    setProjectId('');
    setError('');
    setShowAddForm(false);
  };

  const hasFilters =
    selectedContext !== 'ALL' ||
    maxTime !== 'ALL' ||
    energy !== 'ALL' ||
    selectedPlace !== 'ALL';

  const resetFilters = () => {
    setSelectedContext('ALL');
    setMaxTime('ALL');
    setEnergy('ALL');
    setSelectedPlace('ALL');
  };

  return (
    <div className="space-y-6">
      <header className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <p className="text-xs font-medium text-[#A3A3A3]">
            Stage 3 — Organize by Context
          </p>
          <h1 className="text-2xl sm:text-3xl font-semibold tracking-tight text-[#F5F5F5] mt-1">
            Next Actions{' '}
            <span className="font-mono text-xl tabular-nums text-[#E5E5E5] font-medium">
              ({filteredOpenActions.length})
            </span>
          </h1>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <GoogleSyncActionChip
            connected={googleConnected}
            connecting={googleConnecting}
            enabled={googleTasksNextEnabled}
            syncState={googleSyncState}
            connectLabel="Connect Google Tasks"
            syncLabel="Sync Tasks"
            onConnect={onConnectGoogle}
            onSync={onSyncGoogleTasks}
          />

          <button
            type="button"
            onClick={() => setShowCompleted((v) => !v)}
            className={`min-h-[44px] px-3.5 py-2 rounded-xl border text-xs font-medium transition-colors whitespace-nowrap ${
              showCompleted
                ? 'bg-[#38BDF8]/15 border-[#38BDF8] text-[#38BDF8]'
                : 'bg-[#0D0D0D] border-[#262626] text-[#A3A3A3] hover:text-[#F5F5F5] hover:border-[#38BDF8] hover:bg-[#38BDF8]/10'
            }`}
          >
            {showCompleted
              ? 'Hide Completed'
              : `Completed (${completedActions.length})`}
          </button>

          <button
            type="button"
            onClick={() => setShowAddForm((v) => !v)}
            className="min-h-[44px] px-4 py-2 rounded-xl bg-[#E5E5E5] border border-[#E5E5E5] text-[#000000] text-xs font-semibold hover:border-[#38BDF8] hover:bg-[#38BDF8]/10 hover:text-[#F5F5F5] flex items-center gap-1.5 transition-colors whitespace-nowrap"
          >
            <Plus className="w-4 h-4 stroke-[2.5]" aria-hidden="true" />
            <span>New Action</span>
          </button>
        </div>
      </header>

      <GoogleSyncAlert
        syncError={googleSyncError}
        errorHelpUrl={googleErrorHelpUrl}
        connected={googleConnected}
        connecting={googleConnecting}
        onConnect={onConnectGoogle}
        onRetry={onSyncGoogleTasks}
      />

      {/* Horizontal 1-Tap Context & Criteria Chips (Google Maps style) */}
      <div className="space-y-2.5">
        <div
          className="flex flex-wrap items-center gap-1.5"
          role="group"
          aria-label="Filter next actions by context"
        >
          <button
            type="button"
            onClick={() => setSelectedContext('ALL')}
            className={`min-h-[36px] px-3 py-1.5 rounded-full border text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
              selectedContext === 'ALL'
                ? 'bg-[#38BDF8]/15 border-[#38BDF8] text-[#38BDF8] font-semibold'
                : 'bg-[#0D0D0D] border-[#262626] text-[#A3A3A3] hover:text-[#F5F5F5] hover:border-[#38BDF8]'
            }`}
          >
            All ({openActions.length})
          </button>
          {ALL_CONTEXTS.map((ctx) => {
            const count = openActions.filter((a) => a.context === ctx).length;
            return (
              <button
                key={ctx}
                type="button"
                onClick={() => setSelectedContext(ctx)}
                className={`min-h-[36px] px-3 py-1.5 rounded-full border text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                  selectedContext === ctx
                    ? 'bg-[#38BDF8]/15 border-[#38BDF8] text-[#38BDF8] font-semibold'
                    : 'bg-[#0D0D0D] border-[#262626] text-[#A3A3A3] hover:text-[#F5F5F5] hover:border-[#38BDF8]'
                }`}
              >
                {ctx}{' '}
                <span className="font-mono tabular-nums opacity-80">{count}</span>
              </button>
            );
          })}
        </div>

        {/* Desktop Time & Energy horizontal strips + Mobile Criteria Sheet trigger */}
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="hidden md:flex flex-wrap items-center gap-2">
            <div className="flex items-center gap-1">
              <Clock className="w-3.5 h-3.5 text-[#A3A3A3] mr-0.5" aria-hidden="true" />
              {TIME_OPTIONS.map((opt) => (
                <button
                  key={String(opt.value)}
                  type="button"
                  onClick={() => setMaxTime(opt.value)}
                  className={`min-h-[32px] px-2.5 rounded-full border text-xs font-medium tabular-nums whitespace-nowrap ${
                    maxTime === opt.value
                      ? 'bg-[#38BDF8]/15 border-[#38BDF8] text-[#38BDF8]'
                      : 'bg-[#0D0D0D] border-[#262626] text-[#A3A3A3] hover:text-[#F5F5F5]'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
            <div className="flex items-center gap-1">
              <Zap className="w-3.5 h-3.5 text-[#A3A3A3] mr-0.5" aria-hidden="true" />
              {ENERGY_OPTIONS.map((opt) => (
                <button
                  key={opt.value}
                  type="button"
                  onClick={() => setEnergy(opt.value)}
                  className={`min-h-[32px] px-2.5 rounded-full border text-xs font-medium whitespace-nowrap ${
                    energy === opt.value
                      ? 'bg-[#38BDF8]/15 border-[#38BDF8] text-[#38BDF8]'
                      : 'bg-[#0D0D0D] border-[#262626] text-[#A3A3A3] hover:text-[#F5F5F5]'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>

          <button
            type="button"
            onClick={() => setShowMobileFilterSheet(true)}
            className="md:hidden min-h-[38px] px-3 rounded-full bg-[#0D0D0D] border border-[#262626] text-xs font-medium text-[#F5F5F5] inline-flex items-center gap-1.5"
          >
            <SlidersHorizontal className="w-3.5 h-3.5 text-[#38BDF8]" aria-hidden="true" />
            <span>Time & Energy{hasFilters ? ' (Active)' : ''}</span>
          </button>

          {hasFilters && (
            <button
              type="button"
              onClick={resetFilters}
              className="text-xs font-medium text-[#38BDF8] hover:underline"
            >
              Reset filters
            </button>
          )}
        </div>

        {/* Frequent @Errands Places Strip */}
        {(selectedContext === '@Errands' || selectedContext === 'ALL') &&
          frequentPlaces.length > 0 && (
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="text-[11px] text-[#A3A3A3] shrink-0 flex items-center gap-1 mr-1">
                <MapPin className="w-3 h-3" aria-hidden="true" />
                Places:
              </span>
              <button
                type="button"
                onClick={() => setSelectedPlace('ALL')}
                className={`min-h-[30px] px-2.5 rounded-full border text-[11px] font-medium whitespace-nowrap shrink-0 ${
                  selectedPlace === 'ALL'
                    ? 'bg-[#E5E5E5] border-[#E5E5E5] text-[#000000]'
                    : 'bg-[#0D0D0D] border-[#262626] text-[#A3A3A3] hover:border-[#38BDF8]'
                }`}
              >
                All Places
              </button>
              {frequentPlaces.map((place) => (
                <button
                  key={place}
                  type="button"
                  onClick={() => {
                    setSelectedPlace((prev) => (prev === place ? 'ALL' : place));
                    if (selectedPlace !== place) setSelectedContext('@Errands');
                  }}
                  className={`min-h-[30px] px-2.5 rounded-full border text-[11px] font-medium whitespace-nowrap shrink-0 ${
                    selectedPlace === place
                      ? 'bg-[#E5E5E5] border-[#E5E5E5] text-[#000000]'
                      : 'bg-[#0D0D0D] border-[#262626] text-[#A3A3A3] hover:border-[#38BDF8]'
                  }`}
                >
                  {place}
                </button>
              ))}
            </div>
          )}
      </div>

      {/* Add Next Action Form */}
      {showAddForm && (
        <form
          onSubmit={handleSubmit}
          className="p-4 rounded-2xl bg-[#0D0D0D] border border-[#262626] space-y-3"
        >
          <div>
            <label htmlFor="na-title" className="block text-xs text-[#A3A3A3] mb-1">
              Next physical action
            </label>
            <div className="flex items-center gap-2">
              <input
                id="na-title"
                type="text"
                value={title}
                onChange={(e) => {
                  setTitle(e.target.value);
                  if (error) setError('');
                }}
                placeholder="e.g., Call tire shop on North Ave for winter tire quotes"
                className="flex-1 min-h-[44px] px-3.5 py-2 rounded-xl bg-[#000000] border border-[#262626] text-sm text-[#F5F5F5]"
              />
              <VoiceMicButton
                size="md"
                label="Dictate next physical action"
                onTranscript={(spoken) => {
                  setTitle((prev) => appendDictatedText(prev, spoken));
                  if (error) setError('');
                }}
                onError={(msg) => setError(msg)}
              />
            </div>
            {error && (
              <p className="text-xs text-[#FB7185] mt-1" role="alert">
                {error}
              </p>
            )}
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
            <div>
              <label htmlFor="na-context" className="block text-xs text-[#A3A3A3] mb-1">
                Context
              </label>
              <select
                id="na-context"
                value={context}
                onChange={(e) => setContext(e.target.value as GtdContext)}
                className="w-full min-h-[44px] px-2.5 py-2 rounded-xl bg-[#000000] border border-[#262626] text-xs text-[#F5F5F5]"
              >
                {ALL_CONTEXTS.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label htmlFor="na-time" className="block text-xs text-[#A3A3A3] mb-1">
                Time
              </label>
              <select
                id="na-time"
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
              <label htmlFor="na-energy" className="block text-xs text-[#A3A3A3] mb-1">
                Energy
              </label>
              <select
                id="na-energy"
                value={energyInput}
                onChange={(e) => setEnergyInput(e.target.value as EnergyLevel)}
                className="w-full min-h-[44px] px-2.5 py-2 rounded-xl bg-[#000000] border border-[#262626] text-xs text-[#F5F5F5]"
              >
                <option value="low">Low</option>
                <option value="medium">Medium</option>
                <option value="high">High</option>
              </select>
            </div>
            <div>
              <label htmlFor="na-priority" className="block text-xs text-[#A3A3A3] mb-1">
                Priority
              </label>
              <select
                id="na-priority"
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

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            <div>
              <label htmlFor="na-project" className="block text-xs text-[#A3A3A3] mb-1">
                Project (optional)
              </label>
              <select
                id="na-project"
                value={projectId}
                onChange={(e) => setProjectId(e.target.value)}
                className="w-full min-h-[44px] px-3 py-2 rounded-xl bg-[#000000] border border-[#262626] text-xs text-[#F5F5F5]"
              >
                <option value="">Standalone action (no project)</option>
                {projects
                  .filter((p) => p.status === 'active')
                  .map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.title}
                    </option>
                  ))}
              </select>
            </div>

            {context === '@Calls' && (
              <div>
                <label htmlFor="na-phone" className="block text-xs text-[#A3A3A3] mb-1">
                  Phone number (optional)
                </label>
                <input
                  id="na-phone"
                  type="text"
                  value={phoneNumber}
                  onChange={(e) => setPhoneNumber(e.target.value)}
                  placeholder="(555) 234-8910"
                  className="w-full min-h-[44px] px-3 py-2 rounded-xl bg-[#000000] border border-[#262626] text-xs text-[#F5F5F5]"
                />
              </div>
            )}

            {context === '@Errands' && (
              <div className="space-y-1.5">
                <label htmlFor="na-errand" className="block text-xs text-[#A3A3A3]">
                  Store / location (1-tap frequent places or custom)
                </label>
                <div className="flex flex-wrap gap-1">
                  {frequentPlaces.map((place) => (
                    <button
                      key={place}
                      type="button"
                      onClick={() => setErrandLocation(place)}
                      className={`px-2.5 py-1 rounded-full border text-[11px] font-medium ${
                        errandLocation === place
                          ? 'bg-[#E5E5E5] border-[#E5E5E5] text-[#000000]'
                          : 'bg-[#141414] border-[#262626] text-[#A3A3A3]'
                      }`}
                    >
                      {place}
                    </button>
                  ))}
                </div>
                <input
                  id="na-errand"
                  type="text"
                  value={errandLocation}
                  onChange={(e) => setErrandLocation(e.target.value)}
                  placeholder="Hardware Store"
                  className="w-full min-h-[44px] px-3 py-2 rounded-xl bg-[#000000] border border-[#262626] text-xs text-[#F5F5F5]"
                />
              </div>
            )}

            {context === '@Agendas' && (
              <div>
                <label htmlFor="na-agenda" className="block text-xs text-[#A3A3A3] mb-1">
                  Person or meeting (optional)
                </label>
                <input
                  id="na-agenda"
                  type="text"
                  value={agendaPerson}
                  onChange={(e) => setAgendaPerson(e.target.value)}
                  placeholder="Maya (1:1)"
                  className="w-full min-h-[44px] px-3 py-2 rounded-xl bg-[#000000] border border-[#262626] text-xs text-[#F5F5F5]"
                />
              </div>
            )}

            {context !== '@Calls' && context !== '@Errands' && context !== '@Agendas' && (
              <div>
                <label htmlFor="na-place-opt" className="block text-xs text-[#A3A3A3] mb-1">
                  Place / location (optional)
                </label>
                <div className="flex flex-wrap gap-1 mb-1.5">
                  {frequentPlaces.map((place) => (
                    <button
                      key={place}
                      type="button"
                      onClick={() =>
                        setErrandLocation((prev) => (prev === place ? '' : place))
                      }
                      className={`px-2.5 py-1 rounded-full border text-[11px] font-medium ${
                        errandLocation === place
                          ? 'bg-[#E5E5E5] border-[#E5E5E5] text-[#000000]'
                          : 'bg-[#141414] border-[#262626] text-[#A3A3A3]'
                      }`}
                    >
                      {place}
                    </button>
                  ))}
                </div>
                <input
                  id="na-place-opt"
                  type="text"
                  value={errandLocation}
                  onChange={(e) => setErrandLocation(e.target.value)}
                  placeholder="Optional place (e.g., Home, Office)"
                  className="w-full min-h-[44px] px-3 py-2 rounded-xl bg-[#000000] border border-[#262626] text-xs text-[#F5F5F5]"
                />
              </div>
            )}
          </div>

          <div className="flex justify-end gap-2 pt-1">
            <button
              type="button"
              onClick={() => setShowAddForm(false)}
              className="min-h-[40px] px-3.5 py-1.5 rounded-xl border border-transparent text-xs font-medium text-[#A3A3A3] hover:text-[#F5F5F5] hover:border-[#38BDF8] hover:bg-[#38BDF8]/10 transition-colors"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="min-h-[40px] px-4 py-1.5 rounded-xl bg-[#E5E5E5] border border-[#E5E5E5] text-[#000000] text-xs font-semibold hover:border-[#38BDF8] hover:bg-[#38BDF8]/10 hover:text-[#F5F5F5] transition-colors"
            >
              Save Action
            </button>
          </div>
        </form>
      )}

      {/* Context Groups */}
      <div className="space-y-6">
        {contextsToDisplay.map((ctx) => {
          const items = filteredOpenActions.filter((a) => a.context === ctx);
          if (selectedContext === 'ALL' && items.length === 0) return null;

          return (
            <section key={ctx} className="space-y-2.5">
              <div className="flex items-center justify-between px-1">
                <h2 className="text-sm font-semibold text-[#F5F5F5] flex items-center gap-2">
                  <span>{ctx}</span>
                  <span className="font-mono text-xs tabular-nums text-[#A3A3A3] font-normal">
                    {items.length}
                  </span>
                </h2>
              </div>

              {items.length === 0 ? (
                <div className="px-4 py-5 rounded-2xl bg-[#0D0D0D] border border-[#262626] text-xs text-[#A3A3A3]">
                  No open actions in {ctx} matching your filters.
                </div>
              ) : (
                <div className="rounded-2xl bg-[#0D0D0D] border border-[#262626] divide-y divide-[#262626] overflow-hidden">
                  {(() => {
                    const useSubGroups = ctx === '@Errands' || ctx === '@Agendas';
                    if (!useSubGroups) {
                      return items.map((action) => {
                        const project = action.projectId
                          ? projectMap.get(action.projectId)
                          : undefined;
                        const completing = isCompleting(action.id);
                        const deleting = isDeleting(action.id);
                        const telHref = buildTelHref(action.phoneNumber);
                        return (
                          <div
                            key={action.id}
                            className={`px-4 py-3 flex items-start justify-between gap-3 ring-1 ring-inset transition-all duration-300 ease-out ${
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
                                  triggerComplete(action.id, () =>
                                    onToggleComplete(action.id)
                                  )
                                }
                                aria-label={`Complete action: ${action.title}`}
                                className={`min-h-[44px] min-w-[44px] -ml-2 -mt-1 flex items-center justify-center rounded-xl border transition-colors shrink-0 ${
                                  completing
                                    ? 'bg-[#22C55E] border-[#4ADE80] text-[#000000] animate-tick-pop'
                                    : 'border-transparent text-[#A3A3A3] hover:text-[#000000] hover:border-[#4ADE80] hover:bg-[#22C55E]'
                                }`}
                              >
                                <CheckCircle2 className="w-5 h-5" aria-hidden="true" />
                              </button>

                              <div className="min-w-0 flex-1 pt-0.5">
                                <p
                                  className={`text-sm font-medium leading-snug transition-colors ${
                                    completing
                                      ? 'text-[#34D399] line-through'
                                      : 'text-[#F5F5F5]'
                                  }`}
                                >
                                  {action.title}
                                </p>
                                <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 mt-1 text-xs text-[#A3A3A3]">
                                  {telHref && (
                                    <>
                                      <a
                                        href={telHref}
                                        data-action-hover="link"
                                        className="inline-flex items-center gap-1 font-mono tabular-nums text-[#34D399] hover:underline"
                                      >
                                        <Phone className="w-3 h-3" aria-hidden="true" />
                                        Call {action.phoneNumber}
                                      </a>
                                      <span aria-hidden="true">·</span>
                                    </>
                                  )}
                                  <span className="font-mono tabular-nums">
                                    {action.timeMinutes >= 60 ? '1h+' : `${action.timeMinutes}m`}
                                  </span>
                                  <span aria-hidden="true">·</span>
                                  <span className="capitalize">{action.energy} energy</span>
                                  <span aria-hidden="true">·</span>
                                  <span
                                    className={
                                      action.priority === 'high' ? 'text-[#FBBF24]' : ''
                                    }
                                  >
                                    {action.priority.charAt(0).toUpperCase() +
                                      action.priority.slice(1)}{' '}
                                    priority
                                  </span>
                                  {project && (
                                    <>
                                      <span aria-hidden="true">·</span>
                                      <span className="text-[#A78BFA]">
                                        {project.title}
                                      </span>
                                    </>
                                  )}
                                  {action.googleTaskId && (
                                    <>
                                      <span aria-hidden="true">·</span>
                                      <span className="text-[#38BDF8]">
                                        Google Tasks
                                      </span>
                                    </>
                                  )}
                                </div>
                                {action.voiceNote && (
                                  <div className="mt-2 max-w-md" data-action-hover="voice">
                                    <VoiceNotePlayer voiceNote={action.voiceNote} compact />
                                  </div>
                                )}
                              </div>
                            </div>

                            <button
                              type="button"
                              onClick={() =>
                                triggerDelete(action.id, () =>
                                  onDeleteAction(action.id)
                                )
                              }
                              data-action-hover="trash"
                              aria-label={`Delete action ${action.title}`}
                              className={`min-h-[40px] min-w-[40px] flex items-center justify-center rounded-lg border transition-colors shrink-0 ${
                                deleting
                                  ? 'bg-[#DC2626] border-[#F87171] text-[#FFFFFF] animate-trash-shake'
                                  : 'border-transparent text-[#A3A3A3] hover:text-[#FFFFFF] hover:border-[#F87171] hover:bg-[#DC2626]'
                              }`}
                            >
                              <Trash2 className="w-4 h-4" aria-hidden="true" />
                            </button>
                          </div>
                        );
                      });
                    }

                    const subGroups = new Map<string, NextAction[]>();
                    items.forEach((act) => {
                      const key =
                        ctx === '@Errands'
                          ? act.errandLocation || 'General Errands'
                          : act.agendaPerson || 'General Agendas';
                      const arr = subGroups.get(key) || [];
                      arr.push(act);
                      subGroups.set(key, arr);
                    });

                    return Array.from(subGroups.entries()).map(([subLabel, subItems]) => (
                      <div key={subLabel} className="divide-y divide-[#262626]">
                        <div className="px-4 py-2 bg-[#000000]/50 text-xs font-medium text-[#E5E5E5] flex items-center justify-between gap-2">
                          <span className="flex items-center gap-1.5">
                            {ctx === '@Errands' ? (
                              <MapPin className="w-3.5 h-3.5" aria-hidden="true" />
                            ) : (
                              <Users className="w-3.5 h-3.5" aria-hidden="true" />
                            )}
                            <span>{subLabel}</span>
                          </span>
                          {ctx === '@Errands' && subLabel !== 'General Errands' && (
                            <a
                              href={buildGoogleMapsDirectionsUrl(subLabel)}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center gap-1 text-[11px] font-medium text-[#38BDF8] hover:underline whitespace-nowrap"
                            >
                              <Navigation className="w-3 h-3" aria-hidden="true" />
                              <span>Directions</span>
                            </a>
                          )}
                          {ctx === '@Agendas' && subLabel !== 'General Agendas' && (
                            <a
                              href={buildGmailComposeUrl({
                                subject: `Agenda for ${subLabel}`,
                                body: subItems.map((s) => `- ${s.title}`).join('\n'),
                              })}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center gap-1 text-[11px] font-medium text-[#38BDF8] hover:underline whitespace-nowrap"
                            >
                              <Mail className="w-3 h-3" aria-hidden="true" />
                              <span>Email Agenda via Gmail</span>
                            </a>
                          )}
                        </div>
                        {subItems.map((action) => {
                          const project = action.projectId
                            ? projectMap.get(action.projectId)
                            : undefined;
                          const completing = isCompleting(action.id);
                          const deleting = isDeleting(action.id);
                          return (
                            <div
                              key={action.id}
                              className={`px-4 py-3 flex items-start justify-between gap-3 ring-1 ring-inset transition-all duration-300 ease-out ${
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
                                    triggerComplete(action.id, () =>
                                      onToggleComplete(action.id)
                                    )
                                  }
                                  aria-label={`Complete action: ${action.title}`}
                                  className={`min-h-[44px] min-w-[44px] -ml-2 -mt-1 flex items-center justify-center rounded-xl border transition-colors shrink-0 ${
                                    completing
                                      ? 'bg-[#22C55E] border-[#4ADE80] text-[#000000] animate-tick-pop'
                                      : 'border-transparent text-[#A3A3A3] hover:text-[#000000] hover:border-[#4ADE80] hover:bg-[#22C55E]'
                                  }`}
                                >
                                  <CheckCircle2 className="w-5 h-5" aria-hidden="true" />
                                </button>
                                <div className="min-w-0 flex-1 pt-0.5">
                                  <p
                                    className={`text-sm font-medium leading-snug transition-colors ${
                                      completing
                                        ? 'text-[#34D399] line-through'
                                        : 'text-[#F5F5F5]'
                                    }`}
                                  >
                                    {action.title}
                                  </p>
                                  <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 mt-1 text-xs text-[#A3A3A3]">
                                    <span className="font-mono tabular-nums">
                                      {action.timeMinutes >= 60 ? '1h+' : `${action.timeMinutes}m`}
                                    </span>
                                    <span aria-hidden="true">·</span>
                                    <span className="capitalize">{action.energy} energy</span>
                                    <span aria-hidden="true">·</span>
                                    <span
                                      className={
                                        action.priority === 'high' ? 'text-[#FBBF24]' : ''
                                      }
                                    >
                                      {action.priority.charAt(0).toUpperCase() +
                                        action.priority.slice(1)}{' '}
                                      priority
                                    </span>
                                    {action.errandLocation &&
                                      subLabel === 'General Errands' && (
                                        <>
                                          <span aria-hidden="true">·</span>
                                          <a
                                            href={buildGoogleMapsDirectionsUrl(
                                              action.errandLocation
                                            )}
                                            target="_blank"
                                            rel="noopener noreferrer"
                                            data-action-hover="link"
                                            className="inline-flex items-center gap-1 text-[#38BDF8] hover:underline"
                                          >
                                            <Navigation className="w-3 h-3" aria-hidden="true" />
                                            <span>Open Maps</span>
                                          </a>
                                        </>
                                      )}
                                    {ctx === '@Agendas' &&
                                      subLabel === 'General Agendas' && (
                                        <>
                                          <span aria-hidden="true">·</span>
                                          <a
                                            href={buildGmailComposeUrl({
                                              subject: action.title,
                                              body: action.agendaPerson
                                                ? `Hi ${action.agendaPerson}, agenda item: ${action.title}`
                                                : action.title,
                                            })}
                                            target="_blank"
                                            rel="noopener noreferrer"
                                            data-action-hover="link"
                                            className="inline-flex items-center gap-1 text-[#38BDF8] hover:underline"
                                          >
                                            <Mail className="w-3 h-3" aria-hidden="true" />
                                            <span>Gmail</span>
                                          </a>
                                        </>
                                      )}
                                    {project && (
                                      <>
                                        <span aria-hidden="true">·</span>
                                        <span className="text-[#A78BFA]">
                                          {project.title}
                                        </span>
                                      </>
                                    )}
                                    {action.googleTaskId && (
                                      <>
                                        <span aria-hidden="true">·</span>
                                        <span className="text-[#38BDF8]">
                                          Google Tasks
                                        </span>
                                      </>
                                    )}
                                  </div>
                                  {action.voiceNote && (
                                    <div className="mt-2 max-w-md" data-action-hover="voice">
                                      <VoiceNotePlayer voiceNote={action.voiceNote} compact />
                                    </div>
                                  )}
                                </div>
                              </div>
                              <button
                                type="button"
                                onClick={() =>
                                  triggerDelete(action.id, () =>
                                    onDeleteAction(action.id)
                                  )
                                }
                                data-action-hover="trash"
                                aria-label={`Delete action ${action.title}`}
                                className={`min-h-[40px] min-w-[40px] flex items-center justify-center rounded-lg border transition-colors shrink-0 ${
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
                    ));
                  })()}
                </div>
              )}
            </section>
          );
        })}
      </div>

      {/* Completed Actions */}
      {showCompleted && (
        <section className="space-y-2.5 pt-2">
          <h2 className="text-sm font-semibold text-[#A3A3A3] px-1">
            Completed ({completedActions.length})
          </h2>
          {completedActions.length === 0 ? (
            <div className="px-4 py-5 rounded-2xl bg-[#0D0D0D] border border-[#262626] text-xs text-[#A3A3A3]">
              No completed actions yet. Complete an open Next Action to log it here.
            </div>
          ) : (
            <div className="rounded-2xl bg-[#0D0D0D] border border-[#262626] divide-y divide-[#262626] overflow-hidden">
            {completedActions.map((action) => {
              const deleting = isDeleting(action.id);
              const completing = isCompleting(action.id);
              return (
                <div
                  key={action.id}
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
                          action.id,
                          () => onToggleComplete(action.id),
                          { exitRow: false }
                        )
                      }
                      aria-label={`Reopen action: ${action.title}`}
                      className={`min-h-[40px] min-w-[40px] -ml-1.5 flex items-center justify-center rounded-xl border transition-colors ${
                        completing
                          ? 'bg-[#22C55E] border-[#4ADE80] text-[#000000] animate-tick-pop'
                          : 'border-transparent text-[#34D399] hover:text-[#000000] hover:border-[#4ADE80] hover:bg-[#22C55E]'
                      }`}
                    >
                      <CheckCircle2 className="w-5 h-5" aria-hidden="true" />
                    </button>
                    <div className="min-w-0">
                      <p className="text-sm text-[#A3A3A3] line-through truncate">
                        {action.title}
                      </p>
                      <p className="text-xs text-[#A3A3A3]/70">{action.context}</p>
                    </div>
                  </div>
                  <button
                    type="button"
                    data-action-hover="trash"
                    onClick={() =>
                      triggerDelete(action.id, () => onDeleteAction(action.id))
                    }
                    aria-label={`Delete completed action ${action.title}`}
                    className={`min-h-[40px] min-w-[40px] flex items-center justify-center rounded-lg border transition-colors ${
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
          )}
        </section>
      )}

      {/* Mobile Time & Energy Slide-up Bottom Sheet */}
      {showMobileFilterSheet && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Filter next actions criteria"
          className="fixed inset-0 z-50 flex items-end justify-center bg-black/75 backdrop-blur-sm md:hidden"
          onClick={(e) => {
            if (e.target === e.currentTarget) setShowMobileFilterSheet(false);
          }}
        >
          <div className="w-full bg-[#0D0D0D] border-t border-[#262626] rounded-t-3xl p-5 space-y-5">
            <div className="flex justify-center">
              <span className="w-10 h-1.5 rounded-full bg-[#262626]" />
            </div>
            <div className="flex items-center justify-between">
              <h3 className="text-base font-semibold text-[#F5F5F5]">
                Time & Energy
              </h3>
              <button
                type="button"
                onClick={() => setShowMobileFilterSheet(false)}
                aria-label="Close criteria sheet"
                className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-xl text-[#A3A3A3]"
              >
                <X className="w-5 h-5" aria-hidden="true" />
              </button>
            </div>
            <div className="space-y-2">
              <p className="text-xs font-medium text-[#A3A3A3]">Max Time</p>
              <div className="flex flex-wrap gap-2">
                {TIME_OPTIONS.map((opt) => (
                  <button
                    key={String(opt.value)}
                    type="button"
                    onClick={() => setMaxTime(opt.value)}
                    className={`min-h-[38px] px-3 rounded-full border text-xs font-medium tabular-nums ${
                      maxTime === opt.value
                        ? 'bg-[#38BDF8]/15 border-[#38BDF8] text-[#38BDF8]'
                        : 'bg-[#141414] border-[#262626] text-[#A3A3A3]'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>
            <div className="space-y-2">
              <p className="text-xs font-medium text-[#A3A3A3]">Energy</p>
              <div className="flex flex-wrap gap-2">
                {ENERGY_OPTIONS.map((opt) => (
                  <button
                    key={opt.value}
                    type="button"
                    onClick={() => setEnergy(opt.value)}
                    className={`min-h-[38px] px-3 rounded-full border text-xs font-medium ${
                      energy === opt.value
                        ? 'bg-[#38BDF8]/15 border-[#38BDF8] text-[#38BDF8]'
                        : 'bg-[#141414] border-[#262626] text-[#A3A3A3]'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>
            <button
              type="button"
              onClick={() => setShowMobileFilterSheet(false)}
              className="w-full min-h-[44px] rounded-xl bg-[#E5E5E5] text-[#000000] text-sm font-semibold"
            >
              Show {filteredOpenActions.length} Actions
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
