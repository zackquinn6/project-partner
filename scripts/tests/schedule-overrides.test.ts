import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import type { Project } from '../../src/interfaces/Project';
import type { ProjectRun } from '../../src/interfaces/ProjectRun';
import type { SchedulingInputs, Worker } from '../../src/interfaces/Scheduling';

const { buildSchedulingTasks, scheduleEventsFromResult } = await import('../../src/utils/buildSchedulingTasks');
const { editScheduleEvent, isEditableScheduleEvent, pinScheduledTasks, scheduleEventHours } = await import(
  '../../src/utils/scheduleEventEdits'
);
const { SchedulingEngine } = await import('../../src/utils/schedulingEngine');
const { extractNeedDatesFromSchedule } = await import('../../src/utils/shoppingUtils');

const step = (id: string, workersNeeded = 1) => ({
  id,
  step: id,
  stepType: 'prime',
  workersNeeded,
  timeEstimation: { variableTime: { low: 1, medium: 2, high: 3 } },
  materials: [{ id: `${id}-mat`, library_id: 'lib-tile', name: 'Tile', unit: 'box' }],
  tools: [],
  outputs: [],
});

function makeRun(overrides?: Record<string, number>): ProjectRun {
  return {
    id: 'run-1',
    scalingUnit: 'per square foot',
    completedSteps: [],
    step_hours_overrides: overrides,
    phases: [
      {
        id: 'phase-1',
        name: 'Install',
        operations: [{ id: 'op-1', name: 'Set tile', steps: [step('prep'), step('set'), step('grout')] }],
      },
    ],
  } as unknown as ProjectRun;
}

function buildTasks(run: ProjectRun, spaces: Array<{ id: string; space_name: string; priority: number }> = []) {
  return buildSchedulingTasks({
    project: run as unknown as Project,
    projectRun: run,
    completedSteps: new Set(),
    spaces,
    scheduleOptimizationMethod: 'single-piece-flow',
    scheduleTempo: 'steady',
    prerequisites: {},
    executionLearningOn: false,
    stepStats: new Map(),
    paceMultiplier: 1,
  });
}

/** Two weeks of 9 to 5, starting tomorrow. */
function makeInputs(tasks: SchedulingInputs['tasks']): SchedulingInputs {
  const day = (offset: number, hour: number) => {
    const date = new Date();
    date.setDate(date.getDate() + offset);
    date.setHours(hour, 0, 0, 0);
    return date;
  };
  const worker: Worker = {
    id: 'me',
    name: 'You',
    type: 'owner',
    skillLevel: 'intermediate',
    availability: Array.from({ length: 14 }, (_, index) => ({
      start: day(index + 1, 9),
      end: day(index + 1, 17),
      workerId: 'me',
      isAvailable: true,
    })),
  };
  return {
    targetCompletionDate: day(14, 23),
    dropDeadDate: day(14, 23),
    timezone: 'America/New_York',
    tasks,
    workers: [worker],
    siteConstraints: {
      allowedWorkHours: {
        weekdays: { start: '09:00', end: '17:00' },
        weekends: { start: '09:00', end: '17:00' },
      },
      weekendsOnly: false,
      allowNightWork: false,
    },
    blackoutDates: [],
    scheduleTempo: 'steady',
    preferHelpers: false,
    mode: 'standard',
  };
}

describe('planned hour overrides', () => {
  it('replaces the calculated hours and is scheduled exactly as entered', () => {
    const tasks = buildTasks(makeRun({ set: 5 }));
    assert.deepEqual(tasks.map((task) => task.estimatedHours), [2, 5, 2]);
    const result = new SchedulingEngine().computeSchedule(makeInputs(tasks));
    const events = scheduleEventsFromResult(result, tasks).filter(isEditableScheduleEvent);
    assert.equal(scheduleEventHours(events.find((event) => event.stepId === 'set')!), 5);
  });

  it('applies to one space when work repeats per space', () => {
    const tasks = buildTasks(makeRun({ 'set:bath': 6 }), [
      { id: 'bath', space_name: 'Bath', priority: 1 },
      { id: 'hall', space_name: 'Hall', priority: 2 },
    ]);
    const hours = Object.fromEntries(
      tasks.filter((task) => task.stepId === 'set').map((task) => [task.metadata.spaceId, task.estimatedHours])
    );
    assert.deepEqual(hours, { bath: 6, hall: 2 });
  });
});

