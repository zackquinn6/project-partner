import type { Project } from '@/interfaces/Project';
import type { ProjectRun } from '@/interfaces/ProjectRun';
import { parseProjectCategoryField } from '@/utils/catalogProjectFilters';
import { parseProjectChallengeItems } from '@/utils/projectChallengeItems';
import { parseProjectCustomWorkExamples } from '@/utils/projectCustomWorkExamples';
import { parseQualityControlSettingsColumn } from '@/utils/qualityControlSettings';
import { parseQualityGoalColumn } from '@/utils/qualityGoal';

function finiteNumber(value: unknown): number | undefined {
  return typeof value === 'number' && Number.isFinite(value) ? value : undefined;
}

function nestedEstimate(
  step: Record<string, unknown>,
  key: 'low' | 'medium' | 'high',
): number | undefined {
  const estimation = step.timeEstimation;
  if (!estimation || typeof estimation !== 'object') return undefined;
  const variableTime = (estimation as { variableTime?: unknown }).variableTime;
  if (!variableTime || typeof variableTime !== 'object') return undefined;
  return finiteNumber((variableTime as Record<string, unknown>)[key]);
}

/** Snapshot and workflow JSON store flat hour fields; planning tools read timeEstimation. */
export function normalizeWorkflowPhases(phases: Project['phases']): Project['phases'] {
  return phases.map((phase) => ({
    ...phase,
    operations: (phase.operations ?? []).map((operation) => ({
      ...operation,
      steps: (operation.steps ?? []).map((step) => {
        const raw = step as unknown as Record<string, unknown>;
        const low =
          nestedEstimate(raw, 'low') ??
          finiteNumber(raw.timeEstimateLow) ??
          finiteNumber(raw.time_estimate_low);
        const medium =
          nestedEstimate(raw, 'medium') ??
          finiteNumber(raw.timeEstimateMedium) ??
          finiteNumber(raw.time_estimate_med) ??
          finiteNumber(raw.time_estimate_medium);
        const high =
          nestedEstimate(raw, 'high') ??
          finiteNumber(raw.timeEstimateHigh) ??
          finiteNumber(raw.time_estimate_high);
        const workersNeeded =
          finiteNumber(raw.workersNeeded) ??
          finiteNumber(raw.numberOfWorkers) ??
          finiteNumber(raw.number_of_workers);

        const next = { ...step } as Record<string, unknown>;
        if (low !== undefined || medium !== undefined || high !== undefined) {
          const variableTime: { low?: number; medium?: number; high?: number } = {};
          if (low !== undefined) variableTime.low = low;
          if (medium !== undefined) variableTime.medium = medium;
          if (high !== undefined) variableTime.high = high;
          next.timeEstimation = { variableTime };
        }
        if (workersNeeded !== undefined) {
          next.workersNeeded = workersNeeded;
        }
        return next as unknown as typeof step;
      }),
    })),
  }));
}

function parseJsonField<T>(value: unknown, fieldLabel: string): T | undefined {
  if (value === null || value === undefined) return undefined;
  if (typeof value === 'string') {
    try {
      return JSON.parse(value) as T;
    } catch (e) {
      console.error(`Failed to parse ${fieldLabel} JSON:`, e);
      return undefined;
    }
  }
  return value as T;
}

/**
 * Maps a `project_runs` row (Supabase select('*')) to the app `ProjectRun` shape.
 * Keeps camelCase fields and parsed JSON columns consistent with ProjectActionsContext refresh.
 */
