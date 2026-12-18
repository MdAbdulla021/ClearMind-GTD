import { useEffect, useMemo, useRef, useState } from 'react';
import {
  BookOpen,
  Calendar,
  CheckCircle2,
  FolderKanban,
  Hourglass,
  Inbox,
  MapPin,
  Navigation,
  Phone,
  Search,
  Sparkles,
  X,
} from 'lucide-react';
import type { GtdStore, MoreSectionId, TabId } from '../types/gtd';
import {
  buildGoogleMapsDirectionsUrl,
  buildTelHref,
} from '../utils/googleLinks';
import {
  searchWorkspace,
  type CommandSearchResult,
} from '../utils/hookEngine';

interface CommandSearchOverlayProps {
  open: boolean;
  store: GtdStore;
  frequentPlaces: string[];
  onClose: () => void;
  onNavigate: (
    tab: TabId,
    moreSection?: MoreSectionId,
    projectId?: string
  ) => void;
  onQuickCapture: (prefillText?: string) => void;
}

function getResultIcon(type: CommandSearchResult['type']) {
  switch (type) {
    case 'inbox':
      return Inbox;
    case 'next-action':
      return CheckCircle2;
    case 'project':
      return FolderKanban;
    case 'waiting':
      return Hourglass;
    case 'reference':
      return BookOpen;
    case 'calendar':
      return Calendar;
    case 'place':
      return MapPin;
    default:
      return Sparkles;
  }
}

