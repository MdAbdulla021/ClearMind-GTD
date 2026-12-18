import type { MoreSectionId, TabId } from '../types/gtd';

export interface AppNavSnapshot {
  activeTab: TabId;
  moreSection: MoreSectionId;
  selectedProjectId: string | null;
  mobileProjectDetail: boolean;
  captureOpen: boolean;
  processOpen: boolean;
  mindSweepOpen: boolean;
}

export interface BrowserNavHistoryState {
  __clearmindNav: true;
  index: number;
  snapshot: AppNavSnapshot;
}

export const INITIAL_NAV_SNAPSHOT: AppNavSnapshot = {
  activeTab: 'today',
  moreSection: 'hub',
  selectedProjectId: null,
  mobileProjectDetail: false,
  captureOpen: false,
  processOpen: false,
  mindSweepOpen: false,
};

export function areNavSnapshotsEqual(
  a: AppNavSnapshot,
  b: AppNavSnapshot
): boolean {
  return (
    a.activeTab === b.activeTab &&
    a.moreSection === b.moreSection &&
    a.selectedProjectId === b.selectedProjectId &&
    a.mobileProjectDetail === b.mobileProjectDetail &&
    a.captureOpen === b.captureOpen &&
    a.processOpen === b.processOpen &&
    a.mindSweepOpen === b.mindSweepOpen
  );
}

export function isClearMindHistoryState(
  raw: unknown
): raw is BrowserNavHistoryState {
  if (!raw || typeof raw !== 'object') return false;
  const candidate = raw as Partial<BrowserNavHistoryState>;
  return (
    candidate.__clearmindNav === true &&
    typeof candidate.index === 'number' &&
    Boolean(candidate.snapshot) &&
    typeof candidate.snapshot === 'object'
  );
}

export function buildBrowserNavState(
  index: number,
  snapshot: AppNavSnapshot
): BrowserNavHistoryState {
  return {
    __clearmindNav: true,
    index,
    snapshot,
  };
}

/**
 * Computes whether a UI "close" or "back to parent" action matches the immediate
 * previous entry in our tracked stack, meaning `history.back()` can cleanly pop it
 * instead of pushing a duplicate forward entry.
 */
export function canPopToTargetSnapshot(
  stack: AppNavSnapshot[],
  currentIndex: number,
  target: AppNavSnapshot
): boolean {
  if (currentIndex <= 0 || currentIndex >= stack.length) return false;
  return areNavSnapshotsEqual(stack[currentIndex - 1], target);
}

export function pushNavSnapshot(
  stack: AppNavSnapshot[],
  currentIndex: number,
  next: AppNavSnapshot
): { stack: AppNavSnapshot[]; index: number; pushed: boolean } {
  const current = stack[currentIndex];
  if (current && areNavSnapshotsEqual(current, next)) {
    return { stack, index: currentIndex, pushed: false };
  }
  const truncated = stack.slice(0, currentIndex + 1);
  truncated.push(next);
  return {
    stack: truncated,
    index: truncated.length - 1,
    pushed: true,
  };
}