describe('schedule event edits', () => {
  const event = {
    id: 'op-1-step-1',
    date: '2027-03-01',
    startTime: new Date(2027, 2, 1, 9).toISOString(),
    endTime: new Date(2027, 2, 2, 12).toISOString(),
    phaseId: 'phase-1',
    duration: 27 * 60,
    notes: 'set',
    workBlocks: [
      { start: new Date(2027, 2, 1, 9).toISOString(), end: new Date(2027, 2, 1, 17).toISOString() },
      { start: new Date(2027, 2, 2, 9).toISOString(), end: new Date(2027, 2, 2, 12).toISOString() },
    ],
  };

  it('moves every session and pins the event, keeping local hours across a clock change', () => {
    const moved = editScheduleEvent(event, { date: '2027-03-14' })!;
    assert.equal(moved.pinned, true);
    assert.equal(new Date(moved.startTime).getHours(), 9);
    assert.equal(new Date(moved.endTime).getHours(), 12);
    assert.equal(new Date(moved.endTime).getDate(), 15);
    assert.equal(scheduleEventHours(moved), 11);
  });

  it('trims or extends sessions to match new hours', () => {
    assert.equal(scheduleEventHours(editScheduleEvent(event, { hours: 4 })!), 4);
    assert.equal(editScheduleEvent(event, { hours: 4 })!.workBlocks.length, 1);
    const longer = editScheduleEvent(event, { hours: 13 })!;
    assert.equal(scheduleEventHours(longer), 13);
    assert.equal(new Date(longer.endTime).getHours(), 14);
  });

  it('refuses an end before the last session starts', () => {
    assert.equal(editScheduleEvent(event, { end: '08:00' }), null);
  });
});

describe('pinned events', () => {
  it('stay in place and other work is planned around them', () => {
    const tasks = buildTasks(makeRun());
    const first = new SchedulingEngine().computeSchedule(makeInputs(tasks));
    const events = scheduleEventsFromResult(first, tasks);
    const target = events.find((event) => event.stepId === 'set')!;
    assert.ok(isEditableScheduleEvent(target));
    const later = new Date();
    later.setDate(later.getDate() + 5);
    const ymd = `${later.getFullYear()}-${String(later.getMonth() + 1).padStart(2, '0')}-${String(later.getDate()).padStart(2, '0')}`;
    const pinned = editScheduleEvent(target, { date: ymd, start: '10:00' })!;

    const saved = events.map((event) => (event.id === pinned.id ? pinned : event));
    const again = new SchedulingEngine().computeSchedule(makeInputs(pinScheduledTasks(tasks, saved)));
    const next = scheduleEventsFromResult(again, tasks);
    const kept = next.find((event) => event.stepId === 'set')!;
    const grout = next.find((event) => event.stepId === 'grout')!;
    assert.equal(kept.startTime, pinned.startTime);
    assert.equal(kept.endTime, pinned.endTime);
    assert.equal(kept.pinned, true);
    assert.ok(new Date(grout.startTime!) >= new Date(pinned.endTime));
    assert.equal(next.find((event) => event.stepId === 'prep')!.pinned, undefined);
  });
});

describe('need dates', () => {
  it('use the shopping row id and subtract lead days', () => {
    const run = makeRun();
    const start = new Date(2027, 2, 10, 9);
    run.schedule_events = {
      events: [
        {
          id: 'op-1-step-0',
          stepId: 'prep',
          date: '2027-03-10',
          startTime: start.toISOString(),
          endTime: new Date(2027, 2, 10, 11).toISOString(),
          phaseId: 'phase-1',
          duration: 120,
          notes: 'prep',
        },
      ],
      teamMembers: [],
      globalSettings: {},
    };
    run.shopping_checklist_data = {
      orderedItems: [],
      materialLeadTimes: { 'material:lib-tile:box': 3 },
    };
    const [need] = extractNeedDatesFromSchedule(run);
    assert.equal(need.itemId, 'material:lib-tile:box');
    assert.equal(need.startDate?.getDate(), 7);
  });
});
