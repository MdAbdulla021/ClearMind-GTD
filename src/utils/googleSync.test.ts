import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import type { CalendarEvent, InboxItem, NextAction, Project } from '../types/gtd.ts';
import {
  buildGoogleCalendarPayload,
  extractTaskDueDateISO,
  formatGoogleEventToCalendarEvent,
  formatNextActionForGoogleTask,
  isDateInSyncWindow,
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

  it('keeps only Today & Tomorrow Google Calendar events, rejects UTC/all-day spillover, and purges stale remote items while preserving local items', () => {
    const todayISO = '2026-12-18';
    const tomorrowISO = '2026-12-19';

    const localCalendar: CalendarEvent[] = [
      {
        id: 'cal_local_today',
        title: 'Local Hard Landscape reminder',
        dateISO: todayISO,
        kind: 'day-action',
        source: 'local',
      },
      {
        id: 'cal_local_pushed_future',
        title: 'Manual future dentist appointment',
        dateISO: '2027-01-20',
        kind: 'appointment',
        source: 'local',
        googleEventId: 'evt_local_future',
        googleCalendarId: 'primary',
      },
      {
        id: 'cal_g_old',
        title: 'Old standup',
        dateISO: todayISO,
        timeLabel: '09:00 – 09:30',
        kind: 'appointment',
        source: 'google-calendar',
        googleEventId: 'evt_1',
        googleCalendarId: 'primary',
      },
      {
        id: 'cal_g_deleted',
        title: 'Cancelled remote meeting',
        dateISO: todayISO,
        kind: 'appointment',
        source: 'google-calendar',
        googleEventId: 'evt_deleted',
        googleCalendarId: 'primary',
      },
      {
        id: 'cal_g_stale_yesterday',
        title: 'Yesterday standup',
        dateISO: '2026-12-17',
        kind: 'appointment',
        source: 'google-calendar',
        googleEventId: 'evt_yesterday',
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
        start: { date: todayISO },
        end: { date: tomorrowISO },
      },
      {
        id: 'evt_2',
        status: 'confirmed',
        summary: 'Flight check-in',
        start: { date: tomorrowISO },
        end: { date: '2026-12-20' },
      },
      {
        id: 'evt_yesterday_spillover',
        status: 'confirmed',
        summary: 'Yesterday all-day spillover',
        start: { date: '2026-12-17' },
        end: { date: todayISO },
      },
      {
        id: 'evt_plus2_spillover',
        status: 'confirmed',
        summary: 'Two days ahead event',
        start: { date: '2026-12-20' },
        end: { date: '2026-12-21' },
      },
      {
        id: 'evt_plus14',
        status: 'confirmed',
        summary: 'Two weeks out review',
        start: { date: '2027-01-01' },
        end: { date: '2027-01-02' },
      },
      {
        id: 'evt_cancelled',
        status: 'cancelled',
        summary: 'Ignored cancelled',
        start: { date: todayISO },
      },
    ];

    const merged = mergeGoogleCalendarEvents(
      localCalendar,
      remoteEvents,
      'primary',
      todayISO,
      tomorrowISO
    );

    assert.equal(merged.importedCount, 1);
    assert.equal(merged.updatedCount, 1);
    // Removed: evt_deleted (in-window deleted) + cal_g_stale_yesterday + cal_g_future_outside
    assert.equal(merged.removedCount, 3);
    assert.equal(
      merged.calendar.some((e) => e.id === 'cal_local_today'),
      true
    );
    assert.equal(
      merged.calendar.some((e) => e.id === 'cal_local_pushed_future'),
      true
    );
    assert.equal(
      merged.calendar.some((e) => e.id === 'cal_g_stale_yesterday'),
      false
    );
    assert.equal(
      merged.calendar.some((e) => e.id === 'cal_g_future_outside'),
      false
    );
    assert.equal(
      merged.calendar.some((e) => e.googleEventId === 'evt_yesterday_spillover'),
      false
    );
    assert.equal(
      merged.calendar.some((e) => e.googleEventId === 'evt_plus2_spillover'),
      false
    );
    assert.equal(
      merged.calendar.some((e) => e.googleEventId === 'evt_plus14'),
      false
    );
    assert.equal(
      merged.calendar.some((e) => e.googleEventId === 'evt_2'),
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
      formatGoogleEventToCalendarEvent(remoteEvents[5], 'primary'),
      null
    );
  });

  it('extracts due dates cleanly without UTC midnight drift and filters Google Tasks Inbox capture to Today & Tomorrow', () => {
    assert.equal(extractTaskDueDateISO('2026-12-18T00:00:00.000Z'), '2026-12-18');
    assert.equal(extractTaskDueDateISO('2026-12-19'), '2026-12-19');
    assert.equal(extractTaskDueDateISO(undefined), null);
    assert.equal(isDateInSyncWindow('2026-12-18', '2026-12-18', '2026-12-19'), true);
    assert.equal(isDateInSyncWindow('2026-12-20', '2026-12-18', '2026-12-19'), false);

    const localInbox: InboxItem[] = [
      {
        id: 'inb_existing_today',
        text: 'Already in inbox',
        notes: 'Due 2026-12-18',
        createdAtISO: '2026-12-18T08:00:00Z',
        source: 'google-tasks',
        googleTaskId: 'gt_1',
        googleTaskListId: '@default',
      },
      {
        id: 'inb_stale_overdue',
        text: 'Old overdue Google task',
        notes: 'Due 2026-12-10',
        createdAtISO: '2026-12-10T08:00:00Z',
        source: 'google-tasks',
        googleTaskId: 'gt_stale_old',
        googleTaskListId: '@default',
      },
      {
        id: 'inb_edited_locally',
        text: 'Custom user-edited reminder title',
        notes: 'Due 2026-12-10',
        createdAtISO: '2026-12-10T08:00:00Z',
        source: 'google-tasks',
        googleTaskId: 'gt_edited',
        googleTaskListId: '@default',
      },
    ];

    const remoteTasks: GoogleTaskApiItem[] = [
      {
        id: 'gt_1',
        title: 'Already in inbox',
        due: '2026-12-18T00:00:00.000Z',
        status: 'needsAction',
      },
      {
        id: 'gt_stale_old',
        title: 'Old overdue Google task',
        due: '2026-12-10T00:00:00.000Z',
        status: 'needsAction',
      },
      {
        id: 'gt_edited',
        title: 'Original remote title',
        due: '2026-12-10T00:00:00.000Z',
        status: 'needsAction',
      },
      {
        id: 'gt_prev',
        title: 'Previously clarified',
        due: '2026-12-18T00:00:00.000Z',
        status: 'needsAction',
      },
      {
        id: 'gt_done',
        title: 'Already done',
        due: '2026-12-18T00:00:00.000Z',
        status: 'completed',
      },
      {
        id: 'gt_future_skip',
        title: 'Next week tax prep',
        due: '2026-12-25T00:00:00.000Z',
        status: 'needsAction',
      },
      {
        id: 'gt_undated_skip',
        title: 'Backlog undated idea',
        status: 'needsAction',
      },
      {
        id: 'gt_new_tomorrow',
        title: 'Review vendor invoice from Gmail',
        notes: 'Check line items',
        due: '2026-12-19T00:00:00.000Z',
        status: 'needsAction',
      },
    ];

    const res = reconcileInboxWithGoogleTasks(
      localInbox,
      [],
      remoteTasks,
      '@default',
      ['gt_prev', 'gt_stale_old'],
      { windowStartISO: '2026-12-18', windowEndISO: '2026-12-19', includeUndated: false }
    );

    assert.equal(res.newItems.length, 1);
    assert.equal(res.newItems[0].text, 'Review vendor invoice from Gmail');
    assert.equal(res.newItems[0].googleTaskId, 'gt_new_tomorrow');
    assert.match(res.newItems[0].notes || '', /Due 2026-12-19/);
    assert.deepEqual(res.newlyImportedTaskIds, ['gt_new_tomorrow']);
    // Purged inb_stale_overdue, kept inb_existing_today & inb_edited_locally, added gt_new_tomorrow
    assert.deepEqual(res.removedInboxIds, ['inb_stale_overdue']);
    assert.equal(res.nextInbox.some((i) => i.id === 'inb_stale_overdue'), false);
    assert.equal(res.nextInbox.some((i) => i.id === 'inb_edited_locally'), true);
    assert.equal(res.nextPreviouslyImportedTaskIds.includes('gt_stale_old'), false);
    assert.equal(res.nextInbox.length, 3);

    // When includeUndated is enabled, undated tasks are captured too (while past/future remain skipped)
    const withUndated = reconcileInboxWithGoogleTasks(
      res.nextInbox,
      [],
      remoteTasks,
      '@default',
      res.nextPreviouslyImportedTaskIds,
      { windowStartISO: '2026-12-18', windowEndISO: '2026-12-19', includeUndated: true }
    );
    assert.equal(withUndated.newItems.length, 1);
    assert.equal(withUndated.newItems[0].googleTaskId, 'gt_undated_skip');
  });

  it('plans two-way Next Actions sync strictly scoped to Today & Tomorrow for remote-sourced tasks', () => {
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
      {
        id: 'na_stale_remote_only',
        title: 'Outdated remote task',
        context: '@Anywhere',
        timeMinutes: 15,
        energy: 'medium',
        priority: 'medium',
        completed: false,
        createdAtISO: '2026-12-10T08:00:00Z',
        googleTaskId: 'gt_stale_remote',
        googleTaskListId: 'list_cm',
      },
    ];

    const remoteTasks: GoogleTaskApiItem[] = [
      {
        id: 'gt_ssl',
        title: 'Buy SSL cert',
        due: '2026-12-18T00:00:00.000Z',
        status: 'completed',
        completed: '2026-12-18T10:30:00Z',
        updated: '2026-12-18T10:30:00Z',
      },
      {
        id: 'gt_priv',
        title: 'Draft privacy page',
        due: '2026-12-18T00:00:00.000Z',
        status: 'needsAction',
        updated: '2026-12-18T08:05:00Z',
      },
      {
        id: 'gt_stale_remote',
        title: 'Outdated remote task',
        due: '2026-12-10T00:00:00.000Z',
        status: 'needsAction',
        updated: '2026-12-10T08:05:00Z',
      },
      {
        id: 'gt_from_phone',
        title: '@Errands Pick up USB-C hub',
        notes: 'Need 5m low energy high priority',
        due: '2026-12-19T00:00:00.000Z',
        status: 'needsAction',
        updated: '2026-12-18T10:45:00Z',
      },
      {
        id: 'gt_next_week_ignored',
        title: '@Errands Next week chore',
        due: '2026-12-27T00:00:00.000Z',
        status: 'needsAction',
        updated: '2026-12-18T10:45:00Z',
      },
      {
        id: 'gt_undated_ignored',
        title: '@Anywhere Someday backlog item',
        status: 'needsAction',
        updated: '2026-12-18T10:45:00Z',
      },
    ];

    const plan = planNextActionsSync(localActions, remoteTasks, 'list_cm', projects, {
      windowStartISO: '2026-12-18',
      windowEndISO: '2026-12-19',
      includeUndated: false,
    });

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

    assert.deepEqual(plan.toRemoveLocalActionIds, ['na_stale_remote_only']);

    const formatted = formatNextActionForGoogleTask(localActions[0], 'Launch Website');
    assert.match(formatted.notes || '', /@Calls \| 15m \| medium energy \| high priority \| Project: Launch Website/);
  });
});
