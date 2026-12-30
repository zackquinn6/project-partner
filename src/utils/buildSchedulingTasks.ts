import type { Phase, Project, WorkflowStep } from '@/interfaces/Project';
import type { ProjectRun } from '@/interfaces/ProjectRun';
import type { ScheduleTempo, SchedulingResult } from '@/interfaces/Scheduling';
import { format } from 'date-fns';
import type { EmpiricalDurationStats } from '@/utils/durationStatistics';
import { blendStepDuration } from '@/utils/executionLearning';
import { enforceStandardPhaseOrdering } from '@/utils/phaseOrderingUtils';
import { getStepCompletionKey, isStepCompleted } from '@/utils/projectUtils';
import {
  DEFAULT_QUALITY_GOAL,
  filterPhasesForQualityGoal,
  parseQualityGoalColumn,
} from '@/utils/qualityGoal';
import {
  applySchedulingPrerequisiteDependencies,
  type SchedulingTask,
} from '@/utils/schedulingPrerequisiteDeps';

export interface SchedulingSpace {
  id: string;
  space_name: string;
  priority: number | null;
  scaleValue?: number | null;
  scaleUnit?: string | null;
  sizingValues?: Record<string, number>;
}

type Hours = { low: number; medium: number; high: number };

export type ProjectSchedulingTask = SchedulingTask & {
  metadata: {
    spaceId?: string;
    spacePriority?: number;
    workersNeeded?: number;
    isFixedStep: boolean;
    phaseScalingUnit: string;
    isIncorporatedPhase: boolean;
    theoretical: Hours;
    flywheelPlan?: ReturnType<typeof blendStepDuration>['plan'];
  };
};

interface BuildSchedulingTasksParams {
  /** Every phase on the run. Steps outside the quality goal are left out here, not by the caller. */
  project: Project;
  projectRun: ProjectRun;
  completedSteps: Set<string>;
  spaces: SchedulingSpace[];
  scheduleOptimizationMethod: 'single-piece-flow' | 'batch-flow';
  scheduleTempo: ScheduleTempo;
  prerequisites: Record<string, string[]>;
  executionLearningOn: boolean;
  stepStats: Map<string, EmpiricalDurationStats>;
  /** Stretch for remaining work on a run that is going slower or faster than planned. */
  paceMultiplier: number;
}

/** Space sizes keyed with and without the "per " prefix, matching how units are stored. */
function spaceSizes(space: SchedulingSpace): Record<string, number> {
  const sizes: Record<string, number> = { ...(space.sizingValues || {}) };
  if (space.scaleValue !== null && space.scaleValue !== undefined && space.scaleUnit) {
    const withPrefix = space.scaleUnit.startsWith('per ') ? space.scaleUnit : `per ${space.scaleUnit}`;
    sizes[withPrefix] = space.scaleValue;
    sizes[space.scaleUnit] = space.scaleValue;
  }
  return sizes;
}

/** A step can start only when its slowest material has arrived. */
function materialLeadTimeDays(step: WorkflowStep, projectRun: ProjectRun): number {
  const leadTimes = projectRun.shopping_checklist_data?.materialLeadTimes;
  if (!leadTimes || !Array.isArray(step.materials)) return 0;
  return step.materials.reduce((longest, material) => {
    const days = leadTimes[material.id || material.name];
    return typeof days === 'number' && days > longest ? days : longest;
  }, 0);
}

function phaseScalingUnit(phase: Phase, project: Project): string {
  if (phase.isLinked && phase.sourceScalingUnit) {
    return phase.sourceScalingUnit.replace('per ', '');
  }
  if (!project.scalingUnit) throw new Error('Project scaling unit is missing');
  return project.scalingUnit.replace('per ', '');
}

/**
 * Remaining work for a run as scheduler tasks. The Schedule window and automatic updates both use
 * this, so a schedule refreshed in the background matches one made by hand.
 *
 * Task ids carry the step's position in its full operation, so hidden or finished steps never
 * renumber the others. Work that waited on a left-out step waits on whatever that step waited on.
 */
