import { ProjectRun } from '@/interfaces/ProjectRun';
import { format } from 'date-fns';
import { parseCalendarDate } from '@/utils/calendarDate';


/**
 * Formats estimated finish date for display
 * Shows both "in x days" and actual date, e.g. "in 5 days on Nov 27"
 */
export function formatEstimatedFinishDate(date: Date | null): string {
  if (!date) return 'N/A';
  
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const finishDate = new Date(date);
  finishDate.setHours(0, 0, 0, 0);
  
  const diffDays = Math.ceil((finishDate.getTime() - today.getTime()) / (1000 * 60 * 60 * 24));
  const formattedDate = format(finishDate, 'MMM d');
  
  if (diffDays < 0) {
    return `Overdue (${formattedDate})`;
  } else if (diffDays === 0) {
    return `Today (${formattedDate})`;
  } else if (diffDays === 1) {
    return `Tomorrow (${formattedDate})`;
  } else if (diffDays < 7) {
    return `In ${diffDays} days on ${formattedDate}`;
  } else if (diffDays < 30) {
    const weeks = Math.floor(diffDays / 7);
    return `In ${weeks} week${weeks > 1 ? 's' : ''} on ${formattedDate}`;
  } else {
    return `In ${diffDays} days on ${formattedDate}`;
  }
}


/** True when Project Scheduler has produced at least one schedule event. */
export function hasActiveProjectSchedule(projectRun: ProjectRun | null | undefined): boolean {
  const events = projectRun?.schedule_events?.events;
  return Array.isArray(events) && events.length > 0;
}

/** Latest end datetime from a schedule_events blob. */
export function finishDateFromScheduleEventsBlob(
  scheduleEvents:
    | ProjectRun['schedule_events']
    | { events?: Array<{ date?: string; duration?: number; endTime?: string }> }
    | Record<string, unknown>
    | null
    | undefined,
): Date | null {
  const blob = scheduleEvents as {
    events?: unknown;
    teamMembers?: Array<{ id?: string; name?: string; workingHours?: { start?: string } }>;
  } | null | undefined;
  const events = blob?.events;
  if (!Array.isArray(events) || events.length === 0) return null;

  const endDates = events
    .map((event: { date?: string; duration?: number; startTime?: string; endTime?: string; assignedTo?: string }) => {
      if (event.endTime) return new Date(event.endTime);
      if (event.date) {
        if (event.startTime) {
          const d = new Date(event.startTime);
          if (typeof event.duration === 'number' && !Number.isNaN(event.duration)) {
            d.setMinutes(d.getMinutes() + event.duration);
          }
          return d;
        }
        if (/^\d{4}-\d{2}-\d{2}$/.test(event.date)) {
          const d = parseCalendarDate(event.date);
          if (typeof event.duration === 'number' && !Number.isNaN(event.duration)) {
            // Older schedules stored only the start day. Use the saved team hours
            // to place work that can extend across calendar days.
            const team = Array.isArray(blob?.teamMembers) ? blob.teamMembers : [];
            const worker = event.assignedTo
              ? team.find((member) => member.id === event.assignedTo || member.name === event.assignedTo)
              : team.length === 1
                ? team[0]
                : undefined;
            const start = worker?.workingHours?.start;
            if (start) {
              const [hours, minutes] = start.split(':').map(Number);
              d.setHours(hours, minutes, 0, 0);
            }
            d.setMinutes(d.getMinutes() + event.duration);
          }
          return d;
        }
        const d = new Date(event.date);
        if (typeof event.duration === 'number' && !Number.isNaN(event.duration)) {
          d.setMinutes(d.getMinutes() + event.duration);
        }
        return d;
      }
      return null;
    })
    .filter((d): d is Date => d !== null && !Number.isNaN(d.getTime()));

  if (endDates.length === 0) return null;
  return endDates.reduce((latest, d) => (d > latest ? d : latest));
}

/** Latest end datetime from saved Project Scheduler events (current / latest blob). */
export function finishDateFromScheduleEvents(
  projectRun: ProjectRun | null | undefined,
): Date | null {
  return finishDateFromScheduleEventsBlob(projectRun?.schedule_events);
}

/** Goal Finish for workflow chrome: the completion date chosen at kickoff. */
export function goalFinishDateFromProjectRun(
  projectRun: ProjectRun | null | undefined,
): Date | null {
  if (!projectRun?.initial_timeline) return null;
  return parseCalendarDate(projectRun.initial_timeline);
}

/** Compact calendar label for Goal Finish (no relative phrasing). */
export function formatGoalFinishDate(date: Date | null | undefined): string | null {
  if (!date || Number.isNaN(date.getTime())) return null;
  return format(date, 'MMM d, yyyy');
}

/** On-plan when the estimate is on or before the kickoff goal; otherwise how far past it. */
export function formatPlanStatus(
  estimatedFinish: Date | null | undefined,
  goalFinish: Date | null | undefined,
): string | null {
  if (!estimatedFinish || Number.isNaN(estimatedFinish.getTime())) return null;
  if (!goalFinish || Number.isNaN(goalFinish.getTime())) return null;
  const estimatedDay = new Date(
    estimatedFinish.getFullYear(),
    estimatedFinish.getMonth(),
    estimatedFinish.getDate(),
  );
  const goalDay = new Date(
    goalFinish.getFullYear(),
    goalFinish.getMonth(),
    goalFinish.getDate(),
  );
  const diffDays = Math.round(
    (estimatedDay.getTime() - goalDay.getTime()) / 86_400_000,
  );
  if (diffDays <= 0) return 'On-plan';
  if (diffDays === 1) return 'Off-goal by 1 day';
  return `Off-goal by ${diffDays} days`;
}

