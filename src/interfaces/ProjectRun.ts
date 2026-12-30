import { Project } from './Project';
import type { QualityControlSettings } from '@/utils/qualityControlSettings';
import type { ProjectChallengeItem } from '@/utils/projectChallengeItems';
import type { ProjectCustomWorkExample } from '@/utils/projectCustomWorkExamples';

/**
 * Project run (user's instance of a project).
 *
 * Schema: maps to Supabase table `project_runs`.
 * - id, project_id (source catalog project), name, description, project_challenges, project_challenge_items, custom_work_examples, is_manual_entry
 * - created_at, updated_at, start_date, plan_end_date, end_date, status
 * - project_leader, accountability_partner, custom_project_name, home_id
 * - current_phase_id, current_operation_id, current_step_id
 * - completed_steps (JSONB array), progress
 * - phases (JSONB; immutable snapshot from template at creation)
 * - category, effort_level, skill_level, estimated_time, scaling_unit
 * - budget_data, phase_ratings, issue_reports, time_tracking (JSONB)
 * - customization_decisions (JSONB), instruction_level_preference
 * - initial_budget, initial_timeline, initial_sizing, initial_quality_goal
 * - progress_reporting_style, schedule_optimization_method
 * - schedule_events, project_photos, shopping_checklist_data (JSONB)
 * - quality_control_settings (JSONB): per-run QC rules
 */
export interface ProjectRun {
  id: string;
  projectId: string; // Reference to the catalog / source project this run was created from
  name: string;
  description: string;
  projectChallenges?: string; // Copied from template project
  /** Snapshot of template Match challenge bullets. */
  projectChallengeItems?: ProjectChallengeItem[];
  /** Snapshot of template Scope custom-work starters. */
  customWorkExamples?: ProjectCustomWorkExample[];
  isManualEntry?: boolean; // True for user-uploaded manual project entries
  createdAt: Date;
  updatedAt: Date;
  startDate: Date;
  planEndDate: Date;
  endDate?: Date;
  status: 'not-started' | 'in-progress' | 'complete' | 'cancelled' | 'not-a-fit';
  
  // User customization data
  projectLeader?: string;
  accountabilityPartner?: string;
  customProjectName?: string;
  home_id?: string; // Reference to the home where this project is being done
  
  // Runtime data
  currentPhaseId?: string;
  currentOperationId?: string;
  currentStepId?: string;
  completedSteps: string[];
  stepCompletionPercentages?: Record<string, number>; // stepId -> percentage (0-100)
  /** Planned hours set by the homeowner, keyed by getStepCompletionKey. A missing key uses the calculated hours. */
  step_hours_overrides?: Record<string, number>;
  /** Quality results by step id, space id or "global", and output id, joined with colons. */
  output_check_results?: Record<string, { measured?: string; notes?: string }>;
  progress: number; // 0-100
  
  // Copy of template data at time of creation (for consistency)
  phases: Project['phases'];
  category?: string[];
  effortLevel?: Project['effortLevel'];
  skillLevel?: Project['skillLevel'];
  estimatedTime?: string;
  /** Unanswered micro-decisions count for risk personalization. */
  open_decision_count?: number | null;
  
  // Budget tracking data
  budget_data?: {
    lineItems: Array<{
      id: string;
      section: string;
      item: string;
      budgetedAmount: number;
      actualAmount: number;
      category: 'material' | 'labor' | 'tools' | 'tool-rentals' | 'other';
      notes?: string;
    }>;
    actualEntries: Array<{
      id: string;
      lineItemId?: string;
      description: string;
      amount: number;
      date: string;
      category: 'material' | 'labor' | 'tools' | 'tool-rentals' | 'other';
      receiptUrl?: string;
      notes?: string;
    }>;
    lastUpdated: string;
  };
  
  // Analytics data
  phase_ratings?: Array<{
    phaseId: string;
    phaseName: string;
    rating: number; // 1-5
    timestamp: string;
  }>;
  issue_reports?: Array<{
    stepId: string;
    phaseId: string;
    phaseName: string;
    step: string;
    issues: Record<string, boolean>;
    comments: string;
    timestamp: string;
  }>;
  
