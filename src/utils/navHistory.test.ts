import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  INITIAL_NAV_SNAPSHOT,
  areNavSnapshotsEqual,
  buildBrowserNavState,
  canPopToTargetSnapshot,
  isClearMindHistoryState,
  pushNavSnapshot,
  type AppNavSnapshot,
} from './navHistory.ts';

describe('navHistory state transitions', () => {
  it('pushes distinct tab and sub-view snapshots and skips duplicates', () => {
    let stack: AppNavSnapshot[] = [INITIAL_NAV_SNAPSHOT];
    let index = 0;

    // Duplicate click on Today does not push
    const dup = pushNavSnapshot(stack, index, { ...INITIAL_NAV_SNAPSHOT });
    assert.equal(dup.pushed, false);
    assert.equal(dup.index, 0);

    // Navigate Today -> Inbox -> Projects -> Project Detail -> More -> Waiting
    const toInbox = pushNavSnapshot(stack, index, {
      ...INITIAL_NAV_SNAPSHOT,
      activeTab: 'inbox',
    });
    assert.equal(toInbox.pushed, true);
    stack = toInbox.stack;
    index = toInbox.index;

    const toProjects = pushNavSnapshot(stack, index, {
      ...stack[index],
      activeTab: 'projects',
      mobileProjectDetail: false,
    });
    stack = toProjects.stack;
    index = toProjects.index;

    const toProjDetail = pushNavSnapshot(stack, index, {
      ...stack[index],
      selectedProjectId: 'proj_1',
      mobileProjectDetail: true,
    });
    stack = toProjDetail.stack;
    index = toProjDetail.index;

    const toMoreHub = pushNavSnapshot(stack, index, {
      ...stack[index],
      activeTab: 'more',
      moreSection: 'hub',
    });
    stack = toMoreHub.stack;
    index = toMoreHub.index;

    const toWaiting = pushNavSnapshot(stack, index, {
      ...stack[index],
      moreSection: 'waiting',
    });
    stack = toWaiting.stack;
    index = toWaiting.index;

    assert.equal(stack.length, 6);
    assert.equal(index, 5);
    assert.equal(stack[index].moreSection, 'waiting');
    assert.equal(stack[index - 1].moreSection, 'hub');
    assert.equal(stack[index - 2].mobileProjectDetail, true);
    assert.equal(stack[index - 3].activeTab, 'projects');
    assert.equal(stack[index - 4].activeTab, 'inbox');
    assert.equal(stack[0].activeTab, 'today');
  });

  it('detects when closing a modal or sub-view can pop the previous entry cleanly', () => {
    const base: AppNavSnapshot = { ...INITIAL_NAV_SNAPSHOT, activeTab: 'inbox' };
    const withCapture: AppNavSnapshot = { ...base, captureOpen: true };
    const stack = [INITIAL_NAV_SNAPSHOT, base, withCapture];

    assert.equal(canPopToTargetSnapshot(stack, 2, base), true);
    assert.equal(
      canPopToTargetSnapshot(stack, 2, { ...INITIAL_NAV_SNAPSHOT, activeTab: 'next' }),
      false
    );
    assert.equal(canPopToTargetSnapshot(stack, 0, base), false);
  });

  it('truncates forward history when navigating from an earlier popped state', () => {
    const inbox: AppNavSnapshot = { ...INITIAL_NAV_SNAPSHOT, activeTab: 'inbox' };
    const next: AppNavSnapshot = { ...INITIAL_NAV_SNAPSHOT, activeTab: 'next' };
    const projects: AppNavSnapshot = { ...INITIAL_NAV_SNAPSHOT, activeTab: 'projects' };
    const stack = [INITIAL_NAV_SNAPSHOT, inbox, next];

    // User pressed back to index 1 (inbox), then clicked Projects
    const res = pushNavSnapshot(stack, 1, projects);
    assert.equal(res.pushed, true);
    assert.equal(res.index, 2);
    assert.equal(areNavSnapshotsEqual(res.stack[2], projects), true);
    assert.equal(res.stack.length, 3);
  });

  it('builds and validates ClearMind history state wrappers', () => {
    const state = buildBrowserNavState(3, INITIAL_NAV_SNAPSHOT);
    assert.equal(isClearMindHistoryState(state), true);
    assert.equal(isClearMindHistoryState(null), false);
    assert.equal(isClearMindHistoryState({ foo: 'bar' }), false);
  });
});
