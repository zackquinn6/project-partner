/**
 * Schema documentation (Supabase):
 *
 * - projects: template projects (id, name, description, phases JSONB, scaling_unit, revision_number, etc.)
 * - project_runs: user runs (see ProjectRun in ProjectRun.ts)
 * - project_phases, project_operations, project_steps: normalized structure for templates
 * - library_tools, library_materials: tool/material library
 */

import type { ProjectChallengeItem } from '@/utils/projectChallengeItems';
import type { ProjectCustomWorkExample } from '@/utils/projectCustomWorkExamples';

// Legacy interfaces for embedded materials/tools (deprecated)
export interface Material {
  id: string;
  name: string;
  description: string;
  category: 'Hardware' | 'Software' | 'Consumable' | 'Consumables' | 'Components' | 'Other' | 'PPE';
  alternates: string[];
  unit?: string;
  item?: string;
  unit_size?: string;
  quantity?: number;
  /** Coverage per package unit for scope-based math (e.g. sq ft per gallon). */
  coveragePerUnit?: number;
  /** Waste fraction 0-1 (e.g. 0.1 = 10%). */
  wasteFactor?: number;
  /** Units per package for rounding. */
  packSize?: number;
  /** Sizing key that coveragePerUnit applies to. */
  coverageUnit?: string;
  /** Substitute row: id of the primary material or tool this row can replace. */
  parentId?: string;
  linkedContentSectionIds?: string[];
  /** Shared library row (materials or tools) this entry uses. */
  library_id?: string;
  /** Name the entry had before the vocabulary link renamed it. */
  legacy_name?: string;
}

export interface Tool {
  id: string;
  name: string;
  description: string;
  category: 'Hardware' | 'Software' | 'Hand Tool' | 'Power Tool' | 'Other' | 'PPE';
  alternates: string[];
  item?: string;
  quantity?: number;
  /** Substitute row: id of the primary tool this row can replace. */
  parentId?: string;
  /** When set and non-empty, tool is shown only if at least one linked instruction section is visible. When omitted or empty, applies to all sections on the step. */
  linkedContentSectionIds?: string[];
  /** Shared library row (tools or materials) this entry uses. */
  library_id?: string;
  /** Name the entry had before the vocabulary link renamed it. */
  legacy_name?: string;
}

// New library interfaces matching database schema
export interface LibraryTool {
  id: string;
  name: string;
  description: string | null;
  photo_url: string | null;
  alternates: string | null;
  category: string | null;
  created_at: string;
  updated_at: string;
  item?: string | null;
}

export interface LibraryMaterial {
  id: string;
  name: string;
  description: string | null;
  unit: string | null;
  photo_url: string | null;
  alternates: string | null;
  category: string | null;
  created_at: string;
  updated_at: string;
  item?: string | null;
  unit_size?: string | null;
}

// Workflow step references for library items
export interface ToolReference {
  library_tool_id: string;
  quantity?: number;
  notes?: string;
}

export interface MaterialReference {
  library_material_id: string;
  quantity?: number;
  notes?: string;
}

export interface Output {
  id: string;
  name: string;
  description: string;
  /**
   * Consequence class: what kind of harm a miss on this output causes. This is not the Key
   * Characteristic designation. Whether an output needs the user's attention comes from
   * `project_run_key_characteristics`, which also weighs how often the failure happens and
   * whether anything already makes it impossible.
   */
  type: 'none' | 'major-aesthetics' | 'performance-durability' | 'safety';
  requirement?: string;
  potentialEffects?: string;
  photosOfEffects?: string;
  keyInputs?: string[];
  qualityChecks?: string;
  mustGetRight?: string;
  allowances?: string;
  /** Authored acceptance bars per quality goal. Runtime resolves one string for display. */
  allowancesByQuality?: {
    good: string;
    great: string;
    professional: string;
  };
  referenceSpecification?: string;
}

export interface AppReference {
  id: string;
  appName: string;
  appType: 'native' | 'external-embed' | 'external-link';
  icon: string;
  description?: string;
  actionKey?: string;
  embedUrl?: string;
  linkUrl?: string;
  openInNewTab?: boolean;
  displayOrder?: number;
  isBeta?: boolean;
}

/** One AND-clause: user's choice for `decisionId` must be one of `choiceIds`. */
export interface ContentSectionDecisionRule {
  decisionId: string;
  choiceIds: string[];
}

