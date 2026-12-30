import type { Project } from '@/interfaces/Project';
import type { ProjectRun } from '@/interfaces/ProjectRun';
import type { SchedulingInputs } from '@/interfaces/Scheduling';
import type { ProjectRunUpdate } from '@/contexts/ProjectActionsContext';
import { supabase } from '@/integrations/supabase/client';
import { buildSchedulingTasks, scheduleEventsFromResult } from '@/utils/buildSchedulingTasks';
import { collectMemberBlackoutDates, toEngineWorker } from '@/utils/buildWorkerAvailability';
import { parseCalendarDate } from '@/utils/calendarDate';
import { parseCustomizationDecisions } from '@/utils/customizationDecisions';
import { finishDateFromScheduleEventsBlob } from '@/utils/estimatedFinishDate';
import {
  loadStepDurationStats,
  recordScheduleEstimateSnapshot,
  type StepEstimateSnapshot,
} from '@/utils/executionLearning';
import { isExecutionLearningEnabled } from '@/utils/executionLearningScope';
import { recordProjectScheduleRevision, type ScheduleRevisionSource } from '@/utils/recordProjectScheduleRevision';
import { reportUserFacingError } from '@/utils/errorReporting';
import {
  filterPrerequisitesForDeclinedIfNecessary,
  parsePrerequisites,
} from '@/utils/schedulingPrerequisiteDeps';
import { pinScheduledTasks } from '@/utils/scheduleEventEdits';
import { SchedulingEngine } from '@/utils/schedulingEngine';
import { usHolidaysInRange } from '@/utils/usHolidays';

/**
 * Checks if a schedule needs to be regenerated (older than 1 day)
 */
export function shouldRegenerateSchedule(projectRun: ProjectRun): boolean {
  const scheduleEvents = projectRun.schedule_events;

  // The homeowner makes the first schedule.
  if (!scheduleEvents || !Array.isArray(scheduleEvents.events) || scheduleEvents.events.length === 0) {
    return false;
  }
  if (!scheduleEvents.lastGeneratedAt) return true;

  const hoursSinceGeneration =
    (Date.now() - new Date(scheduleEvents.lastGeneratedAt).getTime()) / (1000 * 60 * 60);
  return hoursSinceGeneration >= 24;
}

/**
 * - updated: remaining work was rescheduled and saved
 * - does-not-fit: remaining work runs past the latest acceptable date, so the saved schedule was kept
 * - not-ready: no saved schedule, dates, or remaining work to schedule
 * - failed: reported to the homeowner
 */
export type ScheduleRefreshResult = 'updated' | 'does-not-fit' | 'not-ready' | 'failed';

/** Pace of this run so far. Soft signal only: remaining work stretches between 0.85 and 1.35. */
export async function loadPaceMultiplier(projectRunId: string): Promise<number> {
  const { data, error } = await supabase
    .from('user_projects_runtime')
    .select('started_at, ended_at')
    .eq('project_run_id', projectRunId)
    .not('started_at', 'is', null)
    .not('ended_at', 'is', null);
  if (error) throw error;

  const durations = data
    .map((row) => (new Date(row.ended_at!).getTime() - new Date(row.started_at!).getTime()) / (1000 * 60 * 60))
    .filter((hours) => hours > 0 && hours < 72)
    .sort((a, b) => a - b);
  if (durations.length < 2) return 1;
  const median = durations[Math.floor(durations.length / 2)];
  return Math.min(1.35, Math.max(0.85, 1 + (median - 2) * 0.05));
}

/**
 * Reschedule remaining work with the homeowner's saved schedule settings, starting now.
 * Uses the same tasks, availability, and dates as the Schedule window.
 */
