import { ProjectRun } from '@/interfaces/ProjectRun';
import { Project } from '@/interfaces/Project';
import { Phase } from '@/interfaces/Project';
import { SchedulingEngine } from './schedulingEngine';
import { SchedulingInputs } from '@/interfaces/Scheduling';
import { format, addDays } from 'date-fns';
import { supabase } from '@/integrations/supabase/client';
import {
  applySchedulingPrerequisiteDependencies,
  filterPrerequisitesForDeclinedIfNecessary,
  parsePrerequisites,
  type SchedulingTask,
} from '@/utils/schedulingPrerequisiteDeps';
import { parseCustomizationDecisions } from '@/utils/customizationDecisions';
import { finishDateFromScheduleEventsBlob } from '@/utils/estimatedFinishDate';
import { recordProjectScheduleRevision, type ScheduleRevisionSource } from '@/utils/recordProjectScheduleRevision';
import { isExecutionLearningEnabled } from '@/utils/executionLearningScope';
import {
  blendStepDuration,
  loadStepDurationStats,
  recordScheduleEstimateSnapshot,
} from '@/utils/executionLearning';

/**
 * Checks if a schedule needs to be regenerated (older than 1 day)
 */
export function shouldRegenerateSchedule(projectRun: ProjectRun): boolean {
  const scheduleEvents = projectRun.schedule_events as any;
  
  // If no schedule exists, don't regenerate (user needs to create initial schedule)
  if (!scheduleEvents?.events || !Array.isArray(scheduleEvents.events) || scheduleEvents.events.length === 0) {
    return false;
  }
  
  // Check last generation time
  const lastGeneratedAt = scheduleEvents.lastGeneratedAt;
  if (!lastGeneratedAt) {
    // If no timestamp, assume it needs regeneration (old schedule)
    return true;
  }
  
  const lastGenerated = new Date(lastGeneratedAt);
  const now = new Date();
  const hoursSinceGeneration = (now.getTime() - lastGenerated.getTime()) / (1000 * 60 * 60);
  
  // Regenerate if older than 24 hours
  return hoursSinceGeneration >= 24;
}

/**
 * Automatically regenerates the project schedule.
 * Mirrors ProjectScheduler task deps: within-op space-flow edges + scheduling_prerequisites.
 */
