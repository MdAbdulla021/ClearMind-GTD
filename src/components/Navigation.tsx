import {
  CalendarCheck,
  FolderKanban,
  Inbox,
  Layers,
  ListChecks,
  Lock,
  Mic,
  Plus,
} from 'lucide-react';
import type { MoreSectionId, TabId } from '../types/gtd';
import { PWAInstallButton } from './PWAInstallButton';

interface NavigationProps {
  activeTab: TabId;
  activeMoreSection?: MoreSectionId;
  onSelectTab: (tab: TabId) => void;
  onOpenCapture: () => void;
  onOpenVoiceCapture: () => void;
  onOpenProcess: () => void;
  onSelectMoreSection: (section: MoreSectionId) => void;
  inboxCount: number;
  missingActionProjectsCount: number;
  waitingCount: number;
  lockEnabled?: boolean;
  onLockNow?: () => void;
}

const NAV_ITEMS: Array<{
  id: TabId;
  label: string;
  icon: typeof CalendarCheck;
}> = [
  { id: 'today', label: 'Today', icon: CalendarCheck },
  { id: 'inbox', label: 'Inbox', icon: Inbox },
  { id: 'next', label: 'Next', icon: ListChecks },
  { id: 'projects', label: 'Projects', icon: FolderKanban },
  { id: 'more', label: 'More', icon: Layers },
];