export function projectRunFromSupabaseRow(freshRun: Record<string, unknown>): ProjectRun | null {
  if (!freshRun?.id || typeof freshRun.id !== 'string') {
    return null;
  }

  let phases: Project['phases'] = [];
  if (freshRun.phases) {
    if (Array.isArray(freshRun.phases)) {
      phases = freshRun.phases as Project['phases'];
    } else if (typeof freshRun.phases === 'string') {
      const parsed = parseJsonField<Project['phases']>(freshRun.phases, 'phases');
      if (Array.isArray(parsed)) phases = parsed;
    }
    phases = normalizeWorkflowPhases(phases);
  }

  let completedSteps: string[] = [];
  if (freshRun.completed_steps) {
    if (Array.isArray(freshRun.completed_steps)) {
      completedSteps = freshRun.completed_steps as string[];
    } else if (typeof freshRun.completed_steps === 'string') {
      const parsed = parseJsonField<string[]>(freshRun.completed_steps, 'completed_steps');
      if (Array.isArray(parsed)) completedSteps = parsed;
    }
  }

  let customizationDecisions: ProjectRun['customization_decisions'] = undefined;
  if (freshRun.customization_decisions !== null && freshRun.customization_decisions !== undefined) {
    if (typeof freshRun.customization_decisions === 'string') {
      customizationDecisions = parseJsonField(freshRun.customization_decisions, 'customization_decisions');
    } else {
      customizationDecisions = freshRun.customization_decisions as ProjectRun['customization_decisions'];
    }
  }

  return {
    id: freshRun.id,
    projectId: String(freshRun.project_id ?? ''),
    name: typeof freshRun.name === 'string' ? freshRun.name : '',
    description: typeof freshRun.description === 'string' ? freshRun.description : '',
    projectChallenges:
      typeof freshRun.project_challenges === 'string' ? freshRun.project_challenges : undefined,
    projectChallengeItems: parseProjectChallengeItems(freshRun.project_challenge_items),
    customWorkExamples: parseProjectCustomWorkExamples(freshRun.custom_work_examples),
    isManualEntry: Boolean(freshRun.is_manual_entry),
    createdAt: new Date(freshRun.created_at as string),
    updatedAt: new Date(freshRun.updated_at as string),
    startDate: new Date(freshRun.start_date as string),
    planEndDate: new Date(freshRun.plan_end_date as string),
    endDate: freshRun.end_date ? new Date(freshRun.end_date as string) : undefined,
    status: freshRun.status as ProjectRun['status'],
    projectLeader: typeof freshRun.project_leader === 'string' ? freshRun.project_leader : undefined,
    accountabilityPartner:
      typeof freshRun.accountability_partner === 'string' ? freshRun.accountability_partner : undefined,
    customProjectName:
      typeof freshRun.custom_project_name === 'string' ? freshRun.custom_project_name : undefined,
    home_id: typeof freshRun.home_id === 'string' ? freshRun.home_id : undefined,
    currentPhaseId: typeof freshRun.current_phase_id === 'string' ? freshRun.current_phase_id : undefined,
    currentOperationId:
      typeof freshRun.current_operation_id === 'string' ? freshRun.current_operation_id : undefined,
    currentStepId: typeof freshRun.current_step_id === 'string' ? freshRun.current_step_id : undefined,
    completedSteps,
    progress: freshRun.progress as number,
    phases,
    category: (() => {
      const categories = parseProjectCategoryField(freshRun.category);
      return categories.length > 0 ? categories : undefined;
    })(),
    effortLevel: freshRun.effort_level as Project['effortLevel'],
    skillLevel: freshRun.skill_level as Project['skillLevel'],
    estimatedTime: typeof freshRun.estimated_time === 'string' ? freshRun.estimated_time : undefined,
    scalingUnit: freshRun.scaling_unit as Project['scalingUnit'],
    budget_data: parseJsonField(freshRun.budget_data, 'budget_data'),
    phase_ratings: parseJsonField(freshRun.phase_ratings, 'phase_ratings'),
    issue_reports: parseJsonField(freshRun.issue_reports, 'issue_reports'),
    shopping_checklist_data: parseJsonField(freshRun.shopping_checklist_data, 'shopping_checklist_data'),
    schedule_events: parseJsonField(freshRun.schedule_events, 'schedule_events'),
    time_tracking: parseJsonField(freshRun.time_tracking, 'time_tracking'),
    output_check_results: parseJsonField(freshRun.output_check_results, 'output_check_results'),
    step_hours_overrides: parseJsonField(freshRun.step_hours_overrides, 'step_hours_overrides'),
    stepCompletionPercentages: parseJsonField(
      freshRun.step_completion_percentages,
      'step_completion_percentages'
    ),
    project_photos: parseJsonField(freshRun.project_photos, 'project_photos'),
    schedule_optimization_method: freshRun.schedule_optimization_method as
      | 'single-piece-flow'
      | 'batch-flow'
      | undefined,
    customization_decisions: customizationDecisions,
    instruction_level_preference: freshRun.instruction_level_preference as
      | 'beginner'
      | 'intermediate'
      | 'advanced'
      | undefined,
    initial_budget: typeof freshRun.initial_budget === 'string' ? freshRun.initial_budget : undefined,
    initial_timeline: typeof freshRun.initial_timeline === 'string' ? freshRun.initial_timeline : undefined,
    latest_acceptable_date:
      typeof freshRun.latest_acceptable_date === 'string' ? freshRun.latest_acceptable_date : undefined,
    firstScheduleFinishAt:
      typeof freshRun.first_schedule_finish_at === 'string' && freshRun.first_schedule_finish_at
        ? new Date(freshRun.first_schedule_finish_at)
        : undefined,
    initial_sizing:
      typeof freshRun.initial_sizing === 'string'
        ? freshRun.initial_sizing
        : freshRun.initial_sizing != null
          ? (JSON.stringify(freshRun.initial_sizing) as ProjectRun['initial_sizing'])
          : undefined,
    initial_quality_goal: parseQualityGoalColumn(freshRun.initial_quality_goal),
    progress_reporting_style: freshRun.progress_reporting_style
      ? (freshRun.progress_reporting_style as 'linear' | 'exponential' | 'time-based')
      : undefined,
    quality_control_settings: parseQualityControlSettingsColumn(freshRun.quality_control_settings),
    planningCompletedAt:
      typeof freshRun.planning_completed_at === 'string' && freshRun.planning_completed_at
        ? new Date(freshRun.planning_completed_at)
        : undefined,
    planningScopeBaseline:
      freshRun.planning_scope_baseline != null && typeof freshRun.planning_scope_baseline === 'object'
        ? (freshRun.planning_scope_baseline as Record<string, unknown>)
        : undefined,
  };
}
