import type { ScheduledTask } from '@/interfaces/Scheduling';
import { calendarDateKey } from '@/utils/calendarDate';

const MS_PER_HOUR = 60 * 60 * 1000;

/** One line on a day: a work session, or a wait listed on the day it starts. */
export interface ScheduleEntry {
  task: ScheduledTask;
  start: Date;
  end: Date;
  /** Hands-on hours in this session. Zero for waits. */
  hours: number;
  isWait: boolean;
}

/** Confirmed work split into sessions, in time order. */
export function scheduleEntries(tasks: ScheduledTask[]): ScheduleEntry[] {
  return tasks
    .filter((task) => task.status === 'confirmed')
    .flatMap((task): ScheduleEntry[] =>
      task.workBlocks.length > 0
        ? task.workBlocks.map((block) => ({
            task,
            start: block.start,
            end: block.end,
            hours: (block.end.getTime() - block.start.getTime()) / MS_PER_HOUR,
            isWait: false,
          }))
        : [{ task, start: task.startTime, end: task.endTime, hours: 0, isWait: task.isWait }]
    )
    .sort((a, b) => a.start.getTime() - b.start.getTime());
}

/** Sessions keyed by local YYYY-MM-DD. */
export function scheduleEntriesByDay(tasks: ScheduledTask[]): Record<string, ScheduleEntry[]> {
  const byDay: Record<string, ScheduleEntry[]> = {};
  for (const entry of scheduleEntries(tasks)) {
    (byDay[calendarDateKey(entry.start)] ??= []).push(entry);
  }
  return byDay;
}

/** Hands-on hours, leaving out nights, time off, and waits. */
export function scheduledWorkHours(tasks: ScheduledTask[]): number {
  return scheduleEntries(tasks).reduce((total, entry) => total + entry.hours, 0);
}