  // Time tracking data
  time_tracking?: {
    phases?: Record<string, {
      startTime?: string;
      endTime?: string;
      totalTime?: number; // in minutes
    }>;
    operations?: Record<string, {
      startTime?: string;
      endTime?: string;
      totalTime?: number; // in minutes
    }>;
    steps?: Record<string, {
      startTime?: string;
      endTime?: string;
      totalTime?: number; // in minutes
    }>;
  };
  
  // Survey data
  survey_data?: {
    satisfaction: number; // 1-5
    confidenceChallenges: string;
    improvementSuggestions: string;
    submittedAt: string;
  };

  // Advanced Features Data
  skill_profile?: {
    skillLevel: 'novice' | 'intermediate' | 'expert';
    learningStyle: 'visual' | 'hands-on' | 'detailed' | 'quick-reference';
    completionTimes: Record<string, number>;
    confidenceRatings: Record<string, number>;
    preferredGuidanceLevel: 'minimal' | 'standard' | 'detailed' | 'comprehensive';
  };

  // Project Sizing Data
  projectSize?: string;
  scalingFactor?: number;
  scalingUnit?: string;
  complexityAdjustments?: string;
  skillLevelMultiplier?: number;
  availableHoursPerDay?: number;
  workingDaysPerWeek?: number;
  specialConsiderations?: string;

  delay_detection?: {
    riskLevel: 'low' | 'medium' | 'high' | 'critical';
    predictedDelay: number; // days
    delayFactors: string[];
    lastAnalyzed: string;
  };

  feedback_data?: Array<{
    stepId: string;
    type: 'quick' | 'detailed';
    rating: number;
    issues: string[];
    suggestions: string;
    timestamp: string;
  }>;

  weather_alerts?: Array<{
    type: 'rain' | 'snow' | 'extreme-cold' | 'extreme-heat';
    severity: 'watch' | 'warning' | 'advisory';
    affectedPhases: string[];
    recommendations: string[];
    alertDate: string;
  }>;

  workflow_optimizations?: Array<{
    type: 'step-reorder' | 'tool-consolidation' | 'time-reduction';
    description: string;
    timeSavings: number; // minutes
    applied: boolean;
    appliedDate?: string;
  }>;

  calendar_integration?: {
    scheduledDays: Record<string, {
      date: string;
      timeSlots: Array<{
        startTime: string;
        endTime: string;
        phaseId?: string;
        operationId?: string;
      }>;
    }>;
    preferences: {
      preferredStartTime: string;
      maxHoursPerDay: number;
      preferredDays: number[];
    };
  };

  project_photos?: {
    before: Array<{
      id: string;
      url: string;
      caption?: string;
      uploadedAt: string;
    }>;
    during: Array<{
      id: string;
      url: string;
      caption?: string;
      uploadedAt: string;
    }>;
    after: Array<{
      id: string;
      url: string;
      caption?: string;
      uploadedAt: string;
    }>;
  };

  // App-specific data storage
  shopping_checklist_data?: {
    orderedItems: Array<{
      itemId: string;
      itemName: string;
      orderedDate: string;
      vendor?: string;
      itemType?: 'tool' | 'material';
    }>;
    completedDate?: string;
    scheduleSnapshot?: unknown;
    /**
     * Project-specific material lead times.
     * Keyed by `material.id` as used in the shopping checklist.
     */
    materialLeadTimes?: Record<string, number>;
    materialRiskLevel?: 'basics-only' | 'balanced' | 'contingency-on-everything';
    qualityTierPreference?: 'economy' | 'mid' | 'premium';
    /** Shopping row id -> selected alternative row id. */
    selectedAlternatives?: Record<string, string>;
    /** Shopping row id -> homeowner-entered unit price. */
    unitPrices?: Record<string, number>;
    /** Shopping row id -> homeowner-entered buy quantity. */
    quantityOverrides?: Record<string, number>;
    /** Items the homeowner added that are not on the catalog rollup. */
    customItems?: Array<{ id: string; kind: 'material' | 'tool'; name: string; unit: string | null }>;
  };

