import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import type { CalendarEvent, InboxItem, NextAction, Project } from '../types/gtd.ts';
import {
  buildGoogleCalendarPayload,
  formatGoogleEventToCalendarEvent,
  formatNextActionForGoogleTask,
  mergeGoogleCalendarEvents,
  parseTimeLabelToRange,
  planNextActionsSync,
  reconcileInboxWithGoogleTasks,
} from './googleSync.ts';
import type { GoogleCalendarApiEvent, GoogleTaskApiItem } from './googleTypes.ts';

describe('googleSync pure helpers', () => {
  it('parses 24h, AM/PM, and midnight-crossing time labels into RFC3339 ranges', () => {
    const single = parseTimeLabelToRange('2026-12-18', '09:30', {
      timeZone: 'Asia/Kolkata',
      offsetOverride: '+05:30',
    });
    assert.deepEqual(single, {
      startDateTime: '2026-12-18T09:30:00+05:30',
      endDateTime: '2026-12-18T10:30:00+05:30',
      timeZone: 'Asia/Kolkata',
    });

    const ampmRange = parseTimeLabelToRange('2026-12-18', '2:15 pm – 3:45 pm', {
      timeZone: 'America/New_York',
      offsetOverride: '-05:00',
    });
    assert.deepEqual(ampmRange, {
      startDateTime: '2026-12-18T14:15:00-05:00',
      endDateTime: '2026-12-18T15:45:00-05:00',
      timeZone: 'America/New_York',
    });

    const overnight = parseTimeLabelToRange('2026-12-31', '23:30 - 00:30', {
      timeZone: 'UTC',
      offsetOverride: '+00:00',
    });
    assert.deepEqual(overnight, {
      startDateTime: '2026-12-31T23:30:00+00:00',
      endDateTime: '2027-01-01T00:30:00+00:00',
      timeZone: 'UTC',
    });

    assert.equal(parseTimeLabelToRange('2026-12-18', ''), null);
    assert.equal(parseTimeLabelToRange('2026-12-18', 'Afternoon'), null);
  });

  it('builds timed appointments and all-day Tickler / day-action payloads accurately', () => {
    const timed = buildGoogleCalendarPayload(
      {
        title: 'Dentist appointment',
        dateISO: '2026-12-19',
        timeLabel: '14:00 - 15:00',
        kind: 'appointment',
        location: 'Downtown Clinic',
      },
      { timeZone: 'UTC', offsetOverride: '+00:00' }
    );
    assert.equal(timed.summary, 'Dentist appointment');
    assert.equal(timed.location, 'Downtown Clinic');
    assert.equal(timed.start.dateTime, '2026-12-19T14:00:00+00:00');
    assert.equal(timed.end.dateTime, '2026-12-19T15:00:00+00:00');

    const tickler = buildGoogleCalendarPayload({
      title: 'Renew passport',
      dateISO: '2026-12-31',
      kind: 'tickler',
      notes: 'Check photo requirements',
    });
    assert.deepEqual(tickler.start, { date: '2026-12-31' });
    assert.deepEqual(tickler.end, { date: '2027-01-01' });
    assert.match(tickler.description || '', /ClearMind Tickler Reminder/);
  });

  it('merges Google Calendar events cleanly without dropping local unlinked or out-of-window events', () => {
    const localCalendar: CalendarEvent[] = [
      {
        id: 'cal_local',
        title: 'Local Hard Landscape reminder',
        dateISO: '2026-12-18',
        kind: 'day-action',
      },
      {
        id: 'cal_g_old',
        title: 'Old standup',
        dateISO: '2026-12-18',
        timeLabel: '09:00 – 09:30',
        kind: 'appointment',
        source: 'google-calendar',
        googleEventId: 'evt_1',
        googleCalendarId: 'primary',
      },
      {
        id: 'cal_g_deleted',
        title: 'Cancelled remote meeting',
        dateISO: '2026-12-18',
        kind: 'appointment',
        source: 'google-calendar',
        googleEventId: 'evt_deleted',
        googleCalendarId: 'primary',
      },
      {
        id: 'cal_g_future_outside',
        title: 'Next month trip',
        dateISO: '2027-01-20',
        kind: 'day-info',
        source: 'google-calendar',
        googleEventId: 'evt_far',
        googleCalendarId: 'primary',
      },
    ];

    const remoteEvents: GoogleCalendarApiEvent[] = [
      {
        id: 'evt_1',
        status: 'confirmed',
        summary: 'Updated Standup',
        location: 'Meet',
        hangoutLink: 'https://meet.google.com/abc-defg-hij',
        start: { date: '2026-12-18' },
        end: { date: '2026-12-19' },
      },
      {
        id: 'evt_2',
        status: 'confirmed',
        summary: 'Flight check-in',
        start: { date: '2026-12-19' },
        end: { date: '2026-12-20' },
      },
      {
        id: 'evt_cancelled',
        status: 'cancelled',
        summary: 'Ignored cancelled',
        start: { date: '2026-12-18' },
      },
    ];

    const merged = mergeGoogleCalendarEvents(
      localCalendar,
      remoteEvents,
      'primary',
      '2026-12-18',
      '2027-01-01'
    );

    assert.equal(merged.importedCount, 1);
    assert.equal(merged.updatedCount, 1);
    assert.equal(merged.removedCount, 1);
    assert.equal(
      merged.calendar.some((e) => e.id === 'cal_local'),
      true
    );
    assert.equal(
      merged.calendar.some((e) => e.id === 'cal_g_future_outside'),
      true
    );
    assert.equal(
      merged.calendar.some((e) => e.googleEventId === 'evt_deleted'),
      false
    );
    assert.equal(
      merged.calendar.find((e) => e.id === 'cal_g_old')?.title,
      'Updated Standup'
    );
    assert.equal(
      formatGoogleEventToCalendarEvent(remoteEvents[2], 'primary'),
      null
    );
  });

  it('imports uncaptured Google Tasks into Inbox without duplicates', () => {
    const localInbox: InboxItem[] = [
      {
        id: 'inb_existing',
        text: 'Already in inbox',
        createdAtISO: '2026-12-18T08:00:00Z',
        source: 'google-tasks',
        googleTaskId: 'gt_1',
      },
    ];
    const remoteTasks: GoogleTaskApiItem[] = [
      { id: 'gt_1', title: 'Already in inbox', status: 'needsAction' },
      { id: 'gt_prev', title: 'Previously clarified', status: 'needsAction' },
      { id: 'gt_done', title: 'Already done', status: 'completed' },
      {
        id: 'gt_new',
        title: 'Review vendor invoice from Gmail',
        notes: 'Check line items',
        due: '2026-12-20T00:00:00.000Z',
        status: 'needsAction',
      },
    ];

    const res = reconcileInboxWithGoogleTasks(
      localInbox,
      [],
      remoteTasks,
      '@default',
      ['gt_prev']
    );

    assert.equal(res.newItems.length, 1);
    assert.equal(res.newItems[0].text, 'Review vendor invoice from Gmail');
    assert.equal(res.newItems[0].source, 'google-tasks');
    assert.equal(res.newItems[0].googleTaskId, 'gt_new');
    assert.match(res.newItems[0].notes || '', /Due 2026-12-20/);
    assert.deepEqual(res.newlyImportedTaskIds, ['gt_new']);
    assert.equal(res.nextInbox.length, 2);
  });

  it('plans two-way Next Actions sync across local creations, remote completions, and remote additions', () => {
    const projects: Project[] = [
      {
        id: 'proj_1',
        title: 'Launch Website',
        outcome: 'Site live',
        supportNotes: '',
        status: 'active',
        naturalPlan: {
          purpose: '',
          vision: '',
          brainstorm: '',
          organize: '',
          nextActionsDraft: '',
        },
        createdAtISO: '2026-12-18',
      },
    ];

    const localActions: NextAction[] = [
      {
        id: 'na_unsynced',
        title: 'Call hosting support',
        context: '@Calls',
        timeMinutes: 15,
        energy: 'medium',
        priority: 'high',
        projectId: 'proj_1',
        completed: false,
        createdAtISO: '2026-12-18T09:00:00Z',
      },
      {
        id: 'na_linked_completed_remotely',
        title: 'Buy SSL cert',
        context: '@At Computer',
        timeMinutes: 5,
        energy: 'low',
        priority: 'medium',
        completed: false,
        createdAtISO: '2026-12-18T08:00:00Z',
        googleTaskId: 'gt_ssl',
        googleTaskListId: 'list_cm',
        googleUpdatedAtISO: '2026-12-18T08:05:00Z',
      },
      {
        id: 'na_linked_completed_locally',
        title: 'Draft privacy page',
        context: '@At Computer',
        timeMinutes: 30,
        energy: 'medium',
        priority: 'medium',
        completed: true,
        completedAtISO: '2026-12-18T11:00:00Z',
        createdAtISO: '2026-12-18T08:00:00Z',
        googleTaskId: 'gt_priv',
        googleTaskListId: 'list_cm',
        googleUpdatedAtISO: '2026-12-18T08:05:00Z',
      },
    ];

    const remoteTasks: GoogleTaskApiItem[] = [
      {
        id: 'gt_ssl',
        title: 'Buy SSL cert',
        status: 'completed',
        completed: '2026-12-18T10:30:00Z',
        updated: '2026-12-18T10:30:00Z',
      },
      {
        id: 'gt_priv',
        title: 'Draft privacy page',
        status: 'needsAction',
        updated: '2026-12-18T08:05:00Z',
      },
      {
        id: 'gt_from_phone',
        title: '@Errands Pick up USB-C hub',
        notes: 'Need 5m low energy high priority',
        status: 'needsAction',
        updated: '2026-12-18T10:45:00Z',
      },
    ];

    const plan = planNextActionsSync(localActions, remoteTasks, 'list_cm', projects);

    assert.equal(plan.toCreateRemote.length, 1);
    assert.equal(plan.toCreateRemote[0].localActionId, 'na_unsynced');
    assert.match(plan.toCreateRemote[0].payload.notes || '', /Project: Launch Website/);

    assert.equal(plan.localStatusUpdates.length, 1);
    assert.equal(plan.localStatusUpdates[0].localActionId, 'na_linked_completed_remotely');
    assert.equal(plan.localStatusUpdates[0].completed, true);

    assert.equal(plan.toPatchRemote.length, 1);
    assert.equal(plan.toPatchRemote[0].localActionId, 'na_linked_completed_locally');
    assert.equal(plan.toPatchRemote[0].status, 'completed');

    assert.equal(plan.toAddLocal.length, 1);
    assert.equal(plan.toAddLocal[0].context, '@Errands');
    assert.equal(plan.toAddLocal[0].priority, 'high');
    assert.equal(plan.toAddLocal[0].googleTaskId, 'gt_from_phone');

    const formatted = formatNextActionForGoogleTask(localActions[0], 'Launch Website');
    assert.match(formatted.notes || '', /@Calls \| 15m \| medium energy \| high priority \| Project: Launch Website/);
  });
});
