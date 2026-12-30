export type PlanningMode = 'quick' | 'standard' | 'detailed';
export type ScheduleTempo = 'extended' | 'steady' | 'fast_track';
export type TaskStatus = 'confirmed' | 'tentative' | 'conflict';
export type RemediationType =
  | 'add_helper'
  | 'allow_night_work'
  | 'extend_date'
  | 'increase_hours'
  | 'add_evenings_weekends';

export interface Task {
  id: string;
  title: string;
  estimatedHours: number;
  minContiguousHours: number;
  dependencies: string[];
  tags: string[];
  confidence?: number; // 0-1 scale
  phaseId?: string;
  operationId?: string;
  /**
   * Lead time (in days) required for any material(s) consumed by this step.
   * During backwards scheduling this acts like a dependency "lag" that delays
   * when this step is allowed to start.
   */
  materialLeadTimeDays?: number;
  /** Tile flywheel: hours to add for P80 protection (instead of flat % buffer when set). */
  percentileContingencyHours?: number;
  sokLevel?: 'low' | 'medium' | 'high';
  p50Hours?: number;
  p80Hours?: number;
  empiricalWeight?: number;
  /** Cure and other zero-worker waits consume calendar time, not availability slots. */
  isCalendarWait?: boolean;
  /** Dates and worker set by hand. The engine keeps them and plans other work around them. */
  pinned?: {
    start: Date;
    end: Date;
    workerId: string;
    workBlocks: Array<{ start: Date; end: Date }>;
  };
}

export interface TimeSlot {
  start: Date;
  end: Date;
  workerId: string;
  isAvailable: boolean;
}

export interface Worker {
  id: string;
  name: string;
  type: 'owner' | 'helper';
  skillLevel: 'novice' | 'intermediate' | 'expert' | string;
  availability: TimeSlot[];
  costPerHour?: number;
  email?: string;
  phone?: string;
  maxTotalHours?: number;
  weekendsOnly?: boolean;
  weekdaysAfterFivePm?: boolean;
  workingHours?: { start: string; end: string };
  effortLevel?: string;
  notificationPreferences?: {
    email: boolean;
    sms: boolean;
  };
}

export interface SiteConstraints {
  allowedWorkHours: {
    weekdays: { start: string; end: string };
    weekends: { start: string; end: string };
  };
  weekendsOnly: boolean;
  allowNightWork: boolean;
  noiseCurfew?: string; // Time after which noisy work is not allowed
  lunchDuration?: number;
}

export interface SchedulingInputs {
  targetCompletionDate: Date;
  dropDeadDate?: Date;
  timezone: string;
  tasks: Task[];
  workers: Worker[];
  siteConstraints: SiteConstraints;
  blackoutDates: Date[];
  scheduleTempo: ScheduleTempo;
  preferHelpers: boolean;
  mode: PlanningMode;
  completionPriority?: 'agile' | 'waterfall'; // Agile: complete space end-to-end, Waterfall: complete phase across all spaces
  scheduleOptimizationMethod?: string;
  planningMode?: string;
  quietHours?: { start: string; end: string };
  /** Risk schedule-impact days that must still fit under the goal after planned finish. */
  riskContingencyDays?: number;
}

export interface ScheduledTask {
  taskId: string;
  workerId: string;
  startTime: Date;
  endTime: Date;
  targetCompletionDate: Date;
  latestCompletionDate: Date;
  status: TaskStatus;
  bufferApplied: number; // Percentage buffer added
  isManualEdit?: boolean;
  /** Hands-on sessions. Empty for waits such as curing, and for tasks with no work time. */
  workBlocks: Array<{ start: Date; end: Date }>;
  /** Time passes but nobody works, such as thinset curing. */
  isWait: boolean;
}

export interface SchedulingResult {
  scheduledTasks: ScheduledTask[];
  criticalPath: string[];
  totalDuration: number; // hours
  remediations: RemediationSuggestion[];
  warnings: string[];
  slackTimes: Record<string, number>; // taskId -> slack hours
}

/** Constraint delta applied when the user accepts a remediation. */
export interface RemediationPayload {
  extraHoursPerWeek?: number;
  workingHours?: { start: string; end: string };
  weekendsOnly?: boolean;
  weekdaysAfterFivePm?: boolean;
  allowNightWork?: boolean;
  /** Days to push the goal date forward (extend_date). */
  extendGoalDays?: number;
  /** ISO date (YYYY-MM-DD) for a concrete new goal when extending. */
  newGoalDate?: string;
}

export interface RemediationSuggestion {
  type: RemediationType;
  description: string;
  impact: {
    timeSaved: number; // hours
    costEstimate?: number;
    feasibilityScore: number; // 0-1
    /** Planned finish after applying this option (ISO). */
    projectedFinishDate?: string;
  };
  preview?: SchedulingResult; // What-if result
  payload?: RemediationPayload;
}

export interface CureDryWindow {
  afterTaskId: string;
  minimumHours: number;
  description: string;
}

export interface SchedulingHeuristics {
  bufferMapping: {
    [confidenceRange: string]: number; // confidence range -> buffer percentage
  };
  nightWorkPenalty: number; // productivity penalty for night work
  helperEfficiency: {
    single: number; // efficiency gain with one helper
    diminishingReturns: number; // reduced gains for additional helpers
  };
  phaseBuffer: {
    lowConfidenceThreshold: number;
    bufferBlocks: number; // number of time blocks to add between phases
  };
}