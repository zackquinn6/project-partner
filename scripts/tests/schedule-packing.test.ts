import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { SchedulingEngine } from '../../src/utils/schedulingEngine';
import type { SchedulingInputs, Task, Worker } from '../../src/interfaces/Scheduling';

function task(id: string, hours: number, dependencies: string[] = []): Task {
  return {
    id,
    title: id,
    estimatedHours: hours,
    minContiguousHours: Math.min(hours, 2),
    dependencies,
    tags: [],
    confidence: 1,
    percentileContingencyHours: 0,
  };
}

describe('schedule packing', () => {
  it('places sequential short tasks in the remaining hours of the same day', () => {
    const day = new Date(2027, 0, 2, 9, 0, 0, 0);
    const dayEnd = new Date(2027, 0, 2, 17, 0, 0, 0);
    const worker: Worker = {
      id: '1',
      name: 'You',
      type: 'owner',
      skillLevel: 'intermediate',
      availability: [{ start: day, end: dayEnd, workerId: '1', isAvailable: true }],
    };
    const inputs: SchedulingInputs = {
      targetCompletionDate: new Date(2027, 0, 2, 23, 59, 0, 0),
      dropDeadDate: new Date(2027, 0, 2, 23, 59, 0, 0),
      timezone: 'America/New_York',
      tasks: [task('prep', 1), task('cut', 1.5, ['prep'])],
      workers: [worker],
      siteConstraints: {
        allowedWorkHours: {
          weekdays: { start: '09:00', end: '17:00' },
          weekends: { start: '09:00', end: '17:00' },
        },
        weekendsOnly: true,
        allowNightWork: false,
      },
      blackoutDates: [],
      scheduleTempo: 'steady',
      preferHelpers: false,
      mode: 'standard',
    };

    const result = new SchedulingEngine().computeSchedule(inputs);
    const prep = result.scheduledTasks.find((item) => item.taskId === 'prep');
    const cut = result.scheduledTasks.find((item) => item.taskId === 'cut');
    assert.equal(prep?.status, 'confirmed');
    assert.equal(cut?.status, 'confirmed');
    assert.ok(prep && cut);
    assert.equal(prep.startTime.toDateString(), cut.startTime.toDateString());
    assert.equal(cut.startTime.getTime(), prep.endTime.getTime());
  });
});
