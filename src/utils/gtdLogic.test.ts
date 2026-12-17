import test from 'node:test';
import assert from 'node:assert/strict';
import {
  addDaysToISO,
  exportGtdData,
  filterAndSortNextActions,
  getActionClarityHint,
  getCalendarEventsForDate,
  getProjectsMissingNextAction,
  parseAndValidateImport,
  surfaceDueTicklerItems,
} from './gtdLogic';
import type { GtdStore, NextAction, Project } from '../types/gtd';

function makeEmptyStore(): GtdStore {
  return {
    version: 1,
    inbox: [],
    nextActions: [],
    projects: [],
    calendar: [],
    waitingFor: [],
    someday: [],
    tickler: [],
    reference: [],
    checklists: [],
    horizons: {
      areas20k: [],
      goals30k: [],
      vision40k: '',
      purpose50k: '',
    },
    weeklyReview: {
      completedStepIds: [],
      reflectionNote: '',
    },
  };
}

test('surfaceDueTicklerItems moves today and overdue tickler items into Inbox once', () => {
  const base = makeEmptyStore();
  base.inbox = [
    { id: 'inb_existing', text: 'Existing thought', createdAtISO: '2026-12-17T07:00:00' },
  ];
  base.tickler = [
    {
      id: 't1',
      title: 'Renew car registration',
      targetDateISO: '2026-12-17',
    },
    {
      id: 't2',
      title: 'Future tax prep',
      targetDateISO: '2026-12-28',
    },
    {
      id: 't3',
      title: 'Already surfaced reminder',
      targetDateISO: '2026-12-15',
      surfacedOnISO: '2026-12-15',
    },
  ];

  const firstRun = surfaceDueTicklerItems(base, '2026-12-17');
  assert.equal(firstRun.surfacedCount, 1);
  assert.equal(firstRun.store.inbox.length, 2);
  assert.equal(firstRun.store.inbox[0].text, 'Renew car registration');
  assert.equal(firstRun.store.inbox[0].fromTickler, true);
  assert.equal(firstRun.store.tickler[0].surfacedOnISO, '2026-12-17');

  // Running again on the same day must not duplicate the surfaced item
  const secondRun = surfaceDueTicklerItems(firstRun.store, '2026-12-17');
  assert.equal(secondRun.surfacedCount, 0);
  assert.equal(secondRun.store.inbox.length, 2);
});

test('filterAndSortNextActions applies context, time, energy, and priority ranking', () => {
  const actions: NextAction[] = [
    {
      id: 'a1',
      title: 'Call dentist to confirm Thursday slot',
      context: '@Calls',
      timeMinutes: 5,
      energy: 'low',
      priority: 'medium',
      completed: false,
      createdAtISO: '2026-12-17T08:00:00',
    },
    {
      id: 'a2',
      title: 'Draft Q1 roadmap memo',
      context: '@At Computer',
      timeMinutes: 60,
      energy: 'high',
      priority: 'high',
      completed: false,
      createdAtISO: '2026-12-17T08:05:00',
    },
    {
      id: 'a3',
      title: 'Call contractor about kitchen quote',
      context: '@Calls',
      timeMinutes: 15,
      energy: 'medium',
      priority: 'high',
      completed: false,
      createdAtISO: '2026-12-17T08:10:00',
    },
    {
      id: 'a4',
      title: 'Brainstorm offsite themes',
      context: '@Anywhere',
      timeMinutes: 15,
      energy: 'low',
      priority: 'low',
      completed: false,
      createdAtISO: '2026-12-17T08:15:00',
    },
    {
      id: 'a5',
      title: 'Already done call',
      context: '@Calls',
      timeMinutes: 5,
      energy: 'low',
      priority: 'high',
      completed: true,
      createdAtISO: '2026-12-17T07:00:00',
    },
  ];

  // @Calls + 15m + medium energy includes @Calls & @Anywhere within <=15m and <=medium energy
  const filtered = filterAndSortNextActions(actions, {
    context: '@Calls',
    maxTime: 15,
    energy: 'medium',
  });

  assert.deepEqual(
    filtered.map((a) => a.id),
    ['a3', 'a1', 'a4']
  );

  // Low energy & 5m excludes 15m and high-energy tasks
  const quickLow = filterAndSortNextActions(actions, {
    context: 'ALL',
    maxTime: 5,
    energy: 'low',
  });
  assert.deepEqual(
    quickLow.map((a) => a.id),
    ['a1']
  );
});