export function CommandSearchOverlay({
  open,
  store,
  frequentPlaces,
  onClose,
  onNavigate,
  onQuickCapture,
}: CommandSearchOverlayProps) {
  const [query, setQuery] = useState('');
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!open) {
      setQuery('');
      return;
    }
    const timer = window.setTimeout(() => {
      inputRef.current?.focus();
    }, 20);
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown, true);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener('keydown', onKeyDown, true);
    };
  }, [open, onClose]);

  const results = useMemo(
    () => searchWorkspace(store, query, frequentPlaces),
    [store, query, frequentPlaces]
  );

  if (!open) return null;

  const quickHints = [
    '@Errands',
    '@Calls',
    '@At Computer',
    ...frequentPlaces.slice(0, 4),
  ];

  const handleSelectResult = (res: CommandSearchResult) => {
    onNavigate(res.targetTab, res.targetMoreSection, res.projectId);
    onClose();
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Universal workspace search"
      className="fixed inset-0 z-50 flex items-end md:items-start justify-center bg-black/75 backdrop-blur-sm p-0 md:pt-20 md:p-4"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full md:max-w-2xl bg-[#0D0D0D] border-t md:border border-[#262626] rounded-t-3xl md:rounded-2xl shadow-2xl overflow-hidden max-h-[88vh] flex flex-col">
        {/* Mobile thumb sheet handle */}
        <div className="md:hidden pt-3 pb-1 flex justify-center">
          <span className="w-10 h-1.5 rounded-full bg-[#262626]" />
        </div>

        {/* Search Input Header */}
        <div className="px-4 py-3 border-b border-[#262626] flex items-center gap-2.5">
          <Search className="w-4 h-4 text-[#38BDF8] shrink-0" aria-hidden="true" />
          <input
            ref={inputRef}
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search tasks, projects, @contexts, reference, or places..."
            aria-label="Search tasks, projects, @contexts, reference, or places"
            className="flex-1 bg-transparent text-sm text-[#F5F5F5] placeholder-[#A3A3A3]/70 focus:outline-none min-h-[40px]"
          />
          {query && (
            <button
              type="button"
              onClick={() => setQuery('')}
              aria-label="Clear search"
              className="min-h-[36px] px-2 rounded-lg text-xs text-[#A3A3A3] hover:text-[#F5F5F5] hover:bg-[#141414]"
            >
              Clear
            </button>
          )}
          <button
            type="button"
            onClick={onClose}
            aria-label="Close search"
            className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-xl text-[#A3A3A3] hover:text-[#F5F5F5] hover:bg-[#141414]"
          >
            <X className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>

        {/* Body */}
        <div className="overflow-y-auto p-4 space-y-4">
          {!query.trim() ? (
            <div className="space-y-4">
              <div>
                <p className="text-[11px] font-medium text-[#A3A3A3] mb-2">
                  1-tap Filters & Frequent @Errands Places
                </p>
                <div className="flex flex-wrap gap-2">
                  {quickHints.map((hint) => (
                    <button
                      key={hint}
                      type="button"
                      onClick={() => setQuery(hint)}
                      className="min-h-[36px] px-3 py-1.5 rounded-full bg-[#141414] border border-[#262626] text-xs font-medium text-[#E5E5E5] hover:border-[#38BDF8] hover:bg-[#38BDF8]/10 transition-colors whitespace-nowrap shrink-0"
                    >
                      {hint}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <p className="text-[11px] font-medium text-[#A3A3A3] mb-2">
                  Jump Anywhere
                </p>
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                  {[
                    { label: 'Today Focus', tab: 'today' as TabId },
                    {
                      label: `Inbox (${store.inbox.length})`,
                      tab: 'inbox' as TabId,
                    },
                    {
                      label: `Next Actions (${
                        store.nextActions.filter((a) => !a.completed).length
                      })`,
                      tab: 'next' as TabId,
                    },
                    {
                      label: `Projects (${
                        store.projects.filter((p) => p.status === 'active').length
                      })`,
                      tab: 'projects' as TabId,
                    },
                    {
                      label: `Waiting For (${
                        store.waitingFor.filter((w) => !w.completed).length
                      })`,
                      tab: 'more' as TabId,
                      more: 'waiting' as MoreSectionId,
                    },
                    {
                      label: `Reference A–Z (${store.reference.length})`,
                      tab: 'more' as TabId,
                      more: 'reference' as MoreSectionId,
                    },
                  ].map((dest) => (
                    <button
                      key={dest.label}
                      type="button"
                      onClick={() => {
                        onNavigate(dest.tab, dest.more);
                        onClose();
                      }}
                      className="min-h-[44px] px-3 py-2 rounded-xl bg-[#141414] border border-[#262626] text-left text-xs font-medium text-[#F5F5F5] hover:border-[#38BDF8] hover:bg-[#38BDF8]/10 transition-colors truncate tabular-nums"
                    >
                      {dest.label}
                    </button>
                  ))}
                </div>
              </div>
            </div>
          ) : results.length === 0 ? (
            <div className="py-8 text-center space-y-3">
              <p className="text-sm text-[#A3A3A3]">
                No matches for “{query.trim()}”.
              </p>
              <button
                type="button"
                onClick={() => {
                  const text = query.trim();
                  onClose();
                  onQuickCapture(text);
                }}
                className="min-h-[44px] px-4 py-2 rounded-xl bg-[#E5E5E5] text-[#000000] text-xs font-semibold hover:bg-[#38BDF8]/15 hover:text-[#F5F5F5] hover:border-[#38BDF8] border border-transparent transition-colors inline-flex items-center gap-2 whitespace-nowrap"
              >
                <Inbox className="w-4 h-4" aria-hidden="true" />
                <span>Capture “{query.trim()}” to Inbox</span>
              </button>
            </div>
          ) : (
            <div className="space-y-1.5">
              {results.map((res) => {
                const Icon = getResultIcon(res.type);
                const telHref = buildTelHref(res.phoneNumber);
                return (
                  <div
                    key={res.id}
                    className="flex items-center gap-2 p-2.5 rounded-xl bg-[#141414] border border-[#262626] hover:border-[#38BDF8] transition-colors"
                  >
                    <button
                      type="button"
                      onClick={() => handleSelectResult(res)}
                      className="flex-1 min-w-0 flex items-center gap-3 text-left min-h-[40px]"
                    >
                      <span className="w-8 h-8 rounded-lg bg-[#000000] border border-[#262626] flex items-center justify-center shrink-0 text-[#38BDF8]">
                        <Icon className="w-4 h-4" aria-hidden="true" />
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="block text-sm font-medium text-[#F5F5F5] truncate">
                          {res.title}
                        </span>
                        <span className="block text-xs text-[#A3A3A3] truncate">
                          {res.subtitle}
                        </span>
                      </span>
                    </button>

                    {res.mapsQuery && (
                      <a
                        href={buildGoogleMapsDirectionsUrl(res.mapsQuery)}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="min-h-[36px] px-2.5 rounded-lg bg-[#000000] border border-[#262626] text-[11px] font-medium text-[#38BDF8] hover:border-[#38BDF8] inline-flex items-center gap-1 whitespace-nowrap shrink-0"
                      >
                        <Navigation className="w-3 h-3" aria-hidden="true" />
                        <span>Directions</span>
                      </a>
                    )}

                    {telHref && (
                      <a
                        href={telHref}
                        className="min-h-[36px] px-2.5 rounded-lg bg-[#000000] border border-[#262626] text-[11px] font-medium text-[#34D399] hover:border-[#38BDF8] inline-flex items-center gap-1 whitespace-nowrap shrink-0"
                      >
                        <Phone className="w-3 h-3" aria-hidden="true" />
                        <span>Call</span>
                      </a>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