export async function autoRegenerateSchedule(
  projectRun: ProjectRun,
  project: Project,
  workflowPhases: Phase[],
  completedSteps: Set<string>,
  revisionSource: ScheduleRevisionSource = 'auto_regen'
): Promise<boolean> {
  try {
    const scheduleEvents = projectRun.schedule_events as any;
    
    // Get scheduling settings from saved schedule
    const scheduleTempo = scheduleEvents?.scheduleTempo || 'steady';
    const planningMode = scheduleEvents?.planningMode || 'standard';
    const scheduleOptimizationMethod = projectRun.schedule_optimization_method || 'single-piece-flow';
    const teamMembers: any[] = scheduleEvents?.teamMembers || [];
    const globalSettings = scheduleEvents?.globalSettings || { quietHours: { start: '21:00', end: '07:00' } };
    
    // Get target date from project run or default
    const targetDate = projectRun.planEndDate ? new Date(projectRun.planEndDate) : addDays(new Date(), 30);
    const dropDeadDate = addDays(targetDate, 7); // Default buffer

    const templateProjectId = projectRun.projectId || project.id;
    const { data: prereqRow, error: prereqError } = await supabase
      .from('projects')
      .select('scheduling_prerequisites')
      .eq('id', templateProjectId)
      .maybeSingle();
    if (prereqError) {
      console.warn('autoRegenerateSchedule: scheduling_prerequisites load failed', prereqError);
    }
    const schedulingPrerequisites = parsePrerequisites(prereqRow?.scheduling_prerequisites);
    const customization = parseCustomizationDecisions(projectRun.customization_decisions);
    const effectivePrerequisites = filterPrerequisitesForDeclinedIfNecessary(
      schedulingPrerequisites,
      { ...project, phases: workflowPhases },
      customization
    );
    
    // Load spaces with priority and sizing_by_unit
    const { data: spacesData, error: spacesError } = await supabase
      .from('project_run_spaces')
      .select('id, space_name, priority, scale_value, scale_unit, sizing_by_unit')
      .eq('project_run_id', projectRun.id)
      .order('priority', { ascending: true, nullsLast: true } as any);

    if (spacesError) {
      console.error('Error loading spaces for auto-schedule:', spacesError);
      return false;
    }

    const spaces = (spacesData || []).map((space: any) => {
      const relationalSizing = (space.sizing_by_unit && typeof space.sizing_by_unit === 'object') ? space.sizing_by_unit as Record<string, number> : {};
      const sizingValues = Object.keys(relationalSizing).length > 0 ? relationalSizing : (space.scale_value != null && space.scale_unit ? { [space.scale_unit]: space.scale_value } : {});
      return {
        id: space.id,
        space_name: space.space_name,
        priority: space.priority,
        sizingValues
      };
    });
    
    const executionLearningOn = isExecutionLearningEnabled(projectRun, project);
    const tileStats = executionLearningOn ? await loadStepDurationStats(templateProjectId) : new Map();

    // Mid-run pace: ratio of actual/planned from completed steps this run (capped).
    let paceMultiplier = 1;
    if (executionLearningOn) {
      const { data: runtimeRows } = await supabase
        .from('user_projects_runtime')
        .select('started_at, ended_at')
        .eq('project_run_id', projectRun.id)
        .not('started_at', 'is', null)
        .not('ended_at', 'is', null);
      const durations = (runtimeRows || [])
        .map((r) => {
          const s = r.started_at ? new Date(r.started_at).getTime() : NaN;
          const e = r.ended_at ? new Date(r.ended_at).getTime() : NaN;
          if (!Number.isFinite(s) || !Number.isFinite(e) || e <= s) return null;
          return (e - s) / (1000 * 60 * 60);
        })
        .filter((h): h is number => h != null && h > 0 && h < 72);
      if (durations.length >= 2) {
        const median = [...durations].sort((a, b) => a - b)[Math.floor(durations.length / 2)];
        // Soft signal only: stretch remaining work when this run is slow (0.85-1.35).
        paceMultiplier = Math.min(1.35, Math.max(0.85, 1 + (median - 2) * 0.05));
      }
    }

    // Build tasks from remaining steps (parity with ProjectScheduler)
    const tasks: SchedulingTask[] = [];
    const spacesByPriority = [...spaces].sort((a, b) => (a.priority || 999) - (b.priority || 999));
    const multiSpace = spacesByPriority.length > 1;
    const flywheelSnapshots: {
      stepId: string;
      taskId: string;
      theoretical: { low: number; medium: number; high: number };
      blended: ReturnType<typeof blendStepDuration>['plan'];
      selectedHours: number;
      contingencyHours: number;
      tempo: string;
    }[] = [];

    const pushFlywheelTask = (
      task: SchedulingTask,
      theoretical: { low: number; medium: number; high: number },
      stepId: string
    ) => {
      if (!executionLearningOn || task.isCalendarWait) {
        tasks.push(task);
        return;
      }
      const { plan, selectedHours, contingencyHours } = blendStepDuration(
        theoretical,
        tileStats,
        stepId,
        scheduleTempo
      );
      const pacedHours = selectedHours * paceMultiplier;
      const pacedContingency = contingencyHours * paceMultiplier;
      tasks.push({
        ...task,
        estimatedHours: pacedHours,
        confidence: plan.confidence,
        percentileContingencyHours: pacedContingency,
        sokLevel: plan.sok.level,
        p50Hours: plan.p50 * paceMultiplier,
        p80Hours: plan.p80 * paceMultiplier,
        empiricalWeight: plan.sok.weight,
        minContiguousHours: Math.min(plan.buckets.medium * paceMultiplier, 2),
      });
      flywheelSnapshots.push({
        stepId,
        taskId: task.id,
        theoretical,
        blended: plan,
        selectedHours: pacedHours,
        contingencyHours: pacedContingency,
        tempo: scheduleTempo,
      });
    };

    workflowPhases.forEach(phase => {
      phase.operations.forEach(operation => {
        const steps = operation.steps || [];
        steps.forEach((step, stepIndex) => {
          if (completedSteps.has(step.id)) return;

          const timeEstimation = step.timeEstimation;
          const baseLow = timeEstimation?.variableTime?.low || 1;
          const baseMed = timeEstimation?.variableTime?.medium || 2;
          const baseHigh = timeEstimation?.variableTime?.high || 3;

          if (multiSpace) {
            spacesByPriority.forEach((space, spaceIndex) => {
              const spacePriority = space.priority || spaceIndex + 1;

              let adjustedLow = baseLow;
              let adjustedMed = baseMed;
              let adjustedHigh = baseHigh;

              if (step.scalingUnit && space.sizingValues) {
                const sizeValue = space.sizingValues[step.scalingUnit];
                if (sizeValue) {
                  adjustedLow = baseLow * sizeValue;
                  adjustedMed = baseMed * sizeValue;
                  adjustedHigh = baseHigh * sizeValue;
                }
              }

              const selectedTimeEstimate = scheduleTempo === 'fast_track' ? adjustedLow :
                                          scheduleTempo === 'extended' ? adjustedHigh :
                                          adjustedMed;

              const dependencies: string[] = [];
              if (scheduleOptimizationMethod === 'single-piece-flow') {
                if (stepIndex > 0) {
                  dependencies.push(`${operation.id}-step-${stepIndex - 1}-space-${space.id}`);
                } else if (stepIndex === 0 && spaceIndex > 0) {
                  const prevSpace = spacesByPriority[spaceIndex - 1];
                  if (steps.length > 0) {
                    dependencies.push(
                      `${operation.id}-step-${steps.length - 1}-space-${prevSpace.id}`
                    );
                  }
                }
              } else if (spaceIndex > 0) {
                const prevSpace = spacesByPriority[spaceIndex - 1];
                dependencies.push(`${operation.id}-step-${stepIndex}-space-${prevSpace.id}`);
              } else if (spaceIndex === 0 && stepIndex > 0) {
                const lastSpace = spacesByPriority[spacesByPriority.length - 1];
                dependencies.push(
                  `${operation.id}-step-${stepIndex - 1}-space-${lastSpace.id}`
                );
              }

              pushFlywheelTask(
                {
                  id: `${operation.id}-step-${stepIndex}-space-${space.id}`,
                  title: `${step.step} - ${space.space_name}`,
                  estimatedHours: selectedTimeEstimate,
                  minContiguousHours: step.workersNeeded === 0 ? 0 : Math.min(adjustedMed, 2),
                  isCalendarWait: step.workersNeeded === 0,
                  dependencies,
                  tags: [`space:${space.id}`, `priority:${spacePriority}`, `phase:${phase.id}`, `workers:${step.workersNeeded}`],
                  confidence: 0.7,
                  phaseId: phase.id,
                  operationId: operation.id,
                  stepId: step.id,
                  metadata: {
                    spaceId: space.id,
                    spacePriority,
                    workersNeeded: step.workersNeeded
                  }
                } as SchedulingTask,
                { low: adjustedLow, medium: adjustedMed, high: adjustedHigh },
                step.id
              );
            });
            return;
          }

          // Single space or no spaces — same task ids as ProjectScheduler
          const space = spacesByPriority[0];
          let adjustedLow = baseLow;
          let adjustedMed = baseMed;
          let adjustedHigh = baseHigh;

          if (step.scalingUnit && space?.sizingValues) {
            const sizeValue = space.sizingValues[step.scalingUnit];
            if (sizeValue) {
              adjustedLow = baseLow * sizeValue;
              adjustedMed = baseMed * sizeValue;
              adjustedHigh = baseHigh * sizeValue;
            }
          }

          const selectedTimeEstimate = scheduleTempo === 'fast_track' ? adjustedLow :
                                      scheduleTempo === 'extended' ? adjustedHigh :
                                      adjustedMed;

          const dependencies: string[] = [];
          if (stepIndex > 0) {
            dependencies.push(`${operation.id}-step-${stepIndex - 1}`);
          }

          pushFlywheelTask(
            {
              id: `${operation.id}-step-${stepIndex}`,
              title: step.step,
              estimatedHours: selectedTimeEstimate,
              minContiguousHours: step.workersNeeded === 0 ? 0 : Math.min(adjustedMed, 2),
              isCalendarWait: step.workersNeeded === 0,
              dependencies,
              tags: [`phase:${phase.id}`, `workers:${step.workersNeeded}`],
              confidence: 0.7,
              phaseId: phase.id,
              operationId: operation.id,
              stepId: step.id,
              metadata: {
                workersNeeded: step.workersNeeded,
                ...(space ? { spaceId: space.id, spacePriority: space.priority || 1 } : {})
              }
            } as SchedulingTask,
            { low: adjustedLow, medium: adjustedMed, high: adjustedHigh },
            step.id
          );
        });
      });
    });

    const tasksWithPrereqs = applySchedulingPrerequisiteDependencies(
      tasks,
      effectivePrerequisites,
      { ...project, phases: workflowPhases }
    );
    
    // Sort tasks by space priority
    const sortedTasks = [...tasksWithPrereqs].sort((a, b) => {
      const aMetadata = a.metadata as { spacePriority?: number } | undefined;
      const bMetadata = b.metadata as { spacePriority?: number } | undefined;
      if (aMetadata && bMetadata) {
        return (aMetadata.spacePriority || 999) - (bMetadata.spacePriority || 999);
      }
      if (aMetadata) return -1;
      if (bMetadata) return 1;
      return 0;
    });
    
    // Convert team members to workers format
    const workers = teamMembers.map(tm => ({
      id: tm.id || '1',
      name: tm.name || 'You',
      type: (tm.type || 'owner') as 'owner' | 'helper',
      skillLevel: (tm.skillLevel || 'intermediate') as 'novice' | 'intermediate' | 'expert',
      maxTotalHours: tm.maxTotalHours || 40,
      weekendsOnly: tm.weekendsOnly || false,
      weekdaysAfterFivePm: tm.weekdaysAfterFivePm || false,
      workingHours: tm.workingHours || { start: '09:00', end: '17:00' },
      availability: [{
        start: new Date(),
        end: addDays(new Date(), 90),
        workerId: tm.id || '1',
        isAvailable: true
      }]
    }));
    
    // If no team members, create default owner
    if (workers.length === 0) {
      workers.push({
        id: '1',
        name: 'You',
        type: 'owner',
        skillLevel: 'intermediate',
        maxTotalHours: 40,
        weekendsOnly: false,
        weekdaysAfterFivePm: false,
        workingHours: { start: '09:00', end: '17:00' },
        availability: [{
          start: new Date(),
          end: addDays(new Date(), 90),
          workerId: '1',
          isAvailable: true
        }]
      });
    }
    
    // Create scheduling inputs
    const schedulingInputs: SchedulingInputs = {
      targetCompletionDate: targetDate,
      dropDeadDate: dropDeadDate,
      timezone: Intl.DateTimeFormat().resolvedOptions().timeZone,
      tasks: sortedTasks,
      workers: workers,
      siteConstraints: {
        allowedWorkHours: {
          weekdays: { start: '07:00', end: '21:00' },
          weekends: { start: '07:00', end: '21:00' }
        },
        weekendsOnly: false,
        allowNightWork: false,
        noiseCurfew: globalSettings.quietHours?.start || '21:00'
      },
      blackoutDates: [],
      scheduleTempo: scheduleTempo,
      preferHelpers: teamMembers.some(tm => tm.type === 'helper'),
      mode: planningMode,
      scheduleOptimizationMethod: scheduleOptimizationMethod
    } as any;
    
    // Compute schedule
    const schedulingEngine = new SchedulingEngine();
    const result = schedulingEngine.computeSchedule(schedulingInputs);
    
    // Save the regenerated schedule
    const confirmedTasks = result.scheduledTasks.filter((task) => task.status === 'confirmed');
    const regeneratedScheduleEvents = {
      events: confirmedTasks.map(task => ({
        id: task.taskId,
        date: format(task.startTime, 'yyyy-MM-dd'),
        phaseId: sortedTasks.find(t => t.id === task.taskId)?.phaseId || '',
        operationId: sortedTasks.find(t => t.id === task.taskId)?.operationId || '',
        duration: Math.round((task.endTime.getTime() - task.startTime.getTime()) / 60000),
        notes: sortedTasks.find(t => t.id === task.taskId)?.title || '',
        assignedTo: (task as any).assignedTo || ''
      })),
      teamMembers: teamMembers,
      globalSettings: globalSettings,
      scheduleTempo: scheduleTempo,
      planningMode: planningMode,
      lastGeneratedAt: new Date().toISOString() // Store generation timestamp
    };

    const finishAt = finishDateFromScheduleEventsBlob(regeneratedScheduleEvents);
    const firstScheduleFinishAt =
      projectRun.firstScheduleFinishAt ?? finishAt ?? undefined;

    const updatedProjectRun = {
      ...projectRun,
      schedule_events: regeneratedScheduleEvents,
      firstScheduleFinishAt,
      calendar_integration: {
        scheduledDays: confirmedTasks.reduce((acc, task) => {
          const dateKey = format(task.startTime, 'yyyy-MM-dd');
          if (!acc[dateKey]) {
            acc[dateKey] = {
              date: dateKey,
              timeSlots: []
            };
          }
          acc[dateKey].timeSlots.push({
            startTime: format(task.startTime, 'HH:mm'),
            endTime: format(task.endTime, 'HH:mm'),
            phaseId: sortedTasks.find(t => t.id === task.taskId)?.phaseId,
            operationId: sortedTasks.find(t => t.id === task.taskId)?.operationId
          });
          return acc;
        }, {} as Record<string, any>),
        preferences: {
          preferredStartTime: '09:00',
          maxHoursPerDay: 8,
          preferredDays: [1, 2, 3, 4, 5, 6, 0]
        }
      }
    };
    
    // Update project run in database
    const updatePayload: {
      schedule_events: typeof regeneratedScheduleEvents;
      calendar_integration: typeof updatedProjectRun.calendar_integration;
      first_schedule_finish_at?: string;
    } = {
      schedule_events: updatedProjectRun.schedule_events,
      calendar_integration: updatedProjectRun.calendar_integration,
    };
    if (!projectRun.firstScheduleFinishAt && firstScheduleFinishAt) {
      updatePayload.first_schedule_finish_at = firstScheduleFinishAt.toISOString();
    }

    const { error } = await supabase
      .from('project_runs')
      .update(updatePayload)
      .eq('id', projectRun.id);
    
    if (error) {
      console.error('Error saving auto-regenerated schedule:', error);
      return false;
    }

    await recordProjectScheduleRevision({
      projectRunId: projectRun.id,
      scheduleEvents: regeneratedScheduleEvents,
      source: revisionSource,
      currentFirstScheduleFinishAt: projectRun.firstScheduleFinishAt,
      planningCompletedAt: projectRun.planningCompletedAt,
    });

    if (executionLearningOn && flywheelSnapshots.length > 0) {
      void recordScheduleEstimateSnapshot({
        projectRun,
        project,
        tempo: scheduleTempo,
        estimates: flywheelSnapshots,
        source: revisionSource === 'slip' ? 'slip' : 'auto_regen',
      });
    }
    
    // Dispatch refresh event
    window.dispatchEvent(new CustomEvent('project-scheduler-updated', {
      detail: { projectRunId: projectRun.id }
    }));
    return true;
  } catch (error) {
    console.error('Error auto-regenerating schedule:', error);
    return false;
  }
}
