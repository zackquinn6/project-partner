/**
 * Manual changes to saved schedule events. A changed event is pinned: automatic updates keep it
 * where it is and fit the remaining work around it, until the schedule is generated again.
 */

import { addDays, differenceInCalendarDays, format } from 'date-fns';
import type { ProjectRun } from '@/interfaces/ProjectRun';
import type { ProjectSchedulingTask } from '@/utils/buildSchedulingTasks';

const MS_PER_HOUR = 60 * 60 * 1000;

export type ScheduleEvent = NonNullable<ProjectRun['schedule_events']>['events'][number];

/** An event saved with its work sessions. Schedules saved before sessions were stored cannot be edited. */
export type EditableScheduleEvent = ScheduleEvent &
  Required<Pick<ScheduleEvent, 'startTime' | 'endTime' | 'workBlocks'>>;

export type ScheduleEventChange = {
  /** YYYY-MM-DD. Moving the start keeps the length. */
  date?: string;
  /** HH:mm */
  start?: string;
  endDate?: string;
  end?: string;
  hours?: number;
  workerId?: string;
  pinned?: boolean;
};

export function isEditableScheduleEvent(event: ScheduleEvent): event is EditableScheduleEvent {
  return event.startTime != null && event.endTime != null && event.workBlocks != null;
}

function localDateTime(date: string, time: string): Date {
  return new Date(`${date}T${time}:00`);
}

export function scheduleEventHours(event: EditableScheduleEvent): number {
  return event.workBlocks.reduce(
    (total, block) =>
      total + (new Date(block.end).getTime() - new Date(block.start).getTime()) / MS_PER_HOUR,
    0
  );
}

/** Returns null when the change would end the work before its last session starts. */
export function editScheduleEvent(
  event: EditableScheduleEvent,
  change: ScheduleEventChange
): EditableScheduleEvent | null {
  let start = new Date(event.startTime);
  let end = new Date(event.endTime);
  let blocks = event.workBlocks.map((block) => ({
    start: new Date(block.start),
    end: new Date(block.end),
  }));

  if (change.date != null || change.start != null) {
    const nextStart = localDateTime(
      change.date ?? format(start, 'yyyy-MM-dd'),
      change.start ?? format(start, 'HH:mm')
    );
    // Whole days move by calendar, so a clock change does not shift the hours.
    const days = differenceInCalendarDays(nextStart, start);
    const offset = nextStart.getTime() - addDays(start, days).getTime();
    const move = (value: Date) => new Date(addDays(value, days).getTime() + offset);
    start = move(start);
    end = move(end);
    blocks = blocks.map((block) => ({ start: move(block.start), end: move(block.end) }));
  }

  if (change.endDate != null || change.end != null) {
    const nextEnd = localDateTime(
      change.endDate ?? format(end, 'yyyy-MM-dd'),
      change.end ?? format(end, 'HH:mm')
    );
    const last = blocks[blocks.length - 1];
    if (nextEnd <= (last ? last.start : start)) return null;
    end = nextEnd;
    if (last) last.end = nextEnd;
  }

  if (change.hours != null) {
    let remaining = change.hours * MS_PER_HOUR;
    const next: typeof blocks = [];
    for (const block of blocks) {
      if (remaining <= 0) break;
      const length = Math.min(remaining, block.end.getTime() - block.start.getTime());
      next.push({ start: block.start, end: new Date(block.start.getTime() + length) });
      remaining -= length;
    }
    const last = next[next.length - 1];
    if (remaining > 0 && last) last.end = new Date(last.end.getTime() + remaining);
    else if (remaining > 0) next.push({ start, end: new Date(start.getTime() + remaining) });
    blocks = next;
    end = blocks.length > 0 ? blocks[blocks.length - 1].end : start;
  }

  return {
    ...event,
    date: format(start, 'yyyy-MM-dd'),
    startTime: start.toISOString(),
    endTime: end.toISOString(),
    duration: Math.round((end.getTime() - start.getTime()) / 60000),
    workBlocks: blocks.map((block) => ({
      start: block.start.toISOString(),
      end: block.end.toISOString(),
    })),
    ...(change.workerId != null ? { assignedTo: change.workerId } : {}),
    pinned: change.pinned ?? true,
  };
}

/** Hold pinned events in place when the remaining work is scheduled again. */
export function pinScheduledTasks(
  tasks: ProjectSchedulingTask[],
  events: ScheduleEvent[]
): ProjectSchedulingTask[] {
  const pinnedById = new Map(
    events.filter((event) => event.pinned && isEditableScheduleEvent(event)).map((event) => [event.id, event])
  );
  return tasks.map((task) => {
    const event = pinnedById.get(task.id) as EditableScheduleEvent | undefined;
    if (!event) return task;
    return {
      ...task,
      pinned: {
        start: new Date(event.startTime),
        end: new Date(event.endTime),
        workerId: event.assignedTo!,
        workBlocks: event.workBlocks.map((block) => ({
          start: new Date(block.start),
          end: new Date(block.end),
        })),
      },
    };
  });
}