export function buildSchedulingTasks({
  project,
  projectRun,
  completedSteps,
  spaces,
  scheduleOptimizationMethod,
  scheduleTempo,
  prerequisites,
  executionLearningOn,
  stepStats,
  paceMultiplier,
}: BuildSchedulingTasksParams): ProjectSchedulingTask[] {
  const tasks: ProjectSchedulingTask[] = [];
  const leftOut = new Set<string>();

  const phases = enforceStandardPhaseOrdering(project.phases);
  const qualityGoal =
    parseQualityGoalColumn(projectRun.initial_quality_goal) ?? DEFAULT_QUALITY_GOAL;
  const stepsInGoal = new Set(
    filterPhasesForQualityGoal(phases, qualityGoal, completedSteps).flatMap((phase) =>
      phase.operations.flatMap((operation) => operation.steps.map((step) => step.id))
    )
  );

  const multiplier = (projectRun.scalingFactor || 1) * (projectRun.skillLevelMultiplier || 1);
  const runSize = parseFloat(String(projectRun.initial_sizing ?? projectRun.projectSize ?? ''));
  const multiSpace = spaces.length > 1;
  const priorityOf = (space: SchedulingSpace) => space.priority || 999;

  const sizeForSpace = (space: SchedulingSpace, unit: string): number | undefined => {
    const sizes = spaceSizes(space);
    return sizes[unit] || sizes[`per ${unit}`];
  };

  const addTask = (
    phase: Phase,
    operationId: string,
    step: WorkflowStep,
    id: string,
    dependencies: string[],
    size: number | undefined,
    space: SchedulingSpace | null
  ) => {
    const unit = phaseScalingUnit(phase, project);
    const isFixedStep =
      step.stepType === 'prime' || step.stepType === 'quality_control_non_scaled' || !step.stepType;
    const scale = (isFixedStep ? 1 : size || 0) * multiplier;
    const base = step.timeEstimation?.variableTime;
    const theoretical: Hours = {
      low: (base?.low || 0) * scale,
      medium: (base?.medium || 0) * scale,
      high: (base?.high || 0) * scale,
    };

    const completionSpace = space ?? (spaces.length === 1 ? spaces[0] : null);
    if (!stepsInGoal.has(step.id) || isStepCompleted(completedSteps, step.id, completionSpace?.id)) {
      leftOut.add(id);
    }

    const plannedHours = projectRun.step_hours_overrides?.[getStepCompletionKey(step.id, space?.id)];
    const isOverridden = plannedHours !== undefined;
    // A wait set to zero is skipped. A wait with no time on record still needs one.
    const isCalendarWait = step.workersNeeded === 0 && plannedHours !== 0;
    const learned =
      executionLearningOn && !isCalendarWait && !isOverridden
        ? blendStepDuration(theoretical, stepStats, step.id, scheduleTempo)
        : null;
    const tempoHours =
      scheduleTempo === 'fast_track'
        ? theoretical.low
        : scheduleTempo === 'extended'
          ? theoretical.high
          : theoretical.medium;
    const pace = learned ? paceMultiplier : 1;

    tasks.push({
      id,
      title: space ? `${step.step} - ${space.space_name}` : step.step,
      estimatedHours: isOverridden
        ? plannedHours
        : (learned ? learned.selectedHours : tempoHours) * pace,
      minContiguousHours: isCalendarWait
        ? 0
        : Math.min(
            isOverridden
              ? plannedHours
              : (learned ? learned.plan.buckets.medium : theoretical.medium) * pace,
            2
          ),
      isCalendarWait,
      dependencies,
      tags: [
        ...(space ? [`space:${space.id}`, `priority:${priorityOf(space)}`] : []),
        `phase:${phase.id}`,
        `workers:${step.workersNeeded}`,
      ],
      // Hours set by the homeowner are used as entered, with no buffer added.
      confidence: isOverridden ? 1 : learned ? learned.plan.confidence : 0.7,
      percentileContingencyHours: learned ? learned.contingencyHours * pace : undefined,
      sokLevel: learned?.plan.sok.level,
      p50Hours: learned ? learned.plan.p50 * pace : undefined,
      p80Hours: learned ? learned.plan.p80 * pace : undefined,
      empiricalWeight: learned?.plan.sok.weight,
      phaseId: phase.id,
      operationId,
      stepId: step.id,
      materialLeadTimeDays: materialLeadTimeDays(step, projectRun),
      metadata: {
        ...(space ? { spaceId: space.id, spacePriority: priorityOf(space) } : {}),
        workersNeeded: step.workersNeeded,
        isFixedStep,
        phaseScalingUnit: unit,
        isIncorporatedPhase: phase.isLinked || false,
        theoretical,
        flywheelPlan: learned?.plan,
      },
    });
  };

  for (const phase of phases) {
    const unit = phaseScalingUnit(phase, project);
    for (const operation of phase.operations) {
      operation.steps.forEach((step, index) => {
        const baseId = `${operation.id}-step-${index}`;

        if (!multiSpace) {
          const measured = spaces.length === 1 ? sizeForSpace(spaces[0], unit) : undefined;
          const usesProjectUnit =
            spaces.length === 1 && project.scalingUnit?.replace('per ', '') === unit;
          addTask(
            phase,
            operation.id,
            step,
            baseId,
            index > 0 ? [`${operation.id}-step-${index - 1}`] : [],
            measured || (usesProjectUnit && runSize > 0 ? runSize : undefined),
            null
          );
          return;
        }

        spaces.forEach((space, spaceIndex) => {
          const dependencies: string[] = [];
          if (scheduleOptimizationMethod === 'single-piece-flow') {
            // Finish the operation in one space before starting it in the next.
            if (index > 0) {
              dependencies.push(`${operation.id}-step-${index - 1}-space-${space.id}`);
            } else if (spaceIndex > 0) {
              dependencies.push(
                `${operation.id}-step-${operation.steps.length - 1}-space-${spaces[spaceIndex - 1].id}`
              );
            }
          } else if (spaceIndex > 0) {
            // Do each step in every space before moving to the next step.
            dependencies.push(`${baseId}-space-${spaces[spaceIndex - 1].id}`);
          } else if (index > 0) {
            dependencies.push(
              `${operation.id}-step-${index - 1}-space-${spaces[spaces.length - 1].id}`
            );
          }
          addTask(
            phase,
            operation.id,
            step,
            `${baseId}-space-${space.id}`,
            dependencies,
            sizeForSpace(space, unit),
            space
          );
        });
      });
    }
  }

  const linked = applySchedulingPrerequisiteDependencies(tasks, prerequisites, {
    ...project,
    phases,
  }) as ProjectSchedulingTask[];
  const byId = new Map(linked.map((task) => [task.id, task]));

  const remainingDependencies = (ids: string[], seen: Set<string>): string[] =>
    ids.flatMap((id) => {
      if (seen.has(id)) return [];
      seen.add(id);
      return leftOut.has(id) ? remainingDependencies(byId.get(id)!.dependencies, seen) : [id];
    });

  const remaining = linked
    .filter((task) => !leftOut.has(task.id))
    .map((task) => ({
      ...task,
      dependencies: remainingDependencies(task.dependencies, new Set<string>()),
    }));

  if (multiSpace) {
    remaining.sort((a, b) => a.metadata.spacePriority! - b.metadata.spacePriority!);
  }

  return remaining;
}

/** Confirmed work in the shape saved on the run. */
export function scheduleEventsFromResult(
  result: SchedulingResult,
  tasks: ProjectSchedulingTask[]
): NonNullable<ProjectRun['schedule_events']>['events'] {
  const byId = new Map(tasks.map((task) => [task.id, task]));
  return result.scheduledTasks
    .filter((scheduled) => scheduled.status === 'confirmed')
    .map((scheduled) => {
      const task = byId.get(scheduled.taskId)!;
      return {
        id: scheduled.taskId,
        date: format(scheduled.startTime, 'yyyy-MM-dd'),
        startTime: scheduled.startTime.toISOString(),
        endTime: scheduled.endTime.toISOString(),
        phaseId: task.phaseId!,
        operationId: task.operationId,
        duration: Math.round((scheduled.endTime.getTime() - scheduled.startTime.getTime()) / 60000),
        notes: task.title,
        stepId: task.stepId,
        assignedTo: scheduled.workerId,
        workBlocks: scheduled.workBlocks.map((block) => ({
          start: block.start.toISOString(),
          end: block.end.toISOString(),
        })),
        isWait: scheduled.isWait,
        ...(scheduled.isManualEdit ? { pinned: true } : {}),
      };
    });
}
