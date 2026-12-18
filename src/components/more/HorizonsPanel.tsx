import { useState } from 'react';
import { Plus, Trash2 } from 'lucide-react';
import type { HorizonsData, NextAction, Project } from '../../types/gtd';
import { useActionFeedback } from '../../hooks/useActionFeedback';
import { appendDictatedText } from '../../utils/voiceLogic';
import { VoiceMicButton } from '../VoiceControls';

interface HorizonsPanelProps {
  horizons: HorizonsData;
  nextActions: NextAction[];
  projects: Project[];
  onAddArea: (name: string, standard: string) => void;
  onDeleteArea: (id: string) => void;
  onAddGoal: (title: string, timeframe: string, areaId?: string) => void;
  onDeleteGoal: (id: string) => void;
  onUpdateText: (patch: { vision40k?: string; purpose50k?: string }) => void;
  onJumpToNext: () => void;
  onJumpToProjects: () => void;
}

export function HorizonsPanel({
  horizons,
  nextActions,
  projects,
  onAddArea,
  onDeleteArea,
  onAddGoal,
  onDeleteGoal,
  onUpdateText,
  onJumpToNext,
  onJumpToProjects,
}: HorizonsPanelProps) {
  const [areaName, setAreaName] = useState('');
  const [areaStd, setAreaStd] = useState('');
  const [goalTitle, setGoalTitle] = useState('');
  const [goalTime, setGoalTime] = useState('Q3 2027');
  const [goalAreaId, setGoalAreaId] = useState('');
  const { isDeleting, triggerDelete } = useActionFeedback();

  const openActionsCount = nextActions.filter((a) => !a.completed).length;
  const activeProjectsCount = projects.filter((p) => p.status === 'active').length;

  const handleAddArea = (e: React.FormEvent) => {
    e.preventDefault();
    if (!areaName.trim()) return;
    onAddArea(areaName, areaStd);
    setAreaName('');
    setAreaStd('');
  };

  const handleAddGoal = (e: React.FormEvent) => {
    e.preventDefault();
    if (!goalTitle.trim()) return;
    onAddGoal(goalTitle, goalTime, goalAreaId || undefined);
    setGoalTitle('');
  };

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-xl font-semibold text-[#F5F5F5]">
          Six Horizons of Focus
        </h2>
        <p className="text-xs text-[#A3A3A3] mt-0.5">
          Align daily Runway actions up through 50,000 ft Purpose & Principles.
        </p>
      </div>

      {/* Runway & 10,000 ft Live Links */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <button
          type="button"
          onClick={onJumpToNext}
          className="p-4 rounded-2xl bg-[#0D0D0D] border border-[#262626] hover:border-[#38BDF8] hover:bg-[#38BDF8]/10 text-left transition-colors"
        >
          <p className="text-xs font-medium text-[#E5E5E5]">
            Runway · Current Actions
          </p>
          <p className="text-2xl font-semibold font-mono tabular-nums text-[#F5F5F5] mt-1">
            {openActionsCount}
          </p>
          <p className="text-xs text-[#A3A3A3] mt-1">
            Open Next Actions across your contexts
          </p>
        </button>

        <button
          type="button"
          onClick={onJumpToProjects}
          className="p-4 rounded-2xl bg-[#0D0D0D] border border-[#262626] hover:border-[#38BDF8] hover:bg-[#38BDF8]/10 text-left transition-colors"
        >
          <p className="text-xs font-medium text-[#A78BFA]">
            10,000 ft · Current Projects
          </p>
          <p className="text-2xl font-semibold font-mono tabular-nums text-[#F5F5F5] mt-1">
            {activeProjectsCount}
          </p>
          <p className="text-xs text-[#A3A3A3] mt-1">
            Active multi-step outcomes
          </p>
        </button>
      </div>

      {/* 20,000 ft: Areas of Responsibility */}
      <section className="p-4 rounded-2xl bg-[#0D0D0D] border border-[#262626] space-y-4">
        <div>
          <h3 className="text-sm font-semibold text-[#F5F5F5]">
            20,000 ft · Areas of Focus & Responsibility
          </h3>
          <p className="text-xs text-[#A3A3A3] mt-0.5">
            Ongoing spheres of work and life where you maintain standards.
          </p>
        </div>

        <div className="divide-y divide-[#262626] rounded-xl bg-[#000000] border border-[#262626] overflow-hidden">
          {horizons.areas20k.length === 0 ? (
            <p className="p-3.5 text-xs text-[#A3A3A3]">
              No areas defined yet.
            </p>
          ) : (
            horizons.areas20k.map((area) => {
              const deleting = isDeleting(area.id);
              return (
                <div
                  key={area.id}
                  className={`px-3.5 py-2.5 flex items-center justify-between gap-3 ring-1 ring-inset transition-all duration-250 ease-out ${
                    deleting
                      ? 'bg-[#DC2626]/15 ring-[#DC2626]/70 opacity-0 -translate-x-4 scale-[0.97] pointer-events-none'
                      : 'ring-transparent hover:ring-[#38BDF8] hover:bg-[#38BDF8]/10 has-[[data-action-hover]:hover]:ring-transparent has-[[data-action-hover]:hover]:bg-transparent'
                  }`}
                >
                  <div className="min-w-0">
                    <p className="text-sm font-medium text-[#F5F5F5]">
                      {area.name}
                    </p>
                    {area.standard && (
                      <p className="text-xs text-[#A3A3A3] mt-0.5">
                        {area.standard}
                      </p>
                    )}
                  </div>
                  <button
                    type="button"
                    onClick={() => triggerDelete(area.id, () => onDeleteArea(area.id))}
                    data-action-hover="trash"
                    aria-label={`Delete area ${area.name}`}
                    className={`min-h-[36px] min-w-[36px] rounded-lg border flex items-center justify-center transition-colors ${
                      deleting
                        ? 'bg-[#DC2626] border-[#F87171] text-[#FFFFFF] animate-trash-shake'
                        : 'border-transparent text-[#A3A3A3] hover:text-[#FFFFFF] hover:border-[#F87171] hover:bg-[#DC2626]'
                    }`}
                  >
                    <Trash2 className="w-4 h-4" aria-hidden="true" />
                  </button>
                </div>
              );
            })
          )}
        </div>

        <form onSubmit={handleAddArea} className="grid grid-cols-1 sm:grid-cols-5 gap-2">
          <input
            type="text"
            value={areaName}
            onChange={(e) => setAreaName(e.target.value)}
            placeholder="Area name (e.g., Health & Fitness)"
            aria-label="New area of responsibility"
            className="sm:col-span-2 min-h-[42px] px-3 py-2 rounded-xl bg-[#000000] border border-[#262626] text-xs text-[#F5F5F5]"
          />
          <input
            type="text"
            value={areaStd}
            onChange={(e) => setAreaStd(e.target.value)}
            placeholder="Standard to maintain"
            aria-label="Area standard"
            className="sm:col-span-2 min-h-[42px] px-3 py-2 rounded-xl bg-[#000000] border border-[#262626] text-xs text-[#F5F5F5]"
          />
          <button
            type="submit"
            className="min-h-[42px] px-3 py-2 rounded-xl bg-[#181818] border border-[#262626] text-xs font-medium text-[#F5F5F5] hover:border-[#38BDF8] hover:bg-[#38BDF8]/10 transition-colors inline-flex items-center justify-center gap-1"
          >
            <Plus className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Add Area</span>
          </button>
        </form>
      </section>

      {/* 30,000 ft: 1-2 Year Goals */}
      <section className="p-4 rounded-2xl bg-[#0D0D0D] border border-[#262626] space-y-4">
        <div>
          <h3 className="text-sm font-semibold text-[#F5F5F5]">
            30,000 ft · 1–2 Year Goals
          </h3>
          <p className="text-xs text-[#A3A3A3] mt-0.5">
            What you want to achieve across your Areas of Focus over the next 12–24 months.
          </p>
        </div>

        <div className="divide-y divide-[#262626] rounded-xl bg-[#000000] border border-[#262626] overflow-hidden">
          {horizons.goals30k.length === 0 ? (
            <p className="p-3.5 text-xs text-[#A3A3A3]">
              No 1–2 year goals added yet.
            </p>
          ) : (
            horizons.goals30k.map((goal) => {
              const area = horizons.areas20k.find((a) => a.id === goal.areaId);
              const deleting = isDeleting(goal.id);
              return (
                <div
                  key={goal.id}
                  className={`px-3.5 py-2.5 flex items-center justify-between gap-3 ring-1 ring-inset transition-all duration-250 ease-out ${
                    deleting
                      ? 'bg-[#DC2626]/15 ring-[#DC2626]/70 opacity-0 -translate-x-4 scale-[0.97] pointer-events-none'
                      : 'ring-transparent hover:ring-[#38BDF8] hover:bg-[#38BDF8]/10 has-[[data-action-hover]:hover]:ring-transparent has-[[data-action-hover]:hover]:bg-transparent'
                  }`}
                >
                  <div className="min-w-0">
                    <p className="text-sm font-medium text-[#F5F5F5]">
                      {goal.title}
                    </p>
                    <p className="text-xs text-[#A3A3A3] mt-0.5">
                      <span className="font-mono text-[#34D399]">
                        {goal.timeframe}
                      </span>
                      {area && (
                        <>
                          <span aria-hidden="true"> · </span>
                          <span>{area.name}</span>
                        </>
                      )}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => triggerDelete(goal.id, () => onDeleteGoal(goal.id))}
                    data-action-hover="trash"
                    aria-label={`Delete goal ${goal.title}`}
                    className={`min-h-[36px] min-w-[36px] rounded-lg border flex items-center justify-center transition-colors ${
                      deleting
                        ? 'bg-[#DC2626] border-[#F87171] text-[#FFFFFF] animate-trash-shake'
                        : 'border-transparent text-[#A3A3A3] hover:text-[#FFFFFF] hover:border-[#F87171] hover:bg-[#DC2626]'
                    }`}
                  >
                    <Trash2 className="w-4 h-4" aria-hidden="true" />
                  </button>
                </div>
              );
            })
          )}
        </div>

        <form onSubmit={handleAddGoal} className="grid grid-cols-1 sm:grid-cols-6 gap-2">
          <input
            type="text"
            value={goalTitle}
            onChange={(e) => setGoalTitle(e.target.value)}
            placeholder="1–2 year goal..."
            aria-label="New 1-2 year goal"
            className="sm:col-span-3 min-h-[42px] px-3 py-2 rounded-xl bg-[#000000] border border-[#262626] text-xs text-[#F5F5F5]"
          />
          <input
            type="text"
            value={goalTime}
            onChange={(e) => setGoalTime(e.target.value)}
            placeholder="Target (e.g., Q4 2027)"
            aria-label="Goal target timeframe"
            className="min-h-[42px] px-3 py-2 rounded-xl bg-[#000000] border border-[#262626] text-xs text-[#F5F5F5]"
          />
          <select
            value={goalAreaId}
            onChange={(e) => setGoalAreaId(e.target.value)}
            aria-label="Link goal to area"
            className="min-h-[42px] px-2.5 py-2 rounded-xl bg-[#000000] border border-[#262626] text-xs text-[#F5F5F5]"
          >
            <option value="">Area (optional)</option>
            {horizons.areas20k.map((a) => (
              <option key={a.id} value={a.id}>
                {a.name}
              </option>
            ))}
          </select>
          <button
            type="submit"
            className="min-h-[42px] px-3 py-2 rounded-xl bg-[#181818] border border-[#262626] text-xs font-medium text-[#F5F5F5] hover:border-[#38BDF8] hover:bg-[#38BDF8]/10 transition-colors inline-flex items-center justify-center gap-1"
          >
            <Plus className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Add Goal</span>
          </button>
        </form>
      </section>

      {/* 40,000 ft & 50,000+ ft */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <section className="p-4 rounded-2xl bg-[#0D0D0D] border border-[#262626] space-y-2">
          <div className="flex items-center justify-between gap-2">
            <label
              htmlFor="h-vision40k"
              className="block text-sm font-semibold text-[#F5F5F5]"
            >
              40,000 ft · 3–5 Year Vision
            </label>
            <VoiceMicButton
              label="Dictate 3-5 year vision"
              onTranscript={(spoken) =>
                onUpdateText({
                  vision40k: appendDictatedText(
                    horizons.vision40k,
                    spoken,
                    'newline'
                  ),
                })
              }
            />
          </div>
          <p className="text-xs text-[#A3A3A3]">
            Long-term picture of career, lifestyle, and creative direction.
          </p>
          <textarea
            id="h-vision40k"
            rows={4}
            value={horizons.vision40k}
            onChange={(e) => onUpdateText({ vision40k: e.target.value })}
            placeholder="Describe what life and work look like 3–5 years from now..."
            className="w-full px-3.5 py-2.5 rounded-xl bg-[#000000] border border-[#262626] text-sm text-[#F5F5F5] focus:outline-none focus:border-[#E5E5E5]"
          />
        </section>

        <section className="p-4 rounded-2xl bg-[#0D0D0D] border border-[#262626] space-y-2">
          <div className="flex items-center justify-between gap-2">
            <label
              htmlFor="h-purpose50k"
              className="block text-sm font-semibold text-[#F5F5F5]"
            >
              50,000+ ft · Life Purpose &amp; Principles
            </label>
            <VoiceMicButton
              label="Dictate life purpose"
              onTranscript={(spoken) =>
                onUpdateText({
                  purpose50k: appendDictatedText(
                    horizons.purpose50k,
                    spoken,
                    'newline'
                  ),
                })
              }
            />
          </div>
          <p className="text-xs text-[#A3A3A3]">
            Why you exist and the core values guiding every commitment.
          </p>
          <textarea
            id="h-purpose50k"
            rows={4}
            value={horizons.purpose50k}
            onChange={(e) => onUpdateText({ purpose50k: e.target.value })}
            placeholder="Your core purpose and non-negotiable principles..."
            className="w-full px-3.5 py-2.5 rounded-xl bg-[#000000] border border-[#262626] text-sm text-[#F5F5F5] focus:outline-none focus:border-[#A78BFA]"
          />
        </section>
      </div>
    </div>
  );
}
