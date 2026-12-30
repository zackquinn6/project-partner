import { addDays } from 'date-fns';
import { ProjectRun } from '@/interfaces/ProjectRun';
import { autoRegenerateSchedule, type ScheduleRefreshResult } from '@/utils/autoScheduleRegeneration';
import { finishDateFromScheduleEventsBlob, formatEstimatedFinishDate } from '@/utils/estimatedFinishDate';
import type { ProjectRunUpdate } from '@/contexts/ProjectActionsContext';

export type ScheduleDelta = {
  previousFinish: Date | null;
  nextFinish: Date | null;
  previousLabel: string;
  nextLabel: string;
  slipped: boolean;
  daysDelta: number | null;
  summary: string;
  refreshed: ScheduleRefreshResult;
};

function latestFinishFromEvents(scheduleEvents: unknown): Date | null {
  return finishDateFromScheduleEventsBlob(scheduleEvents as Record<string, unknown> | null);
}

/**
 * Reschedule remaining work after a rework or delay and return the old and new finish.
 * Without a saved schedule, only the planned end moves, by the buffer days.
 */
export async function applyScheduleSlip(params: {
  projectRun: ProjectRun;
  completedSteps: Set<string> | string[];
  updateProjectRun: (update: ProjectRunUpdate) => Promise<void> | void;
  bufferDays?: number;
}): Promise<ScheduleDelta | null> {
  const { projectRun, updateProjectRun } = params;
  const completed =
    params.completedSteps instanceof Set
      ? params.completedSteps
      : new Set(params.completedSteps);
  const bufferDays = params.bufferDays ?? 2;

  const previousFinish = latestFinishFromEvents(projectRun.schedule_events);
  const baseTarget = projectRun.planEndDate
    ? new Date(projectRun.planEndDate)
    : previousFinish || addDays(new Date(), 14);
  const slippedTarget = addDays(baseTarget, bufferDays);
  let nextFinish: Date | null = previousFinish;

  const refreshed = await autoRegenerateSchedule({
    projectRun,
    completedSteps: completed,
    updateProjectRun: async (update) => {
      await updateProjectRun((current) => {
        const next = typeof update === 'function' ? update(current) : update;
        nextFinish = latestFinishFromEvents(next.schedule_events);
        return next;
      });
    },
    source: 'slip',
  });
  if (refreshed === 'not-ready') {
    nextFinish = slippedTarget;
    await updateProjectRun((current) => ({ ...current, planEndDate: slippedTarget, updatedAt: new Date() }));
  }

  const previousLabel = previousFinish
    ? formatEstimatedFinishDate(previousFinish)
    : 'N/A';
  const nextLabel = formatEstimatedFinishDate(nextFinish);
  const daysDelta =
    previousFinish && nextFinish
      ? Math.round(
          (nextFinish.getTime() - previousFinish.getTime()) / (1000 * 60 * 60 * 24)
        )
      : bufferDays;

  return {
    refreshed,
    previousFinish,
    nextFinish,
    previousLabel,
    nextLabel,
    slipped: true,
    daysDelta,
    summary: `Schedule updated: ${previousLabel} → ${nextLabel}${
      daysDelta != null
        ? ` (${daysDelta >= 0 ? '+' : ''}${daysDelta} day${Math.abs(daysDelta) === 1 ? '' : 's'})`
        : ''
    }.`,
  };
}
