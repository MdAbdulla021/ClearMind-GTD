import { useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  BookOpen,
  CheckCircle2,
  Compass,
  ExternalLink,
  FileText,
  FolderKanban,
  Link2,
  Plus,
  Share2,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import type {
  DriveLinkRef,
  EnergyLevel,
  GtdContext,
  HorizonArea,
  NaturalPlan,
  NextAction,
  PriorityLevel,
  Project,
  TimeEstimate,
  VoiceNoteMeta,
} from '../types/gtd';
import { parseGoogleDriveLink } from '../utils/googleLinks';
import { ALL_CONTEXTS, projectHasNextAction } from '../utils/gtdLogic';
import { useActionFeedback } from '../hooks/useActionFeedback';
import { appendDictatedText } from '../utils/voiceLogic';
import { saveVoiceBlob } from '../utils/voiceStorage';
import { VoiceMicButton, VoiceNotePlayer, VoiceNoteRecorder } from './VoiceControls';

interface ProjectsViewProps {
  projects: Project[];
  nextActions: NextAction[];
  areas: HorizonArea[];
  ownerUid?: string;
  selectedProjectId: string | null;
  mobileShowDetail: boolean;
  onSelectProject: (id: string) => void;
  onCloseMobileDetail: () => void;
  onCreateProject: (title: string, outcome: string, areaId?: string) => string;
  onUpdateProject: (
    id: string,
    patch: {
      title?: string;
      outcome?: string;
      supportNotes?: string;
      driveLinks?: DriveLinkRef[];
      status?: 'active' | 'completed';
      areaId?: string;
      naturalPlan?: Partial<NaturalPlan>;
    }
  ) => void;
  onDeleteProject: (id: string) => void;
  onAddProjectVoiceNote: (projectId: string, voiceNote: VoiceNoteMeta) => void;
  onDeleteProjectVoiceNote: (projectId: string, voiceNoteId: string) => void;
  onAddNextAction: (action: {
    title: string;
    context: GtdContext;
    timeMinutes: TimeEstimate;
    energy: EnergyLevel;
    priority: PriorityLevel;
    projectId?: string;
  }) => void;
  onToggleNextActionComplete: (id: string) => void;
  onSaveLessonToReference?: (
    title: string,
    tag: string,
    content: string,
    driveLinks?: DriveLinkRef[]
  ) => void;
  onShareProjectWin?: () => void;
}

export function ProjectsView({
  projects,
  nextActions,
  areas,
  ownerUid,
  selectedProjectId,
  mobileShowDetail,
  onSelectProject,
  onCloseMobileDetail,
  onCreateProject,
  onUpdateProject,
  onDeleteProject,
  onAddProjectVoiceNote,
  onDeleteProjectVoiceNote,
  onAddNextAction,
  onToggleNextActionComplete,
  onSaveLessonToReference,
  onShareProjectWin,
}: ProjectsViewProps) {
  const [showNewForm, setShowNewForm] = useState(false);
  const [newTitle, setNewTitle] = useState('');
  const [newOutcome, setNewOutcome] = useState('');
  const [newAreaId, setNewAreaId] = useState('');
  const [formError, setFormError] = useState('');

  // Quick Next Action inside project detail
  const [newActionTitle, setNewActionTitle] = useState('');
  const [newActionCtx, setNewActionCtx] = useState<GtdContext>('@At Computer');
  const nextActionInputRef = useRef<HTMLInputElement>(null);

  // Google Drive / Docs attachment state
  const [driveUrlInput, setDriveUrlInput] = useState('');
  const [driveTitleInput, setDriveTitleInput] = useState('');
  const [driveError, setDriveError] = useState('');

  // Post-reward Investment prompt after finishing last Next Action
  const [completionPromptProjectId, setCompletionPromptProjectId] = useState<string | null>(null);
  const [lessonDraft, setLessonDraft] = useState('');
  const [showLessonInput, setShowLessonInput] = useState(false);
  const [lessonSavedMsg, setLessonSavedMsg] = useState('');

  // Natural planning disclosure
  const [showNaturalPlan, setShowNaturalPlan] = useState(true);
  const [voiceError, setVoiceError] = useState('');
  const { isCompleting, isDeleting, triggerComplete, triggerDelete } =
    useActionFeedback();

  const activeProjects = useMemo(
    () => projects.filter((p) => p.status === 'active'),
    [projects]
  );
  const completedProjects = useMemo(
    () => projects.filter((p) => p.status === 'completed'),
    [projects]
  );

  const selectedProject = useMemo(
    () =>
      projects.find((p) => p.id === selectedProjectId) || projects[0] || null,
    [projects, selectedProjectId]
  );

  const selectedProjectActions = useMemo(() => {
    if (!selectedProject) return [];
    return nextActions.filter((a) => a.projectId === selectedProject.id);
  }, [nextActions, selectedProject]);

  const missingNextActionCount = useMemo(
    () =>
      activeProjects.filter((p) => !projectHasNextAction(p.id, nextActions))
        .length,
    [activeProjects, nextActions]
  );

  const areaMap = useMemo(() => {
    const map = new Map<string, HorizonArea>();
    areas.forEach((a) => map.set(a.id, a));
    return map;
  }, [areas]);

  const handleCreateProject = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newTitle.trim()) {
      setFormError('Enter a clear project title.');
      return;
    }
    const id = onCreateProject(
      newTitle.trim(),
      newOutcome.trim() || `Complete ${newTitle.trim()}`,
      newAreaId || undefined
    );
    setNewTitle('');
    setNewOutcome('');
    setNewAreaId('');
    setFormError('');
    setShowNewForm(false);
    onSelectProject(id);
  };

  const handleAddProjectAction = (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedProject || !newActionTitle.trim()) return;
    onAddNextAction({
      title: newActionTitle.trim(),
      context: newActionCtx,
      timeMinutes: 15,
      energy: 'medium',
      priority: 'medium',
      projectId: selectedProject.id,
    });
    setNewActionTitle('');
    if (completionPromptProjectId === selectedProject.id) {
      setCompletionPromptProjectId(null);
    }
  };

  const handleAddDriveLink = (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedProject) return;
    const parsed = parseGoogleDriveLink(driveUrlInput, driveTitleInput);
    if (!parsed) {
      setDriveError('Enter a valid URL (Google Drive, Docs, Sheets, Slides, or web link).');
      return;
    }
    const existing = selectedProject.driveLinks || [];
    if (existing.some((d) => d.url === parsed.url)) {
      setDriveError('That link is already attached to this project.');
      return;
    }
    onUpdateProject(selectedProject.id, {
      driveLinks: [...existing, parsed],
    });
    setDriveUrlInput('');
    setDriveTitleInput('');
    setDriveError('');
  };

  return (
    <div className="space-y-6">
      <header className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <p className="text-xs font-medium text-[#A3A3A3]">
            10,000 ft — Multi-Step Outcomes (&gt;1 Action)
          </p>
          <h1 className="text-2xl sm:text-3xl font-semibold tracking-tight text-[#F5F5F5] mt-1">
            Projects{' '}
            <span className="font-mono text-xl tabular-nums text-[#A78BFA] font-medium">
              ({activeProjects.length})
            </span>
          </h1>
        </div>

        <button
          type="button"
          onClick={() => setShowNewForm((v) => !v)}
          className="min-h-[44px] px-4 py-2 rounded-xl bg-[#A78BFA] text-[#000000] text-xs font-semibold hover:bg-[#A78BFA]/90 flex items-center gap-1.5 transition-colors whitespace-nowrap self-start sm:self-auto"
        >
          <Plus className="w-4 h-4 stroke-[2.5]" aria-hidden="true" />
          <span>New Project</span>
        </button>
      </header>

      {missingNextActionCount > 0 && (
        <div className="px-4 py-3 rounded-2xl bg-[#0D0D0D] border border-[#FBBF24]/40 flex items-center gap-3 text-xs text-[#F5F5F5]">
          <AlertTriangle className="w-4 h-4 text-[#FBBF24] shrink-0" aria-hidden="true" />
          <span>
            <strong className="font-semibold text-[#FBBF24]">
              {missingNextActionCount}{' '}
              {missingNextActionCount === 1 ? 'project needs' : 'projects need'} a
              Next Action.
            </strong>{' '}
            Every active GTD project must have at least one defined next physical step.
          </span>
        </div>
      )}

      {showNewForm && (
        <form
          onSubmit={handleCreateProject}
          className="p-4 rounded-2xl bg-[#0D0D0D] border border-[#262626] space-y-3"
        >
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            <div>
              <label htmlFor="proj-title" className="block text-xs text-[#A3A3A3] mb-1">
                Project name
              </label>
              <input
                id="proj-title"
                type="text"
                value={newTitle}
                onChange={(e) => {
                  setNewTitle(e.target.value);
                  if (formError) setFormError('');
                }}
                placeholder="e.g., Launch mobile offline sync"
                className="w-full min-h-[44px] px-3.5 py-2 rounded-xl bg-[#000000] border border-[#262626] text-sm text-[#F5F5F5]"
              />
              {formError && (
                <p className="text-xs text-[#FB7185] mt-1" role="alert">
                  {formError}
                </p>
              )}
            </div>
            <div>
              <label htmlFor="proj-area" className="block text-xs text-[#A3A3A3] mb-1">
                Area of Focus (20k ft, optional)
              </label>
              <select
                id="proj-area"
                value={newAreaId}
                onChange={(e) => setNewAreaId(e.target.value)}
                className="w-full min-h-[44px] px-3 py-2 rounded-xl bg-[#000000] border border-[#262626] text-sm text-[#F5F5F5]"
              >
                <option value="">None</option>
                {areas.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.name}
                  </option>
                ))}
              </select>
            </div>
            <div className="md:col-span-2">
              <label htmlFor="proj-outcome" className="block text-xs text-[#A3A3A3] mb-1">
                Desired outcome (what does done look like?)
              </label>
              <input
                id="proj-outcome"
                type="text"
                value={newOutcome}
                onChange={(e) => setNewOutcome(e.target.value)}
                placeholder="e.g., Offline queue tested and released to beta users"
                className="w-full min-h-[44px] px-3.5 py-2 rounded-xl bg-[#000000] border border-[#262626] text-sm text-[#F5F5F5]"
              />
            </div>
          </div>
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setShowNewForm(false)}
              className="min-h-[40px] px-3.5 py-1.5 rounded-xl border border-transparent text-xs font-medium text-[#A3A3A3] hover:text-[#F5F5F5] hover:border-[#38BDF8] hover:bg-[#38BDF8]/10 transition-colors"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="min-h-[40px] px-4 py-1.5 rounded-xl bg-[#A78BFA] text-[#000000] text-xs font-semibold hover:bg-[#A78BFA]/90"
            >
              Create Project
            </button>
          </div>
        </form>
      )}

      {/* Split Master/Detail Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Project List */}
        <div
          className={`lg:col-span-5 space-y-4 ${
            mobileShowDetail ? 'hidden lg:block' : 'block'
          }`}
        >
          {activeProjects.length === 0 ? (
            <div className="p-6 rounded-2xl bg-[#0D0D0D] border border-[#262626] text-center space-y-2">
              <FolderKanban
                className="w-6 h-6 text-[#A78BFA] mx-auto"
                aria-hidden="true"
              />
              <p className="text-sm font-medium text-[#F5F5F5]">
                No active projects
              </p>
              <p className="text-xs text-[#A3A3A3]">
                Create a project for any outcome requiring more than one step.
              </p>
            </div>
          ) : (
            <div className="rounded-2xl bg-[#0D0D0D] border border-[#262626] divide-y divide-[#262626] overflow-hidden">
              {activeProjects.map((project) => {
                const openCount = nextActions.filter(
                  (a) => a.projectId === project.id && !a.completed
                ).length;
                const missing = openCount === 0;
                const isSelected = selectedProject?.id === project.id;
                const area = project.areaId ? areaMap.get(project.areaId) : undefined;

                return (
                  <button
                    key={project.id}
                    type="button"
                    onClick={() => onSelectProject(project.id)}
                    className={`w-full px-4 py-3.5 text-left transition-colors ring-1 ring-inset ${
                      isSelected
                        ? 'bg-[#38BDF8]/15 ring-[#38BDF8]'
                        : 'ring-transparent hover:ring-[#38BDF8] hover:bg-[#38BDF8]/10'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <span className="text-sm font-semibold text-[#F5F5F5]">
                        {project.title}
                      </span>
                      {missing ? (
                        <span className="inline-flex items-center gap-1 text-xs font-medium text-[#FBBF24] shrink-0">
                          <AlertTriangle className="w-3.5 h-3.5" aria-hidden="true" />
                          <span>Needs Next Action</span>
                        </span>
                      ) : (
                        <span className="font-mono text-xs tabular-nums text-[#A3A3A3] shrink-0">
                          {openCount} next
                        </span>
                      )}
                    </div>
                    <p className="text-xs text-[#A3A3A3] mt-1 line-clamp-1">
                      {project.outcome}
                    </p>
                    {area && (
                      <p className="text-[11px] text-[#A78BFA] mt-1">
                        {area.name}
                      </p>
                    )}
                  </button>
                );
              })}
            </div>
          )}

          {completedProjects.length > 0 && (
            <div className="space-y-2">
              <p className="text-xs font-medium text-[#A3A3A3] px-1">
                Completed ({completedProjects.length})
              </p>
              <div className="rounded-2xl bg-[#0D0D0D] border border-[#262626] divide-y divide-[#262626] overflow-hidden">
                {completedProjects.map((project) => (
                  <button
                    key={project.id}
                    type="button"
                    onClick={() => onSelectProject(project.id)}
                    className={`w-full px-4 py-3 text-left flex items-center justify-between gap-2 transition-colors ring-1 ring-inset ${
                      selectedProject?.id === project.id
                        ? 'bg-[#38BDF8]/15 ring-[#38BDF8]'
                        : 'ring-transparent hover:ring-[#38BDF8] hover:bg-[#38BDF8]/10'
                    }`}
                  >
                    <span className="text-sm text-[#A3A3A3] line-through truncate">
                      {project.title}
                    </span>
                    <CheckCircle2
                      className="w-4 h-4 text-[#34D399] shrink-0"
                      aria-hidden="true"
                    />
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>

        {/* Project Detail & Natural Planning Model */}
        <div
          className={`lg:col-span-7 ${
            mobileShowDetail ? 'block' : 'hidden lg:block'
          }`}
        >
          {!selectedProject ? (
            <div className="p-8 rounded-2xl bg-[#0D0D0D] border border-[#262626] text-center text-sm text-[#A3A3A3]">
              Select a project to review its Next Actions, Support Material, and Natural Planning Model.
            </div>
          ) : (
            <div
              className={`rounded-2xl bg-[#0D0D0D] border border-[#262626] p-5 space-y-6 transition-all duration-250 ease-out ${
                isDeleting(selectedProject.id)
                  ? 'border-[#DC2626] bg-[#DC2626]/10 opacity-0 scale-[0.97] pointer-events-none'
                  : ''
              }`}
            >
              <div className="lg:hidden">
                <button
                  type="button"
                  onClick={onCloseMobileDetail}
                  className="px-2.5 py-1 rounded-lg border border-[#262626] text-xs font-medium text-[#E5E5E5] hover:border-[#38BDF8] hover:bg-[#38BDF8]/10 transition-colors inline-flex items-center gap-1.5"
                >
                  <ArrowLeft className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>All Projects</span>
                </button>
              </div>

              {/* Project Header */}
              <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3 pb-4 border-b border-[#262626]">
                <div className="space-y-1 flex-1 min-w-0">
                  <h2 className="text-xl font-semibold text-[#F5F5F5]">
                    {selectedProject.title}
                  </h2>
                  <p className="text-sm text-[#A3A3A3]">
                    Outcome: <span className="text-[#F5F5F5]">{selectedProject.outcome}</span>
                  </p>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() =>
                      onUpdateProject(selectedProject.id, {
                        status:
                          selectedProject.status === 'active'
                            ? 'completed'
                            : 'active',
                      })
                    }
                    className={`min-h-[40px] px-3.5 py-1.5 rounded-xl border text-xs font-medium transition-colors ${
                      selectedProject.status === 'active'
                        ? 'bg-[#34D399]/15 border-[#34D399]/40 text-[#34D399] hover:border-[#38BDF8] hover:bg-[#38BDF8]/10'
                        : 'bg-[#181818] border-[#262626] text-[#F5F5F5] hover:border-[#38BDF8] hover:bg-[#38BDF8]/10'
                    }`}
                  >
                    {selectedProject.status === 'active'
                      ? 'Mark Complete'
                      : 'Reactivate'}
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      triggerDelete(selectedProject.id, () => {
                        onDeleteProject(selectedProject.id);
                        onCloseMobileDetail();
                      })
                    }
                    data-action-hover="trash"
                    aria-label={`Delete project ${selectedProject.title}`}
                    className={`min-h-[40px] min-w-[40px] flex items-center justify-center rounded-xl border transition-colors ${
                      isDeleting(selectedProject.id)
                        ? 'bg-[#DC2626] border-[#F87171] text-[#FFFFFF] animate-trash-shake'
                        : 'border-transparent text-[#A3A3A3] hover:text-[#FFFFFF] hover:border-[#F87171] hover:bg-[#DC2626]'
                    }`}
                  >
                    <Trash2 className="w-4 h-4" aria-hidden="true" />
                  </button>
                </div>
              </div>

              {/* Linked Next Actions */}
              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <h3 className="text-sm font-semibold text-[#F5F5F5]">
                    Next Actions for This Project
                  </h3>
                  {selectedProject.status === 'active' &&
                    !projectHasNextAction(selectedProject.id, nextActions) && (
                      <span className="text-xs font-medium text-[#FBBF24] flex items-center gap-1">
                        <AlertTriangle className="w-3.5 h-3.5" aria-hidden="true" />
                        Add at least 1 Next Action
                      </span>
                    )}
                </div>

                {selectedProjectActions.length > 0 && (
                  <div className="rounded-xl bg-[#000000] border border-[#262626] divide-y divide-[#262626] overflow-hidden">
                    {selectedProjectActions.map((act) => {
                      const completing = isCompleting(act.id);
                      return (
                        <div
                          key={act.id}
                          className={`px-3.5 py-2.5 flex items-center gap-2.5 ring-1 ring-inset transition-all duration-200 ${
                            completing
                              ? 'bg-[#22C55E]/15 ring-[#22C55E]/70'
                              : 'ring-transparent hover:ring-[#38BDF8] hover:bg-[#38BDF8]/10 has-[[data-action-hover]:hover]:ring-transparent has-[[data-action-hover]:hover]:bg-transparent'
                          }`}
                        >
                          <button
                            type="button"
                            data-action-hover="tick"
                            onClick={() => {
                              const remainingOpen = selectedProjectActions.filter(
                                (a) => !a.completed && a.id !== act.id
                              ).length;
                              const isFinishingLast =
                                !act.completed &&
                                selectedProject.status === 'active' &&
                                remainingOpen === 0;
                              triggerComplete(
                                act.id,
                                () => {
                                  onToggleNextActionComplete(act.id);
                                  if (isFinishingLast) {
                                    setCompletionPromptProjectId(selectedProject.id);
                                    setLessonSavedMsg('');
                                    setShowLessonInput(false);
                                  }
                                },
                                { exitRow: false }
                              );
                            }}
                            aria-label={`Toggle action ${act.title}`}
                            className={`min-h-[40px] min-w-[40px] -ml-1.5 rounded-lg border flex items-center justify-center transition-colors ${
                              completing
                                ? 'bg-[#22C55E] border-[#4ADE80] text-[#000000] animate-tick-pop'
                                : act.completed
                                ? 'border-transparent text-[#34D399] hover:text-[#000000] hover:border-[#4ADE80] hover:bg-[#22C55E]'
                                : 'border-transparent text-[#A3A3A3] hover:text-[#000000] hover:border-[#4ADE80] hover:bg-[#22C55E]'
                            }`}
                          >
                            <CheckCircle2 className="w-4 h-4" aria-hidden="true" />
                          </button>
                        <div className="min-w-0 flex-1">
                          <p
                            className={`text-sm ${
                              act.completed
                                ? 'text-[#A3A3A3] line-through'
                                : 'text-[#F5F5F5]'
                            }`}
                          >
                            {act.title}
                          </p>
                          <p className="text-xs text-[#A3A3A3]">{act.context}</p>
                        </div>
                      </div>
                      );
                    })}
                  </div>
                )}

                {completionPromptProjectId === selectedProject.id && (
                  <div className="p-4 rounded-xl bg-[#34D399]/10 border border-[#34D399]/40 space-y-3">
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex items-start gap-2.5">
                        <Sparkles className="w-4 h-4 text-[#34D399] shrink-0 mt-0.5" aria-hidden="true" />
                        <div>
                          <p className="text-xs font-semibold text-[#F5F5F5]">
                            Nice! Every active step for &ldquo;{selectedProject.title}&rdquo; is done.
                          </p>
                          <p className="text-[11px] text-[#A3A3A3] mt-0.5">
                            Lock in the momentum: add the next physical step, mark this Project complete, or capture a lesson to Reference.
                          </p>
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => setCompletionPromptProjectId(null)}
                        aria-label="Dismiss project completion prompt"
                        className="p-1 text-[#A3A3A3] hover:text-[#F5F5F5]"
                      >
                        <X className="w-3.5 h-3.5" aria-hidden="true" />
                      </button>
                    </div>

                    {lessonSavedMsg && (
                      <p className="text-xs text-[#34D399]" role="status">
                        {lessonSavedMsg}
                      </p>
                    )}

                    {showLessonInput && onSaveLessonToReference ? (
                      <div className="flex flex-col sm:flex-row gap-2">
                        <input
                          type="text"
                          value={lessonDraft}
                          onChange={(e) => setLessonDraft(e.target.value)}
                          placeholder="What worked well or what would you reuse next time?"
                          className="flex-1 min-h-[40px] px-3 py-1.5 rounded-lg bg-[#000000] border border-[#262626] text-xs text-[#F5F5F5]"
                        />
                        <button
                          type="button"
                          onClick={() => {
                            if (!lessonDraft.trim()) return;
                            onSaveLessonToReference(
                              `Lesson: ${selectedProject.title}`,
                              'Lessons',
                              lessonDraft.trim(),
                              selectedProject.driveLinks
                            );
                            setLessonDraft('');
                            setShowLessonInput(false);
                            setLessonSavedMsg('Saved lesson to Reference A–Z.');
                          }}
                          className="min-h-[40px] px-3 py-1.5 rounded-lg bg-[#34D399] text-[#000000] text-xs font-semibold whitespace-nowrap shrink-0"
                        >
                          Save Lesson
                        </button>
                      </div>
                    ) : (
                      <div className="flex flex-wrap gap-2">
                        <button
                          type="button"
                          onClick={() => {
                            setCompletionPromptProjectId(null);
                            nextActionInputRef.current?.focus();
                          }}
                          className="min-h-[38px] px-3 py-1.5 rounded-xl bg-[#000000] border border-[#262626] text-xs font-medium text-[#F5F5F5] hover:border-[#38BDF8] hover:bg-[#38BDF8]/10 transition-colors whitespace-nowrap shrink-0"
                        >
                          Add Next Step
                        </button>
                        {selectedProject.status === 'active' && (
                          <button
                            type="button"
                            onClick={() => {
                              onUpdateProject(selectedProject.id, { status: 'completed' });
                              setCompletionPromptProjectId(null);
                            }}
                            className="min-h-[38px] px-3 py-1.5 rounded-xl bg-[#34D399] text-[#000000] text-xs font-semibold hover:bg-[#34D399]/90 transition-colors whitespace-nowrap shrink-0"
                          >
                            Mark Project Complete
                          </button>
                        )}
                        {onSaveLessonToReference && (
                          <button
                            type="button"
                            onClick={() => setShowLessonInput(true)}
                            className="min-h-[38px] px-3 py-1.5 rounded-xl bg-[#000000] border border-[#262626] text-xs font-medium text-[#F5F5F5] hover:border-[#38BDF8] hover:bg-[#38BDF8]/10 transition-colors inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
                          >
                            <BookOpen className="w-3.5 h-3.5 text-[#38BDF8]" aria-hidden="true" />
                            <span>Capture Lesson to Reference</span>
                          </button>
                        )}
                        {onShareProjectWin && (
                          <button
                            type="button"
                            onClick={onShareProjectWin}
                            className="min-h-[38px] px-3 py-1.5 rounded-xl bg-[#000000] border border-[#262626] text-xs font-medium text-[#F5F5F5] hover:border-[#38BDF8] hover:bg-[#38BDF8]/10 transition-colors inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
                          >
                            <Share2 className="w-3.5 h-3.5 text-[#34D399]" aria-hidden="true" />
                            <span>Share Win</span>
                          </button>
                        )}
                      </div>
                    )}
                  </div>
                )}

                <form onSubmit={handleAddProjectAction} className="flex flex-col sm:flex-row gap-2">
                  <input
                    ref={nextActionInputRef}
                    type="text"
                    value={newActionTitle}
                    onChange={(e) => setNewActionTitle(e.target.value)}
                    placeholder="Add next physical action..."
                    aria-label="New project next action"
                    className="flex-1 min-h-[44px] px-3.5 py-2 rounded-xl bg-[#000000] border border-[#262626] text-sm text-[#F5F5F5]"
                  />
                  <div className="flex gap-2">
                    <select
                      value={newActionCtx}
                      onChange={(e) => setNewActionCtx(e.target.value as GtdContext)}
                      aria-label="Action context"
                      className="min-h-[44px] px-2.5 py-2 rounded-xl bg-[#000000] border border-[#262626] text-xs text-[#F5F5F5]"
                    >
                      {ALL_CONTEXTS.map((c) => (
                        <option key={c} value={c}>
                          {c}
                        </option>
                      ))}
                    </select>
                    <button
                      type="submit"
                      className="min-h-[44px] px-4 py-2 rounded-xl bg-[#E5E5E5] border border-[#E5E5E5] text-[#000000] text-xs font-semibold hover:border-[#38BDF8] hover:bg-[#38BDF8]/10 hover:text-[#F5F5F5] transition-colors whitespace-nowrap"
                    >
                      Add
                    </button>
                  </div>
                </form>
              </div>

              {/* Project Support Material & Voice Memos */}
              <div className="space-y-2.5 pt-2 border-t border-[#262626]">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <label
                    htmlFor="proj-support-notes"
                    className="flex items-center gap-2 text-sm font-semibold text-[#F5F5F5]"
                  >
                    <FileText className="w-4 h-4 text-[#E5E5E5]" aria-hidden="true" />
                    <span>Project Support Material</span>
                  </label>
                  <VoiceMicButton
                    label="Dictate support notes"
                    onTranscript={(spoken) =>
                      onUpdateProject(selectedProject.id, {
                        supportNotes: appendDictatedText(
                          selectedProject.supportNotes,
                          spoken,
                          'newline'
                        ),
                      })
                    }
                    onError={(msg) => setVoiceError(msg)}
                  />
                </div>
                {voiceError && (
                  <p className="text-xs text-[#FB7185]" role="alert">
                    {voiceError}
                  </p>
                )}
                <textarea
                  id="proj-support-notes"
                  rows={3}
                  value={selectedProject.supportNotes}
                  onChange={(e) =>
                    onUpdateProject(selectedProject.id, {
                      supportNotes: e.target.value,
                    })
                  }
                  placeholder="Reference notes, constraints, links, or specs supporting this project..."
                  className="w-full px-3.5 py-2.5 rounded-xl bg-[#000000] border border-[#262626] text-sm text-[#F5F5F5] placeholder-[#A3A3A3]/50 focus:outline-none focus:border-[#E5E5E5]"
                />

                {/* Google Drive / Docs / Sheets Attachments */}
                <div className="space-y-2 pt-1">
                  {selectedProject.driveLinks && selectedProject.driveLinks.length > 0 && (
                    <div className="flex flex-wrap gap-2">
                      {selectedProject.driveLinks.map((link) => (
                        <div
                          key={link.id}
                          className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl bg-[#000000] border border-[#262626] text-xs"
                        >
                          <a
                            href={link.url}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1.5 text-[#38BDF8] hover:underline"
                          >
                            <Link2 className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                            <span className="max-w-[180px] truncate">{link.title}</span>
                            <ExternalLink className="w-3 h-3 shrink-0" aria-hidden="true" />
                          </a>
                          <button
                            type="button"
                            onClick={() =>
                              onUpdateProject(selectedProject.id, {
                                driveLinks: (selectedProject.driveLinks || []).filter(
                                  (d) => d.id !== link.id
                                ),
                              })
                            }
                            aria-label={`Remove attachment ${link.title}`}
                            className="p-0.5 text-[#A3A3A3] hover:text-[#FB7185]"
                          >
                            <X className="w-3 h-3" aria-hidden="true" />
                          </button>
                        </div>
                      ))}
                    </div>
                  )}

                  <form onSubmit={handleAddDriveLink} className="flex flex-col sm:flex-row gap-2">
                    <input
                      type="url"
                      value={driveUrlInput}
                      onChange={(e) => {
                        setDriveUrlInput(e.target.value);
                        if (driveError) setDriveError('');
                      }}
                      placeholder="Attach Google Drive, Docs, Sheets, or reference URL..."
                      aria-label="Google Drive or Docs URL"
                      className="flex-1 min-h-[40px] px-3 py-1.5 rounded-xl bg-[#000000] border border-[#262626] text-xs text-[#F5F5F5] placeholder-[#A3A3A3]/60"
                    />
                    <input
                      type="text"
                      value={driveTitleInput}
                      onChange={(e) => setDriveTitleInput(e.target.value)}
                      placeholder="Label (optional)"
                      aria-label="Attachment label"
                      className="sm:w-36 min-h-[40px] px-3 py-1.5 rounded-xl bg-[#000000] border border-[#262626] text-xs text-[#F5F5F5] placeholder-[#A3A3A3]/60"
                    />
                    <button
                      type="submit"
                      className="min-h-[40px] px-3 py-1.5 rounded-xl bg-[#181818] border border-[#262626] text-xs font-medium text-[#F5F5F5] hover:border-[#38BDF8] hover:bg-[#38BDF8]/10 transition-colors whitespace-nowrap shrink-0"
                    >
                      Attach Link
                    </button>
                  </form>
                  {driveError && (
                    <p className="text-xs text-[#FB7185]" role="alert">
                      {driveError}
                    </p>
                  )}
                </div>
                <VoiceNoteRecorder
                  compact
                  label="Record Project Voice Note"
                  onRecorded={async (clip) => {
                    await saveVoiceBlob(clip.meta.id, clip.blob, {
                      ownerUid,
                      mimeType: clip.meta.mimeType,
                      durationSec: clip.meta.durationSec,
                      createdAtISO: clip.meta.createdAtISO,
                    });
                    onAddProjectVoiceNote(selectedProject.id, clip.meta);
                  }}
                />
                {selectedProject.voiceNotes &&
                  selectedProject.voiceNotes.length > 0 && (
                    <div className="space-y-2 pt-1">
                      {selectedProject.voiceNotes.map((vn) => (
                        <VoiceNotePlayer
                          key={vn.id}
                          voiceNote={vn}
                          compact
                          onDelete={() =>
                            onDeleteProjectVoiceNote(selectedProject.id, vn.id)
                          }
                        />
                      ))}
                    </div>
                  )}
              </div>

              {/* Vertical Project Planning: Natural Planning Model (5 Steps) */}
              <div className="space-y-3 pt-2 border-t border-[#262626]">
                <button
                  type="button"
                  onClick={() => setShowNaturalPlan((v) => !v)}
                  aria-expanded={showNaturalPlan}
                  className="w-full px-2.5 py-1.5 rounded-xl border border-transparent hover:border-[#38BDF8] hover:bg-[#38BDF8]/10 transition-colors flex items-center justify-between text-left"
                >
                  <span className="flex items-center gap-2 text-sm font-semibold text-[#F5F5F5]">
                    <Compass className="w-4 h-4 text-[#A78BFA]" aria-hidden="true" />
                    <span>Natural Planning Model (5-Step Vertical Plan)</span>
                  </span>
                  <span className="text-xs text-[#A3A3A3]">
                    {showNaturalPlan ? 'Hide' : 'Expand'}
                  </span>
                </button>

                {showNaturalPlan && (
                  <div className="space-y-3 pt-1">
                    <div>
                      <div className="flex items-center justify-between mb-1">
                        <label
                          htmlFor="npm-purpose"
                          className="block text-xs font-medium text-[#A3A3A3]"
                        >
                          1. Defining Purpose &amp; Principles (Why?)
                        </label>
                        <VoiceMicButton
                          label="Dictate purpose"
                          onTranscript={(spoken) =>
                            onUpdateProject(selectedProject.id, {
                              naturalPlan: {
                                purpose: appendDictatedText(
                                  selectedProject.naturalPlan.purpose,
                                  spoken
                                ),
                              },
                            })
                          }
                          onError={(msg) => setVoiceError(msg)}
                        />
                      </div>
                      <input
                        id="npm-purpose"
                        type="text"
                        value={selectedProject.naturalPlan.purpose}
                        onChange={(e) =>
                          onUpdateProject(selectedProject.id, {
                            naturalPlan: { purpose: e.target.value },
                          })
                        }
                        placeholder="Why does this project matter?"
                        className="w-full min-h-[42px] px-3.5 py-2 rounded-xl bg-[#000000] border border-[#262626] text-sm text-[#F5F5F5]"
                      />
                    </div>

                    <div>
                      <div className="flex items-center justify-between mb-1">
                        <label
                          htmlFor="npm-vision"
                          className="block text-xs font-medium text-[#A3A3A3]"
                        >
                          2. Outcome Visioning (Wild Success)
                        </label>
                        <VoiceMicButton
                          label="Dictate vision"
                          onTranscript={(spoken) =>
                            onUpdateProject(selectedProject.id, {
                              naturalPlan: {
                                vision: appendDictatedText(
                                  selectedProject.naturalPlan.vision,
                                  spoken
                                ),
                              },
                            })
                          }
                          onError={(msg) => setVoiceError(msg)}
                        />
                      </div>
                      <input
                        id="npm-vision"
                        type="text"
                        value={selectedProject.naturalPlan.vision}
                        onChange={(e) =>
                          onUpdateProject(selectedProject.id, {
                            naturalPlan: { vision: e.target.value },
                          })
                        }
                        placeholder="What does wild success look, sound, and feel like?"
                        className="w-full min-h-[42px] px-3.5 py-2 rounded-xl bg-[#000000] border border-[#262626] text-sm text-[#F5F5F5]"
                      />
                    </div>

                    <div>
                      <div className="flex items-center justify-between mb-1">
                        <label
                          htmlFor="npm-brainstorm"
                          className="block text-xs font-medium text-[#A3A3A3]"
                        >
                          3. Brainstorming (Ideas without judgment)
                        </label>
                        <VoiceMicButton
                          label="Dictate brainstorming ideas"
                          onTranscript={(spoken) =>
                            onUpdateProject(selectedProject.id, {
                              naturalPlan: {
                                brainstorm: appendDictatedText(
                                  selectedProject.naturalPlan.brainstorm,
                                  spoken,
                                  'newline'
                                ),
                              },
                            })
                          }
                          onError={(msg) => setVoiceError(msg)}
                        />
                      </div>
                      <textarea
                        id="npm-brainstorm"
                        rows={2}
                        value={selectedProject.naturalPlan.brainstorm}
                        onChange={(e) =>
                          onUpdateProject(selectedProject.id, {
                            naturalPlan: { brainstorm: e.target.value },
                          })
                        }
                        placeholder="Dump ideas, questions, dependencies, people..."
                        className="w-full px-3.5 py-2 rounded-xl bg-[#000000] border border-[#262626] text-sm text-[#F5F5F5]"
                      />
                    </div>

                    <div>
                      <div className="flex items-center justify-between mb-1">
                        <label
                          htmlFor="npm-organize"
                          className="block text-xs font-medium text-[#A3A3A3]"
                        >
                          4. Organizing (Sequence, milestones, components)
                        </label>
                        <VoiceMicButton
                          label="Dictate organizing plan"
                          onTranscript={(spoken) =>
                            onUpdateProject(selectedProject.id, {
                              naturalPlan: {
                                organize: appendDictatedText(
                                  selectedProject.naturalPlan.organize,
                                  spoken,
                                  'newline'
                                ),
                              },
                            })
                          }
                          onError={(msg) => setVoiceError(msg)}
                        />
                      </div>
                      <textarea
                        id="npm-organize"
                        rows={2}
                        value={selectedProject.naturalPlan.organize}
                        onChange={(e) =>
                          onUpdateProject(selectedProject.id, {
                            naturalPlan: { organize: e.target.value },
                          })
                        }
                        placeholder="Order of phases or components..."
                        className="w-full px-3.5 py-2 rounded-xl bg-[#000000] border border-[#262626] text-sm text-[#F5F5F5]"
                      />
                    </div>

                    <div>
                      <div className="flex items-center justify-between mb-1">
                        <label
                          htmlFor="npm-next"
                          className="block text-xs font-medium text-[#A3A3A3]"
                        >
                          5. Next Actions Summary
                        </label>
                        <VoiceMicButton
                          label="Dictate next actions summary"
                          onTranscript={(spoken) =>
                            onUpdateProject(selectedProject.id, {
                              naturalPlan: {
                                nextActionsDraft: appendDictatedText(
                                  selectedProject.naturalPlan.nextActionsDraft,
                                  spoken
                                ),
                              },
                            })
                          }
                          onError={(msg) => setVoiceError(msg)}
                        />
                      </div>
                      <input
                        id="npm-next"
                        type="text"
                        value={selectedProject.naturalPlan.nextActionsDraft}
                        onChange={(e) =>
                          onUpdateProject(selectedProject.id, {
                            naturalPlan: { nextActionsDraft: e.target.value },
                          })
                        }
                        placeholder="Key immediate actions to move moving parts forward"
                        className="w-full min-h-[42px] px-3.5 py-2 rounded-xl bg-[#000000] border border-[#262626] text-sm text-[#F5F5F5]"
                      />
                    </div>
                  </div>
                )}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