export function DesktopSidebar({
  activeTab,
  activeMoreSection,
  onSelectTab,
  onOpenCapture,
  onOpenVoiceCapture,
  onOpenProcess,
  onSelectMoreSection,
  inboxCount,
  missingActionProjectsCount,
  waitingCount,
  lockEnabled,
  onLockNow,
}: NavigationProps) {
  return (
    <aside className="hidden md:flex md:w-64 md:flex-col md:fixed md:inset-y-0 bg-[#0D0D0D] border-r border-[#262626]">
      <div className="flex items-center justify-between px-5 py-3 border-b border-[#262626]">
        <div className="flex items-center gap-2.5 min-w-0">
          <img
            src="/favicon.ico"
            alt="ClearMind GTD"
            className="w-6 h-6 rounded-lg object-cover shrink-0 border border-[#262626]"
          />
          <span className="text-base font-semibold tracking-tight text-[#F5F5F5] whitespace-nowrap">
            ClearMind GTD
          </span>
        </div>
        {lockEnabled && onLockNow && (
          <button
            type="button"
            onClick={onLockNow}
            aria-label="Lock workspace"
            title="Lock workspace"
            className="min-w-[34px] min-h-[34px] rounded-lg bg-[#181818] border border-[#262626] text-[#A3A3A3] hover:text-[#F5F5F5] hover:border-[#38BDF8] hover:bg-[#38BDF8]/10 flex items-center justify-center transition-colors"
          >
            <Lock className="w-4 h-4" aria-hidden="true" />
          </button>
        )}
      </div>

      <div className="px-3.5 pt-2.5 pb-1.5 space-y-1.5">
        <button
          type="button"
          onClick={onOpenCapture}
          className="w-full min-h-[38px] px-3.5 py-1.5 rounded-xl bg-[#181818] border border-[#262626] text-[#F5F5F5] font-medium text-sm flex items-center justify-between hover:border-[#38BDF8] hover:bg-[#38BDF8]/10 transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#38BDF8]"
        >
          <span className="flex items-center gap-2 whitespace-nowrap">
            <Plus className="w-4 h-4 text-[#E5E5E5] stroke-[2.5]" aria-hidden="true" />
            Quick Capture
          </span>
          <kbd className="font-mono text-xs px-1.5 py-0.5 rounded bg-[#000000] border border-[#262626] text-[#A3A3A3]">
            N
          </kbd>
        </button>

        <button
          type="button"
          onClick={onOpenVoiceCapture}
          className="w-full min-h-[34px] px-3.5 py-1 rounded-xl bg-[#000000] border border-[#262626] text-[#A3A3A3] hover:text-[#F5F5F5] font-medium text-xs flex items-center justify-between hover:border-[#38BDF8] hover:bg-[#38BDF8]/10 transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#38BDF8]"
        >
          <span className="flex items-center gap-2 whitespace-nowrap">
            <Mic className="w-3.5 h-3.5 text-[#E5E5E5]" aria-hidden="true" />
            Voice Capture
          </span>
          <kbd className="font-mono text-[11px] px-1.5 py-0.5 rounded bg-[#0D0D0D] border border-[#262626] text-[#A3A3A3]">
            V
          </kbd>
        </button>
      </div>

      <nav aria-label="Primary navigation" className="flex-1 px-3 py-1 space-y-0.5 overflow-y-auto">
        {NAV_ITEMS.map((item) => {
          const Icon = item.icon;
          const isActive = activeTab === item.id;
          const badgeCount =
            item.id === 'inbox'
              ? inboxCount
              : item.id === 'projects'
              ? missingActionProjectsCount
              : item.id === 'more'
              ? waitingCount
              : 0;

          return (
            <button
              key={item.id}
              type="button"
              onClick={() => onSelectTab(item.id)}
              aria-current={isActive ? 'page' : undefined}
              className={`w-full min-h-[36px] px-3.5 py-1.5 rounded-xl border flex items-center justify-between text-sm font-medium transition-colors whitespace-nowrap focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#38BDF8] ${
                isActive
                  ? 'bg-[#38BDF8]/15 border-[#38BDF8] text-[#F5F5F5]'
                  : 'border-transparent text-[#A3A3A3] hover:text-[#F5F5F5] hover:border-[#38BDF8] hover:bg-[#38BDF8]/10'
              }`}
            >
              <span className="flex items-center gap-3">
                <Icon
                  className={`w-4 h-4 ${
                    isActive ? 'text-[#38BDF8]' : 'text-[#A3A3A3]'
                  }`}
                  aria-hidden="true"
                />
                <span>{item.label}</span>
              </span>
              {item.id === 'inbox' && inboxCount > 0 && (
                <span className="font-mono text-xs tabular-nums text-[#E5E5E5]">
                  {inboxCount}
                </span>
              )}
              {item.id === 'projects' && missingActionProjectsCount > 0 && (
                <span
                  className="font-mono text-xs tabular-nums text-[#FBBF24]"
                  title="Projects missing a Next Action"
                >
                  {missingActionProjectsCount}
                </span>
              )}
              {item.id === 'more' && badgeCount > 0 && (
                <span className="font-mono text-xs tabular-nums text-[#A3A3A3]">
                  {badgeCount}
                </span>
              )}
            </button>
          );
        })}

        <div className="pt-2 mt-1.5 border-t border-[#262626]">
          <p className="px-3.5 pb-1 text-[10px] font-medium uppercase tracking-wider text-[#A3A3A3]/80">
            GTD Tools
          </p>
          <div className="space-y-0.5">
            {(
              [
                ['waiting', 'Waiting For'],
                ['someday', 'Someday / Maybe'],
                ['tickler', '43-Folder Tickler'],
                ['reference', 'Reference (A–Z)'],
                ['checklists', 'Checklists'],
                ['review', 'Weekly Review'],
                ['horizons', 'Six Horizons'],
                ['settings', 'Backup, Sync & Privacy'],
              ] as Array<[MoreSectionId, string]>
            ).map(([section, label]) => {
              const isToolActive =
                activeTab === 'more' && activeMoreSection === section;
              return (
                <button
                  key={section}
                  type="button"
                  onClick={() => onSelectMoreSection(section)}
                  aria-current={isToolActive ? 'page' : undefined}
                  className={`w-full min-h-[28px] px-3.5 py-1 rounded-lg border text-left text-xs font-medium transition-colors whitespace-nowrap ${
                    isToolActive
                      ? 'bg-[#38BDF8]/15 border-[#38BDF8] text-[#38BDF8]'
                      : 'border-transparent text-[#A3A3A3] hover:text-[#F5F5F5] hover:border-[#38BDF8] hover:bg-[#38BDF8]/10'
                  }`}
                >
                  {label}
                </button>
              );
            })}
          </div>
        </div>
      </nav>

      <div className="p-2.5 border-t border-[#262626] space-y-1.5">
        <PWAInstallButton variant="compact" />
        {inboxCount > 0 && (
          <button
            type="button"
            onClick={onOpenProcess}
            className="w-full min-h-[38px] px-3 py-1.5 rounded-xl bg-[#181818] border border-[#262626] text-xs font-medium text-[#F5F5F5] flex items-center justify-between hover:border-[#38BDF8] hover:bg-[#38BDF8]/10 transition-colors"
          >
            <span className="whitespace-nowrap">Process Inbox ({inboxCount})</span>
            <kbd className="font-mono text-[11px] text-[#A3A3A3]">P</kbd>
          </button>
        )}
        <p className="text-[11px] text-[#A3A3A3] px-1">
          Press <span className="font-mono text-[#F5F5F5]">N</span> capture,{' '}
          <span className="font-mono text-[#F5F5F5]">V</span> voice,{' '}
          <span className="font-mono text-[#F5F5F5]">P</span> process
        </p>
      </div>
    </aside>
  );
}