export async function autoRegenerateSchedule(params: {
  projectRun: ProjectRun;
  completedSteps: Set<string>;
  updateProjectRun: (update: ProjectRunUpdate) => Promise<void> | void;
  source: ScheduleRevisionSource;
}): Promise<ScheduleRefreshResult> {
  const { projectRun, completedSteps, updateProjectRun, source } = params;
  try {
    const saved = projectRun.schedule_events;
    const method = projectRun.schedule_optimization_method;
    if (
      !saved?.events?.length ||
      !saved.teamMembers?.length ||
      !saved.scheduleTempo ||
      !saved.planningMode ||
      !saved.globalSettings?.quietHours ||
      !method
    ) {
      return 'not-ready';
    }

    const [runResult, prerequisiteResult, spacesResult] = await Promise.all([
      supabase
        .from('project_runs')
        .select('initial_timeline, latest_acceptable_date')
        .eq('id', projectRun.id)
        .single(),
      supabase
        .from('projects')
        .select('scheduling_prerequisites')
        .eq('id', projectRun.projectId)
        .maybeSingle(),
      supabase
        .from('project_run_spaces')
        .select('id, space_name, priority, scale_value, scale_unit, sizing_by_unit')
        .eq('project_run_id', projectRun.id)
        .order('priority', { ascending: true, nullsFirst: false }),
    ]);
    if (runResult.error) throw runResult.error;
    if (prerequisiteResult.error) throw prerequisiteResult.error;
    if (spacesResult.error) throw spacesResult.error;

    const { initial_timeline: goal, latest_acceptable_date: latest } = runResult.data;
    if (!goal || !latest) return 'not-ready';

    // A run carries its own phases and scaling unit, so it is the project being scheduled.
    const project = projectRun as unknown as Project;
    const executionLearningOn = isExecutionLearningEnabled(projectRun);
    const tasks = buildSchedulingTasks({
      project,
      projectRun,
      completedSteps,
      spaces: spacesResult.data.map((space) => {
        const sizes = space.sizing_by_unit;
        return {
          id: space.id,
          space_name: space.space_name,
          priority: space.priority,
          scaleValue: space.scale_value,
          scaleUnit: space.scale_unit,
          sizingValues:
            sizes && typeof sizes === 'object' && !Array.isArray(sizes)
              ? (sizes as Record<string, number>)
              : undefined,
        };
      }),
      scheduleOptimizationMethod: method,
      scheduleTempo: saved.scheduleTempo,
      prerequisites: filterPrerequisitesForDeclinedIfNecessary(
        parsePrerequisites(prerequisiteResult.data?.scheduling_prerequisites),
        project,
        parseCustomizationDecisions(projectRun.customization_decisions)
      ),
      executionLearningOn,
      stepStats: executionLearningOn ? await loadStepDurationStats(projectRun.projectId) : new Map(),
      paceMultiplier: executionLearningOn ? await loadPaceMultiplier(projectRun.id) : 1,
    });
    if (tasks.length === 0) return 'not-ready';

    const rangeStart = new Date();
    rangeStart.setHours(0, 0, 0, 0);
    const goalDate = parseCalendarDate(goal);
    const latestDate = parseCalendarDate(latest);
    const rangeEnd = new Date(latestDate);
    rangeEnd.setHours(23, 59, 59, 0);

    const holidays = saved.globalSettings.noWorkOnHolidays
      ? usHolidaysInRange(rangeStart, rangeEnd).map((holiday) => holiday.date)
      : [];
    const blackouts = [...new Set([...holidays, ...collectMemberBlackoutDates(saved.teamMembers)])];
    const { quietHours } = saved.globalSettings;
    const workHours = { start: quietHours.end, end: quietHours.start };

    const inputs: SchedulingInputs = {
      targetCompletionDate: goalDate,
      dropDeadDate: latestDate,
      timezone: Intl.DateTimeFormat().resolvedOptions().timeZone,
      tasks: pinScheduledTasks(tasks, saved.events),
      workers: saved.teamMembers.map((member) =>
        toEngineWorker(member, rangeStart, rangeEnd, holidays)
      ),
      siteConstraints: {
        allowedWorkHours: { weekdays: workHours, weekends: workHours },
        weekendsOnly: saved.teamMembers.every((member) => member.weekendsOnly === true),
        allowNightWork: saved.globalSettings.allowNightWork === true,
        noiseCurfew: quietHours.start,
        lunchDuration: saved.lunchDuration,
      },
      blackoutDates: blackouts.map((ymd) => parseCalendarDate(ymd)),
      scheduleTempo: saved.scheduleTempo,
      preferHelpers: saved.teamMembers.some((member) => member.type === 'helper'),
      mode: saved.planningMode,
      scheduleOptimizationMethod: method,
    };

    const result = new SchedulingEngine().computeSchedule(inputs);
    if (result.scheduledTasks.length === 0) {
      throw new Error(result.warnings.join(' '));
    }
    // A partly placed schedule would drop steps, so the saved one stays until the dates change.
    if (result.scheduledTasks.some((task) => task.status === 'conflict')) return 'does-not-fit';

    const scheduleEvents = {
      ...saved,
      events: scheduleEventsFromResult(result, tasks),
      lastGeneratedAt: new Date().toISOString(),
    };
    const finishAt = finishDateFromScheduleEventsBlob(scheduleEvents);
    if (!finishAt) throw new Error('The regenerated schedule has no finish date.');

    await updateProjectRun((current) =>
      current.id === projectRun.id
        ? {
            ...current,
            schedule_events: scheduleEvents,
            planEndDate: finishAt,
            firstScheduleFinishAt: current.planningCompletedAt
              ? (current.firstScheduleFinishAt ?? finishAt)
              : finishAt,
          }
        : current
    );

    await recordProjectScheduleRevision({
      projectRunId: projectRun.id,
      scheduleEvents,
      source,
      currentFirstScheduleFinishAt: projectRun.firstScheduleFinishAt,
      planningCompletedAt: projectRun.planningCompletedAt,
    });

    if (executionLearningOn) {
      const estimates: StepEstimateSnapshot[] = tasks.flatMap((task) =>
        task.metadata.flywheelPlan
          ? [
              {
                stepId: task.stepId!,
                taskId: task.id,
                theoretical: task.metadata.theoretical,
                blended: task.metadata.flywheelPlan,
                selectedHours: task.estimatedHours,
                contingencyHours: task.percentileContingencyHours!,
                tempo: saved.scheduleTempo!,
              },
            ]
          : []
      );
      void recordScheduleEstimateSnapshot({
        projectRun,
        project,
        tempo: saved.scheduleTempo,
        estimates,
        source: source === 'slip' ? 'slip' : 'auto_regen',
      });
    }

    window.dispatchEvent(
      new CustomEvent('project-scheduler-updated', { detail: { projectRunId: projectRun.id } })
    );
    return 'updated';
  } catch (error) {
    await reportUserFacingError({
      source: 'project_schedule',
      operation: 'auto_regenerate_schedule',
      projectRunId: projectRun.id,
      error,
      userMessage: 'Your schedule could not be updated, so its dates are unchanged.',
      notificationTitle: 'Schedule not updated',
    });
    return 'failed';
  }
}
