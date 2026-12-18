import assert from 'node:assert/strict';
import test from 'node:test';
import { createEmptyGtdStore } from '../data/seedData.ts';
import {
  findRecentlyEndedCalendarMeeting,
  getEffectiveWeeklyReviewProgress,
  getEndowedWeeklyReviewChecks,
  parseWebShareParams,
  pickDailyDiscoveryItem,
  searchWorkspace,
  selectBestNextAction,
} from './hookEngine.ts';

test('getEndowedWeeklyReviewChecks pre-checks satisfied criteria automatically', () => {
  const store = createEmptyGtdStore();
  store.projects.push({
    id: 'p1',
    title: 'Ship PWA',
    outcome: 'Live release',
    supportNotes: '',
    status: 'active',
    naturalPlan: {
      purpose: '',
      vision: '',
      brainstorm: '',
      organize: '',
      nextActionsDraft: '',
    },
    createdAtISO: '2026-03-01',
  });
  store.nextActions.push({
    id: 'na1',
    title: 'Run build check',
    context: '@At Computer',
    timeMinutes: 15,
    energy: 'medium',
    priority: 'high',
    projectId: 'p1',
    completed: false,
    createdAtISO: '2026-03-01T10:00:00Z',
  });

  const checks = getEndowedWeeklyReviewChecks(store);
  assert.ok(checks.includes('wr_inbox'));
  assert.ok(checks.includes('wr_projects'));
});

test('findRecentlyEndedCalendarMeeting detects meetings ended within 3 hours', () => {
  const now = new Date(2026, 2, 15, 14, 30, 0); // 14:30 local
  const meeting = findRecentlyEndedCalendarMeeting(
    [
      {
        id: 'ev1',
        title: 'Product Sync',
        dateISO: '2026-03-15',
        timeLabel: '13:00 – 14:00',
        kind: 'appointment',
      },
      {
        id: 'ev2',
        title: 'Morning Standup',
        dateISO: '2026-03-15',
        timeLabel: '09:00 – 09:30',
        kind: 'appointment',
      },
    ],
    now,
    []
  );

  assert.equal(meeting?.id, 'ev1');

  const dismissed = findRecentlyEndedCalendarMeeting(
    [
      {
        id: 'ev1',
        title: 'Product Sync',
        dateISO: '2026-03-15',
        timeLabel: '13:00 – 14:00',
        kind: 'appointment',
      },
    ],
    now,
    ['ev1']
  );
  assert.equal(dismissed, null);
});

test('pickDailyDiscoveryItem surfaces stale Waiting For or Someday items', () => {
  const store = createEmptyGtdStore();
  store.waitingFor.push({
    id: 'wf1',
    title: 'Signed contract',
    person: 'Alex',
    delegatedAtISO: '2026-03-01',
    completed: false,
  });

  const discovery = pickDailyDiscoveryItem(store, '2026-03-15', 0);
  assert.equal(discovery?.kind, 'waiting');
  assert.ok(discovery?.title.includes('Alex'));
});

test('selectBestNextAction picks highest priority open action matching criteria', () => {
  const store = createEmptyGtdStore();
  store.nextActions.push(
    {
      id: 'low',
      title: 'Sort bookmarks',
      context: '@At Computer',
      timeMinutes: 30,
      energy: 'low',
      priority: 'low',
      completed: false,
      createdAtISO: '2026-03-01T10:00:00Z',
    },
    {
      id: 'high',
      title: 'Send tax receipt',
      context: '@At Computer',
      timeMinutes: 5,
      energy: 'low',
      priority: 'high',
      completed: false,
      createdAtISO: '2026-03-01T11:00:00Z',
    }
  );

  const best = selectBestNextAction(store.nextActions, {
    context: '@At Computer',
    maxTime: 15,
    energy: 'medium',
  });
  assert.equal(best?.id, 'high');
});

test('searchWorkspace matches across GTD buckets and @Errands places', () => {
  const store = createEmptyGtdStore();
  store.nextActions.push({
    id: 'n1',
    title: 'Pick up prescription',
    context: '@Errands',
    errandLocation: 'Pharmacy',
    timeMinutes: 15,
    energy: 'low',
    priority: 'medium',
    completed: false,
    createdAtISO: '2026-03-10T10:00:00Z',
  });
  const results = searchWorkspace(store, 'pharmacy', ['Home', 'Pharmacy']);
  assert.ok(results.some((r) => r.type === 'next-action' && r.mapsQuery === 'Pharmacy'));
  assert.ok(results.some((r) => r.type === 'place' && r.title === 'Pharmacy'));
});

test('parseWebShareParams handles PWA share_target Maps & web links', () => {
  const shared = parseWebShareParams(
    '?share=1&title=Hardware+Store&url=https%3A%2F%2Fmaps.google.com%2F%3Fq%3DAce+Hardware'
  );
  assert.ok(shared);
  assert.equal(shared.detectedLocation, 'Ace Hardware');
  assert.equal(shared.sharedUrl, 'https://maps.google.com/?q=Ace+Hardware');
});

test('getEffectiveWeeklyReviewProgress unifies endowed and manual steps cleanly', () => {
  const store = createEmptyGtdStore();
  store.inbox.push({
    id: 'inb_1',
    text: 'Schedule dentist',
    createdAtISO: '2026-03-10T10:00:00',
  });
  store.calendar.push({
    id: 'cal_1',
    title: 'Standup',
    dateISO: '2026-03-10',
    kind: 'appointment',
  });
  store.weeklyReview.completedStepIds = ['wr_loose_paper', 'wr_calendar'];

  const progress = getEffectiveWeeklyReviewProgress(store);
  assert.deepEqual(progress.endowedStepIds, ['wr_calendar']);
  assert.equal(progress.completedCount, 2);
  assert.equal(progress.percent, 20);
});