export function MobileBottomNav({
  activeTab,
  onSelectTab,
  inboxCount,
  missingActionProjectsCount,
}: Pick<
  NavigationProps,
  'activeTab' | 'onSelectTab' | 'inboxCount' | 'missingActionProjectsCount'
>) {
  return (
    <nav
      aria-label="Mobile navigation"
      className="md:hidden fixed bottom-0 left-0 right-0 z-40 bg-[#0D0D0D]/95 backdrop-blur-md border-t border-[#262626]"
    >
      <div className="grid grid-cols-5 h-16 px-1 py-1 gap-1">
        {NAV_ITEMS.map((item) => {
          const Icon = item.icon;
          const isActive = activeTab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => onSelectTab(item.id)}
              aria-current={isActive ? 'page' : undefined}
              className={`relative min-h-[44px] rounded-xl border flex flex-col items-center justify-center gap-1 transition-colors focus-visible:outline-2 focus-visible:outline-inset focus-visible:outline-[#38BDF8] ${
                isActive
                  ? 'bg-[#38BDF8]/15 border-[#38BDF8]'
                  : 'border-transparent hover:border-[#38BDF8] hover:bg-[#38BDF8]/10'
              }`}
            >
              <div className="relative">
                <Icon
                  className={`w-5 h-5 ${
                    isActive ? 'text-[#38BDF8]' : 'text-[#A3A3A3]'
                  }`}
                  aria-hidden="true"
                />
                {item.id === 'inbox' && inboxCount > 0 && (
                  <span className="absolute -top-1.5 -right-2.5 font-mono text-[10px] font-semibold tabular-nums text-[#E5E5E5]">
                    {inboxCount}
                  </span>
                )}
                {item.id === 'projects' && missingActionProjectsCount > 0 && (
                  <span className="absolute -top-1.5 -right-2.5 font-mono text-[10px] font-semibold tabular-nums text-[#FBBF24]">
                    !
                  </span>
                )}
              </div>
              <span
                className={`text-[11px] font-medium whitespace-nowrap ${
                  isActive ? 'text-[#38BDF8]' : 'text-[#A3A3A3]'
                }`}
              >
                {item.label}
              </span>
            </button>
          );
        })}
      </div>
    </nav>
  );
}

export function FloatingCaptureButton({
  onClick,
  onVoiceClick,
}: {
  onClick: () => void;
  onVoiceClick?: () => void;
}) {
  return (
    <div className="fixed bottom-20 right-4 md:bottom-7 md:right-7 z-30 flex items-center gap-2.5">
      {onVoiceClick && (
        <button
          type="button"
          onClick={onVoiceClick}
          aria-label="Quick Voice Capture"
          title="Quick Voice Capture (V)"
          className="min-h-[48px] min-w-[48px] px-3.5 py-3 rounded-2xl bg-[#0D0D0D] border border-[#262626] text-[#F5F5F5] shadow-lg shadow-black/50 hover:border-[#38BDF8] hover:bg-[#38BDF8]/10 active:scale-[0.98] transition-all flex items-center justify-center focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#38BDF8]"
        >
          <Mic className="w-4 h-4 text-[#E5E5E5]" aria-hidden="true" />
        </button>
      )}
      <button
        type="button"
        onClick={onClick}
        aria-label="Quick Capture thought"
        className="min-h-[48px] px-4 py-3 rounded-2xl bg-[#38BDF8] text-[#000000] font-semibold text-sm flex items-center gap-2 shadow-lg shadow-black/40 hover:bg-[#56CCF9] active:scale-[0.98] transition-all whitespace-nowrap focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#38BDF8]"
      >
        <Plus className="w-4 h-4 stroke-[2.5]" aria-hidden="true" />
        <span>Capture</span>
      </button>
    </div>
  );
}