export interface ContentSection {
  id: string;
  /** Legacy stored rows may use `warning`; treat like safety-warning everywhere. `standard` / `tip` are prose (SQL seed data). */
  type: 'text' | 'image' | 'video' | 'link' | 'button' | 'safety-warning' | 'warning' | 'standard' | 'tip';
  content: string;
  title?: string;
  severity?: 'low' | 'medium' | 'high' | 'critical'; // For safety-warning type
  width?: 'full' | 'half' | 'third' | 'two-thirds';
  alignment?: 'left' | 'center' | 'right';
  /** Persisted on save (step_instructions JSON); warnings are ordered first in the editor. */
  display_order?: number;
  // Button-specific properties
  buttonAction?: 'project-customizer' | 'project-scheduler' | 'shopping-checklist' | 'materials-selection' | 'project-budgeting' | 'project-performance' | 'after-action-review';
  buttonLabel?: string;
  buttonIcon?: string;
  buttonVariant?: 'default' | 'outline' | 'secondary';
  /**
   * When null or undefined, this section applies for all general project choices.
   * When set, every rule must pass (AND): for each rule, the user's selected choice for that decision must be in choiceIds.
   */
  decisionApplicability?: ContentSectionDecisionRule[] | null;
}

/** Global template-level decisions (project customizer), stored under scheduling_prerequisites. */
export interface GeneralProjectChoice {
  id: string;
  label: string;
}

export interface GeneralProjectDecision {
  id: string;
  label: string;
  choices: GeneralProjectChoice[];
}

/** Default instruction sections for new workflow steps in the editor. */
export function getDefaultStepContentSections(): ContentSection[] {
  const ts = Date.now();
  return [
    { id: `section-${ts}-1`, type: 'text', content: '', title: 'Background/Need-to-Know' },
    { id: `section-${ts}-2`, type: 'text', content: '', title: 'Instructions' },
    { id: `section-${ts}-3`, type: 'text', content: '', title: 'Error-Recovery' },
  ];
}

// Decision point interface for workflow branching
export interface DecisionPoint {
  id: string;
  question: string;
  description?: string;
  options: DecisionOption[];
  allowFreeText?: boolean;
  stage: 'initial-planning' | 'final-planning' | 'execution';
}

export interface DecisionOption {
  id: string;
  label: string;
  value: string;
  nextStepId?: string;
  alternateStepId?: string;
}

export interface StepInput {
  id: string;
  name: string;
  description?: string;
  /** `process` = in-scope execution factor (default). `upstream` or `input` = contextual factor outside project scope, assumed acceptable; stored as `upstream` in DB. */
  type: 'process' | 'upstream' | 'input' | 'text' | 'number' | 'boolean' | 'file' | 'measurement' | 'selection';
  required?: boolean;
  options?: string[]; // For selection type
  unit?: string; // For measurement type
  sourceStepId?: string; // For upstream type - which step created this variable
  sourceStepName?: string; // For upstream type - display name of source step
  targetValue?: string; // For upstream type - expected value or range
}

export interface WorkflowStep {
  id: string;
  step: string;
  description: string;
  contentType: 'text' | 'video' | 'image' | 'document' | 'multi';
  content: string | ContentSection[];
  image?: string;
  materials: Material[];
  tools: Tool[];
  outputs: Output[];
  inputs?: StepInput[]; // Admin-defined inputs for this step
  contentSections?: ContentSection[];
  apps?: AppReference[]; // Interactive apps for this step
  flowType?: 'prime' | 'alternate' | 'if-necessary'; // Decision tree branching
  stepType?: 'prime' | 'scaled' | 'quality_control_non_scaled' | 'quality_control_scaled'; // Step execution type
  // Decision tree fields
  isDecisionPoint?: boolean;
  decisionPoint?: DecisionPoint;
  alternateStepId?: string; // For alternate flowType steps
  condition?: string; // Condition that must be met for this step to be executed
  timeEstimation?: {
    variableTime?: {
      low: number; // hours (for prime/quality_control_non_scaled) or hours per unit (for scaled/quality_control_scaled)
      medium: number;
      high: number;
    };
  };
  workersNeeded?: number; // Number of workers needed for this step (0-10)
  skillLevel?: 'Beginner' | 'Intermediate' | 'Advanced' | 'Professional'; // Skill level required for this step
  /** Minimum run quality goal to include this step (null/undefined = all levels). */
  minQualityGoal?: 'great' | 'professional' | null;
  /** True when this is the last reversible chance to correct the work. */
  lastChanceToFix?: boolean;
  // Standard content flag - marks steps from Standard Project Foundation
  isStandard?: boolean;
  // Allow content editing flag - if true, allows editing content even in standard phases
  allowContentEdit?: boolean;
  // Additive scheduling/import helper fields
  scalingUnit?: string;
  operationId?: string;
  stepTitle?: string;
  phaseId?: string;
  phaseName?: string;
  /** Loop-back step inside a rework operation: the template step it re-runs. */
  repeatsStepId?: string | null;
}

