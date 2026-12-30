import assert from 'node:assert/strict';
import test from 'node:test';

process.env.TZ = 'America/New_York';

const { parseCalendarDate, calendarDateKey } = await import('../../src/utils/calendarDate');
const { finishDateFromScheduleEventsBlob, formatPlanStatus, goalFinishDateFromProjectRun } = await import(
  '../../src/utils/estimatedFinishDate'
);

test('calendar dates keep the selected day in western time zones', () => {
  assert.equal(calendarDateKey(parseCalendarDate('2027-01-27')), '2027-01-27');
  assert.equal(calendarDateKey(parseCalendarDate('2027-01-27T00:00:00+00:00')), '2027-01-27');
  assert.throws(() => parseCalendarDate('2027-02-30'));
});

test('goal finish comes from the kickoff date', () => {
  const run = {
    initial_timeline: '2027-01-27T00:00:00+00:00',
    firstScheduleFinishAt: new Date('2027-02-26T01:00:00Z'),
  };
  assert.equal(calendarDateKey(goalFinishDateFromProjectRun(run as any)!), '2027-01-27');
  assert.equal(goalFinishDateFromProjectRun({} as any), null);
});

test('plan status compares local calendar days to the kickoff goal', () => {
  assert.equal(
    formatPlanStatus(new Date(2027, 0, 23), parseCalendarDate('2027-01-29')),
    'On-plan',
  );
  assert.equal(
    formatPlanStatus(new Date(2027, 0, 29), parseCalendarDate('2027-01-29')),
    'On-plan',
  );
  assert.equal(
    formatPlanStatus(new Date(2027, 0, 30), parseCalendarDate('2027-01-29')),
    'Off-goal by 1 day',
  );
  assert.equal(
    formatPlanStatus(new Date(2027, 1, 1), parseCalendarDate('2027-01-29')),
    'Off-goal by 3 days',
  );
  assert.equal(formatPlanStatus(null, parseCalendarDate('2027-01-29')), null);
  assert.equal(formatPlanStatus(new Date(2027, 0, 23), null), null);
});

test('schedule finish uses local days and exact saved end times', () => {
  const legacy = {
    events: [{ date: '2027-02-10', duration: 144 }],
    teamMembers: [{ id: '1', workingHours: { start: '17:00' } }],
  };
  const finish = finishDateFromScheduleEventsBlob(legacy)!;
  assert.equal(calendarDateKey(finish), '2027-02-10');
  assert.equal(finish.getHours(), 19);
  assert.equal(finish.getMinutes(), 24);

  const exact = {
    events: [
      {
        date: '2027-02-04',
        duration: 5760,
        endTime: new Date(2027, 1, 8, 18, 0).toISOString(),
      },
    ],
  };
  assert.equal(calendarDateKey(finishDateFromScheduleEventsBlob(exact)!), '2027-02-08');
});