  // Step notes saved for the workflow (JSONB mapping stepId -> note text)
  notes_data?: Record<string, string>;

  schedule_events?: {
    events: Array<{
      id: string;
      date: string;
      startTime?: string;
      endTime?: string;
      phaseId: string;
      operationId?: string;
      duration: number;
      notes: string;
      /** Team member id. */
      assignedTo?: string;
      stepId?: string;
      /** Hands-on sessions. Empty for waits such as curing. */
      workBlocks?: Array<{ start: string; end: string }>;
      isWait?: boolean;
      /** Set by hand. Automatic schedule updates leave it in place. */
      pinned?: boolean;
    }>;
    teamMembers: Array<{
      id: string;
      name: string;
      skillLevel: string;
      type?: 'owner' | 'helper';
      weekendsOnly?: boolean;
      weekdaysAfterFivePm?: boolean;
      workingHours?: { start: string; end: string };
      availability?: Record<string, { start: string; end: string; available: boolean }[]>;
      blackoutDates?: string[];
    }>;
    globalSettings: {
      quietHours?: {
        start: string;
        end: string;
      };
      noWorkOnHolidays?: boolean;
      allowNightWork?: boolean;
    };
    lunchDuration?: number;
    scheduleTempo?: 'extended' | 'steady' | 'fast_track';
    planningMode?: 'quick' | 'standard' | 'detailed';
    /** Last time the schedule was built, by the homeowner or automatically. */
    lastGeneratedAt?: string;
    /** Last time the homeowner built it in the Schedule window. */
    lastScheduledAt?: string;
  };

  customization_decisions?: {
    standardDecisions: Record<string, string[]>;
    ifNecessaryWork: Record<string, string[]>;
    customPlannedWork: any[];
    customUnplannedWork: any[];
    workflowOrder: string[];
    /** Kickoff step 4 + Planning Studio: which planning tools are active for this run. */
    selected_planning_tools?: string[];
    /** Planning Studio: tool ids the user has completed in the Plan walk-through. */
    planning_wizard_completed_tools?: string[];
    /** Planning Studio: true after the first full tool pass reaches Planning Summary. */
    planning_wizard_first_pass_completed?: boolean;
    /** When true, this run was started from Risk Radar (kickoff UI skipped; risks-only session). */
    risk_focus?: boolean;
  };

  // Detail level preference
  instruction_level_preference?: 'beginner' | 'intermediate' | 'advanced';

  // Initial project data from kickoff step 3
  initial_budget?: string;
  initial_timeline?: string; // ISO date string
  initial_sizing?: string; // Initial project size entered at kickoff
  /** Kickoff Goals quality target: good | great | professional */
  initial_quality_goal?: 'good' | 'great' | 'professional';
  /** Scheduler absolute deadline; seeded once from initial_timeline + 30 days */
  latest_acceptable_date?: string;
  /**
   * Original scheduled finish from the first Project Scheduler revision
   * (immutable once set). Goal Finish in workflow chrome; Est Finish is the
   * latest estimate from current progress and remaining work.
   */
  firstScheduleFinishAt?: Date;
  schedule_optimization_method?: 'single-piece-flow' | 'batch-flow'; // Workflow navigation method: single-piece-flow (default) processes one space at a time through custom phases; batch-flow processes all spaces through one phase before moving to the next
  progress_reporting_style?: 'linear' | 'exponential' | 'time-based'; // Progress calculation method: linear (step count), exponential (weighted), or time-based (uses time estimates)

  /** Per-run Quality Control rules (project_runs.quality_control_settings) */
  quality_control_settings?: QualityControlSettings;

  /** When the user confirmed planning complete (`project_runs.planning_completed_at`). */
  planningCompletedAt?: Date;

  /** Baseline snapshot JSON when planning first completed (`project_runs.planning_scope_baseline`). */
  planningScopeBaseline?: Record<string, unknown>;
}