/** Set on a rework operation once Something Wrong places it in the run. */
export interface ReworkActivation {
  activatedAt: string;
  triggerStepId: string;
  failureModeIds: string[];
}

export interface Operation {
  id: string;
  name: string;
  description: string;
  steps: WorkflowStep[];
  dependentOn?: string; // ID of operation that must be completed first
  // Standard content flag - marks operations from Standard Project Foundation
  isStandard?: boolean;
  /** `rework` operations stay out of the plan until a failure triggers them. */
  flowType?: 'prime' | 'alternate' | 'if-necessary' | 'rework';
  reworkActivation?: ReworkActivation;
  /** Minimum run quality goal to include this operation (null/undefined = all levels). */
  minQualityGoal?: 'great' | 'professional' | null;
  /** Alternate-group key used by Project Customizer step 3 workflow decisions. */
  alternateGroup?: string;
  /** Decision prompt shown for alternate / if-necessary choices (from decision-tree config). */
  userPrompt?: string;
  /** Longer decision explanation shown in the customizer detail window. */
  decisionDetailedSummary?: string;
  /** Image URL for this option in Project Customizer step 3. */
  optionImageUrl?: string;
  /** Longer per-option explanation shown in the customizer detail window. */
  optionDetailedDescription?: string;
  /** Admin-only: operation is hidden on this child template (still shown in StructureManager). */
  isHiddenOnThisProject?: boolean;
}

export interface Phase {
  id: string;
  name: string;
  description: string;
  operations: Operation[];
  flowType?: 'prime' | 'alternate' | 'if-necessary' | 'blocked' | 'dependent'; // Decision tree branching at phase level
  /** User-authored phase with no template content. Adding one ends guarantee coverage. */
  isCustom?: boolean;
  // Linked phase properties
  isLinked?: boolean;
  sourceProjectId?: string;
  /** Resolved source template phase UUID (project_phases.id in the source project). */
  sourcePhaseId?: string;
  sourceProjectName?: string;
  incorporatedRevision?: number;
  sourceScalingUnit?: string; // Original project's scaling unit for incorporated phases
  // Standard phase flag - marks phases that shouldn't be edited in non-standard projects
  isStandard?: boolean;
  // Phase order number: 'first', 'last', or integer (1-based)
  phaseOrderNumber?: 'first' | 'last' | number;
  position_rule?: string;
  position_value?: number;
}

export interface Project {
  id: string;
  name: string;
  description: string;
  projectChallenges?: string; // Short hardest-parts summary (accordion / admin)
  /** Match bullets: title + learn-more detail. From projects.project_challenge_items. */
  projectChallengeItems?: ProjectChallengeItem[];
  /** Scope custom-work starters. From projects.custom_work_examples. */
  customWorkExamples?: ProjectCustomWorkExample[];
  /** Citations or notes for where step instruction content is sourced (admin workflow editor). */
  instructionsDataSources?: string | null;
  image?: string;
  images?: string[]; // Array of image URLs
  cover_image?: string | null; // URL of cover image for display
  createdAt: Date;
  updatedAt: Date;
  // Note: status, startDate, planEndDate, endDate only apply to ProjectRun, not templates
  publishStatus?: 'draft' | 'published' | 'beta-testing' | 'archived';
  visibilityStatus?: 'default' | 'coming-soon' | 'hidden';
  release_date?: string | null; // Date (YYYY-MM-DD) when coming-soon project launches
  category: string[];
  effortLevel?: 'Low' | 'Medium' | 'High';
  skillLevel?: 'Beginner' | 'Intermediate' | 'Advanced' | 'Professional'; // Project overall skill level (4 options)
  estimatedTime?: string; // Estimated time per scaling unit (e.g., "0.5-1 hours per sqft")
  estimatedTotalTime?: string; // Estimated total time for typical project size (e.g., "40-60 hours")
  typicalProjectSize?: number; // Typical project size used for estimated total time (e.g., 100 for 100 sqft)
  projectType?: 'Primary' | 'Secondary';
  estimatedTimePerUnit?: number;
  scalingUnit?: 'per square feet' | 'per 10x10 room' | 'per linear feet' | 'per cubic yard' | 'per item';
  phases: Phase[];
  // Revision tracking fields
  revisionNumber?: number;
  parentProjectId?: string;
  revisionNotes?: string;
  createdFromRevision?: number;
  // Standard Project Foundation marker
  isStandardTemplate?: boolean;
  // Trade-level foundational catalog project (e.g. Tile Flooring Installation)
  isFoundational?: boolean;
  /** Child template built on a foundational catalog project (not revision parent). */
  foundationProjectId?: string | null;
  // Popular project: shown in catalog carousel
  isPopular?: boolean;
}