test('getProjectsMissingNextAction identifies active projects with zero open next actions', () => {
  const projects: Project[] = [
    {
      id: 'p1',
      title: 'Plan winter trip',
      outcome: 'Flights and hotel booked',
      supportNotes: '',
      status: 'active',
      naturalPlan: { purpose: '', vision: '', brainstorm: '', organize: '', nextActionsDraft: '' },
      createdAtISO: '2026-12-10',
    },
    {
      id: 'p2',
      title: 'Upgrade home Wi-Fi',
      outcome: 'Mesh router installed',
      supportNotes: '',
      status: 'active',
      naturalPlan: { purpose: '', vision: '', brainstorm: '', organize: '', nextActionsDraft: '' },
      createdAtISO: '2026-12-11',
    },
    {
      id: 'p3',
      title: 'File Q3 expenses',
      outcome: 'Submitted',
      supportNotes: '',
      status: 'completed',
      naturalPlan: { purpose: '', vision: '', brainstorm: '', organize: '', nextActionsDraft: '' },
      createdAtISO: '2026-12-01',
    },
  ];

  const actions: NextAction[] = [
    {
      id: 'na1',
      title: 'Compare router models',
      context: '@At Computer',
      timeMinutes: 15,
      energy: 'medium',
      priority: 'medium',
      projectId: 'p2',
      completed: false,
      createdAtISO: '2026-12-11',
    },
    {
      id: 'na2',
      title: 'Ask Sam about dates',
      context: '@Calls',
      timeMinutes: 5,
      energy: 'low',
      priority: 'medium',
      projectId: 'p1',
      completed: true, // Completed action does not count as an open next action!
      createdAtISO: '2026-12-10',
    },
  ];

  const missing = getProjectsMissingNextAction(projects, actions);
  assert.deepEqual(
    missing.map((p) => p.id),
    ['p1']
  );
});

test('getActionClarityHint flags vague nouns and accepts physical verb actions', () => {
  assert.ok(getActionClarityHint('Tires') !== null);
  assert.ok(getActionClarityHint('Meeting') !== null);
  assert.equal(getActionClarityHint('Call tire shop for winter tire quote'), null);
  assert.equal(getActionClarityHint('Draft agenda for Friday sync'), null);
});

test('getCalendarEventsForDate sorts timed appointments before untimed day actions', () => {
  const events = getCalendarEventsForDate(
    [
      { id: 'c1', title: 'Submit lease renewal', dateISO: '2026-12-17', kind: 'day-action' },
      { id: 'c2', title: 'Design review with Maya', dateISO: '2026-12-17', timeLabel: '14:00', kind: 'appointment' },
      { id: 'c3', title: 'Dentist checkup', dateISO: '2026-12-17', timeLabel: '09:30', kind: 'appointment' },
      { id: 'c4', title: 'Tomorrow flight', dateISO: '2026-12-18', timeLabel: '08:00', kind: 'appointment' },
    ],
    '2026-12-17'
  );
  assert.deepEqual(
    events.map((e) => e.id),
    ['c3', 'c2', 'c1']
  );
});

test('exportGtdData and parseAndValidateImport round-trip and reject invalid JSON', () => {
  const store = makeEmptyStore();
  store.inbox.push({ id: 'i1', text: 'Test item', createdAtISO: '2026-12-17' });
  const json = exportGtdData(store);
  const res = parseAndValidateImport(json);
  assert.equal(res.ok, true);
  if (res.ok) {
    assert.equal(res.data.inbox[0].text, 'Test item');
  }

  const bad = parseAndValidateImport('{"inbox": []}');
  assert.equal(bad.ok, false);
});

test('addDaysToISO advances across month/year boundaries accurately', () => {
  assert.equal(addDaysToISO('2026-12-30', 3), '2027-01-02');
});
