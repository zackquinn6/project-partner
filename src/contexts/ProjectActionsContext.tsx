import React, { createContext, useContext, useState, ReactNode, useCallback, useRef } from 'react';
import { Project } from '@/interfaces/Project';
import { ProjectRun } from '@/interfaces/ProjectRun';
import { supabase } from '@/integrations/supabase/client';
import { useAuth } from './AuthContext';
import { useUserRole } from '@/hooks/useUserRole';
import { useProjectOwner } from '@/hooks/useProjectOwner';
import { useProjectData } from './ProjectDataContext';
import { useGuest } from './GuestContext';
import { toast } from '@/components/ui/use-toast';
import { isKickoffPhaseComplete, KICKOFF_UI_STEP_IDS } from '@/utils/projectUtils';
import { useOptimizedState } from '@/hooks/useOptimizedState';
import { mergeQualityControlSettings, parseQualityControlSettingsColumn } from '@/utils/qualityControlSettings';
import { parseCustomizationDecisions } from '@/utils/customizationDecisions';
import {
  isAlreadyReportedError,
  reportAndThrowUserFacingError,
  reportUserFacingError,
} from '@/utils/errorReporting';
import {
  buildPlanningScopeBaseline,
  collectPlanningToolChangeSummaries,
  appendPlanningChangeEvents,
  scheduleEventsUpdateFingerprint,
  shoppingChecklistUpdateFingerprint,
} from '@/utils/planningChangeTracking';
import type { Json } from '@/integrations/supabase/types';
import { getDefaultHomeIdForUser } from '@/utils/ensureDefaultHome';
import { applyProjectRiskLogicToRun } from '@/utils/applyProjectRiskLogic';
import { copyQualityLevelsToProjectRun } from '@/utils/projectQualityLevels';
import { copyAssumptionsToProjectRun } from '@/utils/projectAssumptions';
import { parseProjectCategoryField } from '@/utils/catalogProjectFilters';
import { parseProjectChallengeItems } from '@/utils/projectChallengeItems';
import { parseProjectCustomWorkExamples } from '@/utils/projectCustomWorkExamples';
import { assembleProjectRunBudget } from '@/utils/projectBudgetSync';

function parseCompletedStepsColumn(value: unknown): string[] {
  if (Array.isArray(value)) {
    return value.filter((x): x is string => typeof x === 'string');
  }
  if (typeof value === 'string') {
    try {
      const parsed = JSON.parse(value);
      return Array.isArray(parsed)
        ? parsed.filter((x): x is string => typeof x === 'string')
        : [];
    } catch {
      return [];
    }
  }
  return [];
}

/** Copy `project_risks` → `project_run_risks`: tolerate driver/PostgREST types for nullable text columns. */
function optionalDbTextForRiskCopy(value: unknown): string | null {
  if (value == null || value === '') return null;
  if (typeof value === 'string') {
    const t = value.trim();
    return t.length > 0 ? t : null;
  }
  if (typeof value === 'number' && Number.isFinite(value)) {
    return String(value);
  }
  if (typeof value === 'boolean') {
    return value ? 'true' : 'false';
  }
  throw new Error('Risk row text field has unsupported type for copy');
}

/** Every run risk must carry a register level; missing/invalid values become high. */
function riskLevelTextOrHigh(value: unknown): 'low' | 'medium' | 'high' {
  const raw = optionalDbTextForRiskCopy(value);
  if (raw == null) return 'high';
  const s = raw.toLowerCase();
  if (s === 'low' || s === 'medium' || s === 'high') return s;
  return 'high';
}

/** Repair rows that still lack likelihood/severity/impact after sync or scoring. */
async function fillMissingRunRiskLevels(projectRunId: string): Promise<void> {
  const { error: severityError } = await supabase
    .from('project_run_risks')
    .update({ severity: 'high' })
    .eq('project_run_id', projectRunId)
    .is('severity', null);
  if (severityError) throw severityError;

  const { error: likelihoodError } = await supabase
    .from('project_run_risks')
    .update({ likelihood: 'high' })
    .eq('project_run_id', projectRunId)
    .is('likelihood', null);
  if (likelihoodError) throw likelihoodError;

  const { error: impactError } = await supabase
    .from('project_run_risks')
    .update({ impact: 'high' })
    .eq('project_run_id', projectRunId)
    .is('impact', null);
  if (impactError) throw impactError;
}

function numberOrNullForRunRisk(value: unknown, field: string): number | null {
  if (value == null || value === '') return null;
  if (typeof value === 'number') {
    if (!Number.isFinite(value)) throw new Error(`${field} must be a finite number`);
    return value;
  }
  if (typeof value === 'string') {
    const n = Number(value.trim());
    if (!Number.isFinite(n)) throw new Error(`${field} must be a valid number`);
    return n;
  }
  throw new Error(`${field} has invalid type`);
}

function normalizeMitigationActionsForRunRisk(value: unknown): Json | null {
  if (value == null) return null;
  if (Array.isArray(value)) return value as Json;
  if (typeof value === 'string') {
    const t = value.trim();
    if (!t) return null;
    let parsed: unknown;
    try {
      parsed = JSON.parse(t);
    } catch {
      throw new Error('mitigation_actions is not valid JSON');
    }
    if (parsed == null) return null;
    if (Array.isArray(parsed) || (typeof parsed === 'object' && !Array.isArray(parsed))) {
      return parsed as Json;
    }
    throw new Error('mitigation_actions JSON must be an object or array');
  }
  if (typeof value === 'object' && !Array.isArray(value)) return value as Json;
  throw new Error('mitigation_actions has invalid type');
}

function sanitizeMitigationActionsForInsert(value: unknown): Json | null {
  const normalized = normalizeMitigationActionsForRunRisk(value);
  if (normalized == null) return null;
  try {
    return JSON.parse(JSON.stringify(normalized)) as Json;
  } catch {
    throw new Error('mitigation_actions could not be serialized for storage');
  }
}

type ProjectRunRiskInsertRow = {
  project_run_id: string;
  template_risk_id: string;
  /** Copied from Standard Project Foundation project_risks vs this template's project_risks. */
  from_standard_foundation: boolean;
  risk_title: string;
  risk_description: string | null;
  likelihood: string;
  severity: string;
  schedule_impact_low_days: number | null;
  schedule_impact_high_days: number | null;
  budget_impact_low: number | null;
  budget_impact_high: number | null;
  mitigation_strategy: string | null;
  mitigation_actions: Json | null;
  mitigation_effort_level: string | null;
  mitigation_cost: number | null;
  recommendation: string | null;
  impact: string | null;
  benefit: string | null;
  display_order: number;
};

function isPostgresUniqueViolation(err: { code?: string; message?: string } | null | undefined): boolean {
  if (!err) return false;
  if (err.code === '23505') return true;
  const m = (err.message || '').toLowerCase();
  return m.includes('duplicate key') || m.includes('unique constraint');
}

function mutableProjectRunRiskFields(row: ProjectRunRiskInsertRow) {
  return {
    template_risk_id: row.template_risk_id,
    risk_title: row.risk_title,
    risk_description: row.risk_description,
    likelihood: row.likelihood,
    severity: row.severity,
    schedule_impact_low_days: row.schedule_impact_low_days,
    schedule_impact_high_days: row.schedule_impact_high_days,
    budget_impact_low: row.budget_impact_low,
    budget_impact_high: row.budget_impact_high,
    mitigation_strategy: row.mitigation_strategy,
    mitigation_actions: row.mitigation_actions,
    mitigation_effort_level: row.mitigation_effort_level,
    mitigation_cost: row.mitigation_cost,
    recommendation: row.recommendation,
    impact: row.impact,
    benefit: row.benefit,
    display_order: row.display_order,
  };
}

/** Sync one template-derived run risk: update by template id, else insert, else resolve unique conflict by title. */
async function upsertProjectRunRiskRow(row: ProjectRunRiskInsertRow): Promise<void> {
  const fields = mutableProjectRunRiskFields(row);
  const { data: byTemplate, error: updateByTemplateError } = await supabase
    .from('project_run_risks')
    .update(fields)
    .eq('project_run_id', row.project_run_id)
    .eq('template_risk_id', row.template_risk_id)
    .select('id');

  if (updateByTemplateError) {
    throw updateByTemplateError;
  }
  if (byTemplate && byTemplate.length > 0) {
    return;
  }

  const { error: insertError } = await supabase.from('project_run_risks').insert(row);

  if (!insertError) {
    return;
  }

  if (isPostgresUniqueViolation(insertError)) {
    const { data: byTitle, error: updateByTitleError } = await supabase
      .from('project_run_risks')
      .update(fields)
      .eq('project_run_id', row.project_run_id)
      .eq('risk_title', row.risk_title)
      .select('id');

    if (updateByTitleError) {
      throw updateByTitleError;
    }
    if (byTitle && byTitle.length > 0) {
      return;
    }
  }

  throw insertError;
}

/** Root template id for `project_risks` (revision rows use `parent_project_id` when set). */
async function resolveTemplateRootIdForRisks(projectId: string): Promise<string> {
  const { data, error } = await supabase
    .from('projects')
    .select('id, parent_project_id')
    .eq('id', projectId)
    .maybeSingle();
  if (error) throw error;
  if (!data?.id) throw new Error('Template not found for risk assembly');
  const parent = data.parent_project_id as string | null | undefined;
  return parent && parent.length > 0 ? parent : data.id;
}

function normalizeRiskTitleKey(risk: { risk_title?: unknown }): string | null {
  const title = typeof risk?.risk_title === 'string' ? risk.risk_title.trim() : '';
  return title.length > 0 ? title.toLowerCase() : null;
}

/**
 * Merge Standard Project Foundation `project_risks` + template `project_risks` onto `project_run_risks`.
 * Same rules as Risk Radar / createProjectRun - must run for catalog starts (`addProjectRun`) too.
 *
 * Template register rows win title collisions over foundation rows so scored Stage 1 risks are
 * never dropped before `writeRegisterRow` attaches Action Priority.
 */
async function syncFoundationAndTemplateRisksToProjectRun(
  projectRunId: string,
  templateRootIdForRisks: string
): Promise<void> {
  const { data: standardProjects, error: standardProjectError } = await supabase
    .from('projects')
    .select('id')
    .eq('is_standard', true);

  if (standardProjectError) throw standardProjectError;
  if (!standardProjects || standardProjects.length === 0) {
    throw new Error('Standard project foundation not found (is_standard = true).');
  }
  if (standardProjects.length > 1) {
    throw new Error(
      `Expected exactly one Standard Project Foundation, found ${standardProjects.length}.`
    );
  }
  const standardProject = standardProjects[0];
  if (!standardProject?.id) {
    throw new Error('Standard project foundation not found (is_standard = true).');
  }

  const { data: foundationRisksRes, error: foundationRisksError } = await supabase
    .from('project_risks')
    .select('*')
    .eq('project_id', standardProject.id)
    .order('display_order', { ascending: true });

  if (foundationRisksError) throw foundationRisksError;

  let projectRisks: any[] = [];
  if (standardProject.id !== templateRootIdForRisks) {
    const { data: projectRisksRes, error: projectRisksError } = await supabase
      .from('project_risks')
      .select('*')
      .eq('project_id', templateRootIdForRisks)
      .order('display_order', { ascending: true });

    if (projectRisksError) throw projectRisksError;
    projectRisks = projectRisksRes || [];
  }

  const foundationRisks = foundationRisksRes || [];
  const foundationRiskIds = new Set(
    foundationRisks
      .map((r: { id?: unknown }) => (r?.id != null && String(r.id).length > 0 ? String(r.id) : null))
      .filter((id): id is string => id != null)
  );

  if (foundationRisks.length === 0 && projectRisks.length === 0) {
    throw new Error(
      'No foundation or template risks were readable for this project. ' +
        'Catalog and foundation project_risks must be selectable by the member starting the run.'
    );
  }

  const templateTitles = new Set<string>();
  const dedupedTemplateRisks: any[] = [];
  for (const risk of projectRisks) {
    const key = normalizeRiskTitleKey(risk);
    if (key == null) continue;
    if (templateTitles.has(key)) continue;
    templateTitles.add(key);
    dedupedTemplateRisks.push(risk);
  }

  const foundationTitles = new Set<string>();
  const dedupedFoundationRisks: any[] = [];
  for (const risk of foundationRisks) {
    const key = normalizeRiskTitleKey(risk);
    if (key == null) continue;
    if (templateTitles.has(key)) continue;
    if (foundationTitles.has(key)) continue;
    foundationTitles.add(key);
    dedupedFoundationRisks.push(risk);
  }

  const mergedForInsert = [...dedupedFoundationRisks, ...dedupedTemplateRisks];

  if (mergedForInsert.length === 0) {
    throw new Error(
      'Foundation and template risks had no usable titles after merge. ' +
        'Every project_risks row needs a non-empty risk_title.'
    );
  }

  const insertRows: ProjectRunRiskInsertRow[] = mergedForInsert.map((risk: any, idx: number) => {
    const templateRiskId =
      typeof risk?.id === 'string' && risk.id.length > 0
        ? risk.id
        : risk?.id != null && String(risk.id).length > 0
          ? String(risk.id)
          : null;
    if (!templateRiskId) {
      throw new Error('Risk row from database is missing id');
    }
    const fromStandardFoundation = foundationRiskIds.has(templateRiskId);
    return {
      project_run_id: projectRunId,
      template_risk_id: templateRiskId,
      from_standard_foundation: fromStandardFoundation,
      risk_title: risk.risk_title.trim(),
      risk_description: optionalDbTextForRiskCopy(risk.risk_description),
      likelihood: riskLevelTextOrHigh(risk.likelihood),
      severity: riskLevelTextOrHigh(risk.severity),
      schedule_impact_low_days: numberOrNullForRunRisk(risk.schedule_impact_low_days, 'schedule_impact_low_days'),
      schedule_impact_high_days: numberOrNullForRunRisk(
        risk.schedule_impact_high_days,
        'schedule_impact_high_days'
      ),
      budget_impact_low: numberOrNullForRunRisk(risk.budget_impact_low, 'budget_impact_low'),
      budget_impact_high: numberOrNullForRunRisk(risk.budget_impact_high, 'budget_impact_high'),
      mitigation_strategy: optionalDbTextForRiskCopy(risk.mitigation_strategy),
      mitigation_actions: sanitizeMitigationActionsForInsert(risk.mitigation_actions),
      mitigation_effort_level: optionalDbTextForRiskCopy(risk.mitigation_effort_level),
      mitigation_cost: numberOrNullForRunRisk(risk.mitigation_cost, 'mitigation_cost'),
      recommendation: optionalDbTextForRiskCopy(risk.recommendation),
      impact: riskLevelTextOrHigh(risk.impact ?? risk.severity),
      benefit: optionalDbTextForRiskCopy(risk.benefit),
      display_order: idx,
    };
  });

  const { data: existingForRun, error: existingErr } = await supabase
    .from('project_run_risks')
    .select('template_risk_id')
    .eq('project_run_id', projectRunId);

  if (existingErr) {
    throw existingErr;
  }

  const existingTemplateIds = new Set(
    (existingForRun ?? [])
      .map((r) => r.template_risk_id)
      .filter((id): id is string => typeof id === 'string' && id.length > 0)
  );

  const toBulkInsert = insertRows.filter(
    (r) => r.template_risk_id != null && !existingTemplateIds.has(r.template_risk_id)
  );
  const toUpsert = insertRows.filter(
    (r) => r.template_risk_id != null && existingTemplateIds.has(r.template_risk_id)
  );

  if (toBulkInsert.length > 0) {
    const { error: bulkInsertError } = await supabase.from('project_run_risks').insert(toBulkInsert);
    if (bulkInsertError) {
      throw bulkInsertError;
    }
  }

  if (toUpsert.length > 0) {
    await Promise.all(
      toUpsert.map((row) =>
        upsertProjectRunRiskRow(row).catch((rowErr) => {
          console.error('❌ project_run_risks row sync failed:', rowErr, {
            projectRunId,
            risk_title: row.risk_title,
            template_risk_id: row.template_risk_id,
          });
          throw rowErr;
        })
      )
    );
  }

  await fillMissingRunRiskLevels(projectRunId);
}

async function applyRiskFocusSessionToRun(runId: string): Promise<void> {
  const { data: row, error } = await supabase
    .from('project_runs')
    .select('completed_steps, customization_decisions')
    .eq('id', runId)
    .single();

  if (error) throw error;
  if (!row) throw new Error('Project run not found for Risk Radar finalize');

  const existingSteps = parseCompletedStepsColumn(row.completed_steps);
  const mergedSteps = [...new Set([...existingSteps, ...KICKOFF_UI_STEP_IDS])];

  let decisions: Record<string, unknown> = {};
  const raw = row.customization_decisions;
  if (raw != null) {
    if (typeof raw === 'string') {
      try {
        const parsed = JSON.parse(raw);
        if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
          decisions = { ...(parsed as Record<string, unknown>) };
        }
      } catch {
        decisions = {};
      }
    } else if (typeof raw === 'object' && !Array.isArray(raw)) {
      decisions = { ...(raw as Record<string, unknown>) };
    }
  }
  decisions.risk_focus = true;

  const completedStepsJson = JSON.parse(JSON.stringify(mergedSteps)) as Json;
  const decisionsJson = JSON.parse(JSON.stringify(decisions)) as Json;

  const { error: updErr } = await supabase
    .from('project_runs')
    .update({
      completed_steps: completedStepsJson,
      customization_decisions: decisionsJson,
      status: 'in-progress',
    })
    .eq('id', runId);

  if (updErr) throw updErr;
}

interface ProjectActionsContextType {
  currentProject: Project | null;
  currentProjectRun: ProjectRun | null;
  setCurrentProject: (project: Project | null) => void;
  setCurrentProjectRun: (projectRun: ProjectRun | null) => void;
  addProject: (project: Omit<Project, 'id' | 'createdAt' | 'updatedAt'>) => Promise<string | null>;
  createProjectRun: (
    project: Project,
    customName?: string,
    homeId?: string,
    options?: { riskFocusSession?: boolean }
  ) => Promise<string | null>;
  addProjectRun: (projectRun: Omit<ProjectRun, 'id' | 'createdAt' | 'updatedAt'>, onSuccess?: (projectRunId: string) => void) => Promise<void>;
  updateProject: (project: Project) => Promise<void>;
  updateProjectRun: (projectRun: ProjectRun) => Promise<void>;
  deleteProject: (projectId: string) => Promise<void>;
  deleteProjectRun: (projectRunId: string) => Promise<void>;
  refreshProjectRunFromTemplate: (runId: string) => Promise<void>;
}

// Reuse one context instance across hot reloads so consumers and the mounted
// provider never see different context identities.
const ProjectActionsContextStore = globalThis as typeof globalThis & {
  __projectPartnerProjectActionsContext?: React.Context<ProjectActionsContextType | undefined>;
};
const ProjectActionsContext =
  ProjectActionsContextStore.__projectPartnerProjectActionsContext ?? createContext<ProjectActionsContextType | undefined>(undefined);
ProjectActionsContextStore.__projectPartnerProjectActionsContext = ProjectActionsContext;

export const useProjectActions = () => {
  const context = useContext(ProjectActionsContext);
  if (context === undefined) {
    throw new Error('useProjectActions must be used within a ProjectActionsProvider');
  }
  return context;
};

interface ProjectActionsProviderProps {
  children: ReactNode;
}

export const ProjectActionsProvider: React.FC<ProjectActionsProviderProps> = ({ children }) => {
  const { user } = useAuth();
  const { isAdmin } = useUserRole();
  const { hasProjectOwnerRole } = useProjectOwner();
  const { refetchProjects, refetchProjectRuns, updateProjectsCache, updateProjectRunsCache, projects, projectRuns } = useProjectData();
  const { isGuest, addGuestProjectRun, updateGuestProjectRun, deleteGuestProjectRun } = useGuest();
  
  const [currentProject, setCurrentProject] = useState<Project | null>(null);
  const [currentProjectRun, setCurrentProjectRun] = useState<ProjectRun | null>(null);

  // Refs to track update state and implement debouncing
  const updateInProgressRef = useRef(false);
  const updateTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const lastUpdateRef = useRef<string>('');

  const addProject = useCallback(async (projectData: Omit<Project, 'id' | 'createdAt' | 'updatedAt'>): Promise<string | null> => {
    if (!user || (!isAdmin && !hasProjectOwnerRole)) {
      toast({
        title: "Error",
        description: "Only administrators or project owners can create projects",
        variant: "destructive",
      });
      return null;
    }

    // Check for duplicate project name (case-insensitive)
    const normalizedName = projectData.name.trim().toLowerCase();
    const { data: existingProjects, error: checkError } = await supabase
      .from('projects')
      .select('id, name')
      .ilike('name', projectData.name.trim());

    if (checkError) {
      await reportUserFacingError({
        source: 'project_actions',
        operation: 'validate_project_name_create',
        userId: user.id,
        error: checkError,
        userMessage: 'Failed to validate project name.',
        notificationTitle: 'Project name validation failed',
        toastPresenter: 'ui-toast',
      });
      return null;
    }

    if (existingProjects && existingProjects.length > 0) {
      const exactMatch = existingProjects.find(p => p.name.trim().toLowerCase() === normalizedName);
      if (exactMatch) {
        toast({
          title: "Duplicate Project Name",
          description: `A project with the name "${projectData.name}" already exists. Please choose a unique name.`,
          variant: "destructive",
        });
        return null;
      }
    }

    try {
      // Use database function for proper project_phases architecture
      const { data: projectId, error } = await supabase
        .rpc('create_project_with_standard_foundation', {
          p_project_name: projectData.name,
          p_project_description: projectData.description || '',
          p_category:
            Array.isArray(projectData.category) && projectData.category.length > 0
              ? projectData.category[0]
              : typeof projectData.category === 'string' && (projectData.category as string).trim()
                ? (projectData.category as string).trim()
                : undefined,
        });

      if (error) {
        // Check if error is due to duplicate name constraint
        if (error.code === '23505' && error.message.includes('idx_projects_name_unique')) {
          toast({
            title: "Duplicate Project Name",
            description: `A project with the name "${projectData.name}" already exists. Please choose a unique name.`,
            variant: "destructive",
          });
          return null;
        }
        throw error;
      }

      // Update the created project with additional fields not in RPC
      if (projectId) {
        const { error: updateError } = await supabase
          .from('projects')
          .update({
            skill_level: projectData.skillLevel || 'Intermediate',
            effort_level: projectData.effortLevel || 'Medium',
            estimated_time: projectData.estimatedTime || null,
            estimated_total_time: projectData.estimatedTotalTime || null,
            typical_project_size: projectData.typicalProjectSize || null,
            scaling_unit: projectData.scalingUnit || null,
            item_type: projectData.scalingUnit === 'per item' ? (projectData as any).itemType || null : null,
            project_challenges: projectData.projectChallenges || null,
            project_challenge_items:
              Array.isArray(projectData.projectChallengeItems) && projectData.projectChallengeItems.length > 0
                ? projectData.projectChallengeItems
                : null,
            custom_work_examples:
              Array.isArray(projectData.customWorkExamples) && projectData.customWorkExamples.length > 0
                ? projectData.customWorkExamples
                : null,
            project_type: projectData.projectType?.toLowerCase() === 'secondary' ? 'secondary' : 'primary',
            revision_number: 0,
          })
          .eq('id', projectId);

        if (updateError) {
          throw updateError;
        }
      }


      // Refetch projects so new template appears in context
      await refetchProjects();

      // NOTE: Standard phases for runs are always provided by the database via
      // get_project_workflow_with_standards / create_project_run_snapshot.
      // We do NOT synthesize or mutate phases on the client here to avoid
      // diverging from the canonical database representation.

      // Success toast is shown by callers after any follow-up steps (e.g. load row for editor).
      return projectId ?? null;
    } catch (error) {
      await reportUserFacingError({
        source: 'project_actions',
        operation: 'create_project',
        userId: user.id,
        error,
        userMessage: 'Failed to create project.',
        notificationTitle: 'Project creation failed',
        toastPresenter: 'ui-toast',
      });
      return null;
    }
  }, [user, isAdmin, hasProjectOwnerRole, refetchProjects]);

  const createProjectRun = useCallback(async (
    project: Project,
    customName?: string,
    homeId?: string,
    options?: { riskFocusSession?: boolean }
  ): Promise<string | null> => {
    if (!user) {
      toast({
        title: 'Sign in required',
        description: 'Sign in to create a project run.',
        variant: 'destructive',
      });
      return null;
    }

    try {
      // Same home resolution as catalog `addProjectRun` so Risk Radar starts do not omit home_id.
      const resolvedHomeId = homeId || (await getDefaultHomeIdForUser(user.id));

      const { data, error } = await supabase.rpc('create_project_run_snapshot', {
        p_project_id: project.id,
        p_user_id: user.id,
        p_run_name: customName || project.name,
        p_home_id: resolvedHomeId,
        p_start_date: new Date().toISOString(),
        p_plan_end_date: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString()
      });

      if (error) {
        console.error('❌ Error calling create_project_run_snapshot:', {
          error,
          message: error.message,
          details: error.details,
          hint: error.hint,
          code: error.code,
          fullError: JSON.stringify(error, null, 2)
        });
        // Show full error message to user
        toast({
          title: "Failed to Create Project Run",
          description: error.message || "Unknown error occurred while creating project run. Please check console for details.",
          variant: "destructive",
        });
        throw error;
      }

      if (!data) {
        console.error('❌ create_project_run_snapshot returned no ID');
        throw new Error('Project run creation returned no ID');
      }

      // Verify that phases were copied to the project run (immutable snapshot)
      const { data: createdRun, error: fetchError } = await supabase
        .from('project_runs')
        .select('id, phases, project_id, name')
        .eq('id', data)
        .single();

      if (fetchError) {
        console.error('❌ Error fetching created project run:', fetchError);
        throw fetchError;
      }

      // Validate phases exist AND match template phase count
      let parsedPhases: any[] = [];
      let phasesExist = false;
      
      if (createdRun.phases) {
        if (Array.isArray(createdRun.phases)) {
          parsedPhases = createdRun.phases;
          phasesExist = parsedPhases.length > 0;
        } else if (typeof createdRun.phases === 'string') {
          try {
            parsedPhases = JSON.parse(createdRun.phases);
            if (Array.isArray(parsedPhases)) {
              phasesExist = parsedPhases.length > 0;
            }
          } catch (e) {
            console.error('❌ Error parsing phases JSON:', e);
          }
        }
      }

      // Catalog templates often omit `phases` on the client; never call `.filter` on undefined.
      const templatePhases = Array.isArray(project.phases) ? project.phases : [];
      const templatePhasesCount = templatePhases.length;
      const runPhasesCount = parsedPhases.length;

      const templateIncorporatedCount = templatePhases.filter(p => p.isLinked === true).length;
      const runIncorporatedCount = parsedPhases.filter(p => p.isLinked === true).length;

      if (!phasesExist || runPhasesCount === 0) {
        console.error('❌ CRITICAL: Project run created without phases!', {
          runId: data,
          projectId: project.id,
          templateName: project.name,
          runPhases: createdRun.phases,
          runPhasesType: typeof createdRun.phases,
          templateHasPhases: !!(project.phases && project.phases.length > 0),
          templatePhasesCount,
          runPhasesCount
        });
        
        // Delete the invalid project run - it should not exist without phases
        await supabase
          .from('project_runs')
          .delete()
          .eq('id', data);
        
        throw new Error('Project run was created without phases. The create_project_run_snapshot database function failed. Please ensure the template has phases in the database and the function is working correctly.');
      }

      // CRITICAL: When the client has phase data, the run snapshot must cover it (RPC is source of truth).
      if (templatePhasesCount > 0 && runPhasesCount < templatePhasesCount) {
        console.error('❌ CRITICAL: Project run created with incomplete phases!', {
          runId: data,
          projectId: project.id,
          templateName: project.name,
          templatePhasesCount,
          runPhasesCount,
          missingPhases: templatePhasesCount - runPhasesCount,
          templateIncorporatedCount,
          runIncorporatedCount
        });
        
        // Delete the invalid project run - it must have all phases
        await supabase
          .from('project_runs')
          .delete()
          .eq('id', data);
        
        throw new Error(`Project run was created with only ${runPhasesCount} of ${templatePhasesCount} phases. This indicates a problem with the create_project_run_snapshot function. The project run must be a complete snapshot of the template.`);
      }
      
      if (templatePhasesCount > 0 && runIncorporatedCount < templateIncorporatedCount) {
        console.error('❌ CRITICAL: Project run missing incorporated phases!', {
          runId: data,
          projectId: project.id,
          templateName: project.name,
          templateIncorporatedCount,
          runIncorporatedCount,
          missingIncorporatedPhases: templateIncorporatedCount - runIncorporatedCount,
          templateIncorporatedPhaseNames: templatePhases.filter(p => p.isLinked === true).map(p => p.name),
          runIncorporatedPhaseNames: parsedPhases.filter(p => p.isLinked === true).map(p => p.name)
        });
        
        // Delete the invalid project run - it must include ALL phases including incorporated ones
        await supabase
          .from('project_runs')
          .delete()
          .eq('id', data);
        
        throw new Error(`Project run is missing ${templateIncorporatedCount - runIncorporatedCount} incorporated phases. The create_project_run_snapshot database function failed to copy incorporated phases. This is a critical error - project runs must be complete immutable snapshots.`);
      }

      // Verify spaces were created
      const { data: spacesData, error: spacesError } = await supabase
        .from('project_run_spaces')
        .select('id, space_name')
        .eq('project_run_id', data);
      
      if (spacesError) {
        console.warn('⚠️ Error checking spaces for new project run:', spacesError);
      } else {
        if (!spacesData || spacesData.length === 0) {
          console.error('❌ CRITICAL: No spaces created for project run! Default "Room 1" should have been created.');
        }
      }

      // Risk management rules:
      // - Foundation risks + project risks are assembled ONLY at project run creation.
      // - Mitigation/action tracking is maintained at `project_run_risks` level.
      // - Run-specific risks (user-added later) have `template_risk_id = null` and must not be modified.
      // - Sync merged foundation + template `project_risks` onto `project_run_risks` via per-row upsert
      //   (RPC may pre-seed rows; bulk delete is avoided so RLS/policy quirks cannot block launch).
      try {
        const templateRootIdForRisks = await resolveTemplateRootIdForRisks(project.id);
        await syncFoundationAndTemplateRisksToProjectRun(data, templateRootIdForRisks);
        // Stage 2 and 3: personalize the scores and translate the quality analysis into the
        // run's risk list. Runs after the template sync, which must have put the register rows
        // in place for the scoring to attach to.
        await applyProjectRiskLogicToRun(data, templateRootIdForRisks);
      } catch (riskAssemblyError) {
        console.error('❌ Risk assembly failed; deleting created run for consistency:', riskAssemblyError);
        await supabase.from('project_runs').delete().eq('id', data);
        await reportAndThrowUserFacingError({
          source: 'project_actions',
          operation: 'assemble_project_run_risks',
          userId: user.id,
          projectId: project.id,
          projectRunId: data,
          error: riskAssemblyError,
          userMessage: 'Could not build the risk list for this project.',
          notificationTitle: 'Project risk assembly failed',
          toastPresenter: 'ui-toast',
        });
      }

      try {
        const templateRootIdForBudget = await resolveTemplateRootIdForRisks(project.id);
        await assembleProjectRunBudget(data, templateRootIdForBudget);
      } catch (budgetAssemblyError) {
        console.error('❌ Budget assembly failed; deleting created run for consistency:', budgetAssemblyError);
        await supabase.from('project_runs').delete().eq('id', data);
        await reportAndThrowUserFacingError({
          source: 'project_actions',
          operation: 'assemble_project_run_budget',
          userId: user.id,
          projectId: project.id,
          projectRunId: data,
          error: budgetAssemblyError,
          userMessage: 'Could not build the budget plan for this project.',
          notificationTitle: 'Project budget assembly failed',
          toastPresenter: 'ui-toast',
        });
      }

      try {
        await Promise.all([copyQualityLevelsToProjectRun(data), copyAssumptionsToProjectRun(data)]);
      } catch (snapshotCopyError) {
        console.error('❌ Quality/assumptions snapshot failed; deleting created run:', snapshotCopyError);
        await supabase.from('project_runs').delete().eq('id', data);
        await reportAndThrowUserFacingError({
          source: 'project_actions',
          operation: 'copy_project_quality_or_assumptions_to_run',
          userId: user.id,
          projectId: project.id,
          projectRunId: data,
          error: snapshotCopyError,
          userMessage: 'Could not snapshot quality goals or assumptions for this project.',
          notificationTitle: 'Project snapshot failed',
          toastPresenter: 'ui-toast',
        });
      }

      // Update additional fields that the function doesn't handle
      const hasChallengeItems =
        Array.isArray(project.projectChallengeItems) && project.projectChallengeItems.length > 0;
      const hasCustomWorkExamples =
        Array.isArray(project.customWorkExamples) && project.customWorkExamples.length > 0;
      if (
        customName ||
        project.projectChallenges ||
        hasChallengeItems ||
        hasCustomWorkExamples ||
        project.scalingUnit ||
        project.estimatedTimePerUnit
      ) {
        await supabase
          .from('project_runs')
          .update({
            custom_project_name: customName || null,
            project_challenges: project.projectChallenges || null,
            project_challenge_items: hasChallengeItems ? project.projectChallengeItems : null,
            custom_work_examples: hasCustomWorkExamples ? project.customWorkExamples : null,
            scaling_unit: project.scalingUnit || null,
            estimated_time_per_unit: project.estimatedTimePerUnit || null
          })
          .eq('id', data);
      }

      if (options?.riskFocusSession) {
        try {
          await applyRiskFocusSessionToRun(data);
        } catch (riskFocusFinalizeError) {
          console.error('❌ Risk Radar finalize failed; deleting created run:', riskFocusFinalizeError);
          await supabase.from('project_runs').delete().eq('id', data);
          throw riskFocusFinalizeError;
        }
      }

      await refetchProjectRuns();
      return data || null;
    } catch (error) {
      if (!isAlreadyReportedError(error)) {
        await reportUserFacingError({
          source: 'project_actions',
          operation: 'create_project_run',
          userId: user.id,
          projectId: project.id,
          error,
          userMessage: 'Failed to create project run.',
          notificationTitle: 'Project run creation failed',
          toastPresenter: 'ui-toast',
        });
      }
      return null;
    }
  }, [user, refetchProjectRuns]);

  const addProjectRun = useCallback(async (
    projectRunData: Omit<ProjectRun, 'id' | 'createdAt' | 'updatedAt'>, 
    onSuccess?: (projectRunId: string) => void
  ) => {
    if (isGuest) {
      // Handle guest mode
      addGuestProjectRun(projectRunData);
      const guestId = `guest_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`;
      if (onSuccess) {
        onSuccess(guestId);
      }
      return;
    }

    if (!user) return;

    try {
      const defaultHomeId = await getDefaultHomeIdForUser(user.id);

      // Use RPC function to create immutable project run snapshot
      const { data: newProjectRunId, error } = await supabase
        .rpc('create_project_run_snapshot', {
          p_project_id: projectRunData.projectId,
          p_user_id: user.id,
          p_run_name: projectRunData.name,
          p_home_id: defaultHomeId,
          p_start_date: projectRunData.startDate.toISOString(),
          p_plan_end_date: projectRunData.planEndDate.toISOString()
        });

      if (error) throw error;

      // Same foundation + template risk merge as createProjectRun / Risk Radar (catalog uses addProjectRun only).
      if (newProjectRunId) {
        try {
          const templateRootIdForRisks = await resolveTemplateRootIdForRisks(projectRunData.projectId);
          await syncFoundationAndTemplateRisksToProjectRun(newProjectRunId, templateRootIdForRisks);
          await applyProjectRiskLogicToRun(newProjectRunId, templateRootIdForRisks);
        } catch (riskAssemblyError) {
          console.error('❌ Risk assembly failed; deleting created run:', riskAssemblyError);
          await supabase.from('project_runs').delete().eq('id', newProjectRunId);
          await reportAndThrowUserFacingError({
            source: 'project_actions',
            operation: 'assemble_project_run_risks',
            userId: user.id,
            projectId: projectRunData.projectId,
            projectRunId: newProjectRunId,
            error: riskAssemblyError,
            userMessage: 'Could not build the risk list for this project.',
            notificationTitle: 'Project risk assembly failed',
            toastPresenter: 'ui-toast',
          });
        }

        try {
          const templateRootIdForBudget = await resolveTemplateRootIdForRisks(projectRunData.projectId);
          await assembleProjectRunBudget(newProjectRunId, templateRootIdForBudget);
        } catch (budgetAssemblyError) {
          console.error('❌ Budget assembly failed; deleting created run:', budgetAssemblyError);
          await supabase.from('project_runs').delete().eq('id', newProjectRunId);
          await reportAndThrowUserFacingError({
            source: 'project_actions',
            operation: 'assemble_project_run_budget',
            userId: user.id,
            projectId: projectRunData.projectId,
            projectRunId: newProjectRunId,
            error: budgetAssemblyError,
            userMessage: 'Could not build the budget plan for this project.',
            notificationTitle: 'Project budget assembly failed',
            toastPresenter: 'ui-toast',
          });
        }

        try {
          await Promise.all([
            copyQualityLevelsToProjectRun(newProjectRunId),
            copyAssumptionsToProjectRun(newProjectRunId),
          ]);
        } catch (snapshotCopyError) {
          console.error('❌ Quality/assumptions snapshot failed; deleting created run:', snapshotCopyError);
          await supabase.from('project_runs').delete().eq('id', newProjectRunId);
          await reportAndThrowUserFacingError({
            source: 'project_actions',
            operation: 'copy_project_quality_or_assumptions_to_run',
            userId: user.id,
            projectId: projectRunData.projectId,
            projectRunId: newProjectRunId,
            error: snapshotCopyError,
            userMessage: 'Could not snapshot quality goals or assumptions for this project.',
            notificationTitle: 'Project snapshot failed',
            toastPresenter: 'ui-toast',
          });
        }
      }

      // Update project run with additional fields that aren't copied by the RPC function
      // The RPC function only copies phases, so we need to update description and other metadata
      if (newProjectRunId) {
        const updateFields: any = {
          updated_at: new Date().toISOString()
        };
        
        // Update description (even if empty string - ensures it's set from template)
        if (projectRunData.description !== undefined) {
          updateFields.description = projectRunData.description || null;
        }
        
        // Only update other fields if they are provided in projectRunData
        if (projectRunData.category !== undefined) {
          updateFields.category = Array.isArray(projectRunData.category) 
            ? projectRunData.category 
            : (projectRunData.category ? [projectRunData.category] : null);
        }
        if (projectRunData.effortLevel !== undefined) updateFields.effort_level = projectRunData.effortLevel || null;
        if (projectRunData.skillLevel !== undefined) updateFields.skill_level = projectRunData.skillLevel || null;
        if (projectRunData.estimatedTime !== undefined) updateFields.estimated_time = projectRunData.estimatedTime || null;
        if ((projectRunData as any).estimatedTotalTime !== undefined) updateFields.estimated_total_time = (projectRunData as any).estimatedTotalTime || null;
        if ((projectRunData as any).typicalProjectSize !== undefined) updateFields.typical_project_size = (projectRunData as any).typicalProjectSize || null;
        if (projectRunData.scalingUnit !== undefined) updateFields.scaling_unit = projectRunData.scalingUnit || null;
        if ((projectRunData as any).itemType !== undefined) updateFields.item_type = (projectRunData as any).itemType || null;
        if (projectRunData.projectChallenges !== undefined) updateFields.project_challenges = projectRunData.projectChallenges || null;
        if (projectRunData.projectChallengeItems !== undefined) {
          updateFields.project_challenge_items =
            Array.isArray(projectRunData.projectChallengeItems) && projectRunData.projectChallengeItems.length > 0
              ? projectRunData.projectChallengeItems
              : null;
        }
        if (projectRunData.customWorkExamples !== undefined) {
          updateFields.custom_work_examples =
            Array.isArray(projectRunData.customWorkExamples) && projectRunData.customWorkExamples.length > 0
              ? projectRunData.customWorkExamples
              : null;
        }
        
        // Always update (at minimum updated_at, but usually description and other fields too)
        const { error: updateError } = await supabase
          .from('project_runs')
          .update(updateFields)
          .eq('id', newProjectRunId);
        
        if (updateError) {
          await reportUserFacingError({
            source: 'project_actions',
            operation: 'update_project_run_metadata_after_create',
            userId: user.id,
            projectId: projectRunData.projectId,
            projectRunId: newProjectRunId,
            error: updateError,
            userMessage: 'Could not save project run details.',
            notificationTitle: 'Project run metadata update failed',
            toastPresenter: 'ui-toast',
          });
        }
      }

      // Refetch to get the complete project run data
      await refetchProjectRuns();

      // Defer navigation until after React applies context updates from refetch (setState is async).
      const notifySuccess = () => {
        if (newProjectRunId && onSuccess) {
          onSuccess(newProjectRunId);
        } else if (newProjectRunId) {
          window.dispatchEvent(
            new CustomEvent('navigate-to-kickoff', {
              detail: { projectRunId: newProjectRunId },
            })
          );
        }
      };
      queueMicrotask(notifySuccess);
    } catch (error) {
      if (!isAlreadyReportedError(error)) {
        await reportUserFacingError({
          source: 'project_actions',
          operation: 'add_project_run',
          userId: user.id,
          projectId: projectRunData.projectId,
          error,
          userMessage: 'Failed to add project run.',
          notificationTitle: 'Project run start failed',
          toastPresenter: 'ui-toast',
        });
      }
      // Re-throw error so caller can handle it
      throw error;
    }
  }, [isGuest, addGuestProjectRun, user, refetchProjectRuns]);

  const updateProject = useCallback(async (project: Project) => {
    if (!user || !isAdmin) {
      toast({
        title: "Error",
        description: "Only administrators can update projects",
        variant: "destructive",
      });
      return;
    }

    try {
      
      // Check for duplicate project name if name is being changed
      if (project.name && project.name.trim()) {
        const normalizedName = project.name.trim().toLowerCase();
        const { data: existingProjects, error: checkError } = await supabase
          .from('projects')
          .select('id, name')
          .neq('id', project.id) // Exclude current project
          .ilike('name', project.name.trim());

        if (checkError) {
          await reportUserFacingError({
            source: 'project_actions',
            operation: 'validate_project_name_update',
            userId: user.id,
            projectId: project.id,
            error: checkError,
            userMessage: 'Failed to validate project name.',
            notificationTitle: 'Project name validation failed',
            toastPresenter: 'ui-toast',
          });
          return;
        }

        if (existingProjects && existingProjects.length > 0) {
          const exactMatch = existingProjects.find(p => p.name.trim().toLowerCase() === normalizedName);
          if (exactMatch) {
            toast({
              title: "Duplicate Project Name",
              description: `A project with the name "${project.name}" already exists. Please choose a unique name.`,
              variant: "destructive",
            });
            return;
          }
        }
      }
      
      // For all projects (including Standard Project), we DON'T update phases JSON
      // The database triggers will automatically rebuild it from template_operations/template_steps
      
      // Update only the project metadata (not phases)
      const projectMeta: Record<string, unknown> = {
        name: project.name,
        description: project.description,
        category: Array.isArray(project.category) ? project.category : (project.category ? [project.category] : []),
        scaling_unit: project.scalingUnit,
        item_type: project.scalingUnit === 'per item' ? (project as any).itemType ?? null : null,
        skill_level: project.skillLevel,
        effort_level: project.effortLevel,
        estimated_time: project.estimatedTime,
        estimated_total_time: project.estimatedTotalTime ?? null,
        typical_project_size: project.typicalProjectSize ?? null,
        project_challenges: project.projectChallenges,
        project_challenge_items:
          Array.isArray(project.projectChallengeItems) && project.projectChallengeItems.length > 0
            ? project.projectChallengeItems
            : null,
        custom_work_examples:
          Array.isArray(project.customWorkExamples) && project.customWorkExamples.length > 0
            ? project.customWorkExamples
            : null,
        image: project.image,
        updated_at: new Date().toISOString()
      };
      if (project.instructionsDataSources !== undefined) {
        projectMeta.instructions_data_sources = project.instructionsDataSources;
      }

      const { error: updateError } = await supabase
        .from('projects')
        .update(projectMeta)
        .eq('id', project.id);

      if (updateError) {
        // Check if error is due to duplicate name constraint
        if (updateError.code === '23505' && updateError.message.includes('idx_projects_name_unique')) {
          toast({
            title: "Duplicate Project Name",
            description: `A project with the name "${project.name}" already exists. Please choose a unique name.`,
            variant: "destructive",
          });
          return;
        }
        console.error('❌ Error updating project:', updateError);
        throw updateError;
      }
      
      // NOTE: step_number was renamed to display_order in template_steps
      // Ordering is handled by position_rule/position_value for phases and display_order for steps

      // Optimistically update cache
      const updatedProjects = projects.map(p => p.id === project.id ? project : p);
      updateProjectsCache(updatedProjects);
      
      if (currentProject?.id === project.id) {
        setCurrentProject(project);
      }
      
    } catch (error) {
      await reportUserFacingError({
        source: 'project_actions',
        operation: 'update_project',
        userId: user.id,
        projectId: project.id,
        error,
        userMessage: 'Failed to update project.',
        notificationTitle: 'Project update failed',
        toastPresenter: 'ui-toast',
      });
    }
  }, [user, isAdmin, projects, updateProjectsCache, currentProject, setCurrentProject]);

  const updateProjectRun = useCallback(async (projectRun: ProjectRun) => {
    if (isGuest) {
      // Handle guest mode
      updateGuestProjectRun(projectRun);
      return;
    }

    if (!user) return;

    // Create a unique key for this update to detect duplicates
    // Include budget_data, issue_reports, time_tracking, and initial budget fields to ensure these updates are never skipped
    const budgetDataKey = projectRun.budget_data ? JSON.stringify(projectRun.budget_data) : 'null';
    const issueReportsKey = projectRun.issue_reports ? JSON.stringify(projectRun.issue_reports) : 'null';
    const timeTrackingKey = projectRun.time_tracking ? JSON.stringify(projectRun.time_tracking) : 'null';
    const initialBudgetKey = (projectRun as any).initial_budget !== undefined ? String((projectRun as any).initial_budget) : 'undefined';
    const initialTimelineKey = (projectRun as any).initial_timeline !== undefined ? String((projectRun as any).initial_timeline) : 'undefined';
    const initialSizingKey = (projectRun as any).initial_sizing !== undefined ? String((projectRun as any).initial_sizing) : 'undefined';
    const initialQualityGoalKey =
      (projectRun as any).initial_quality_goal !== undefined
        ? String((projectRun as any).initial_quality_goal)
        : 'undefined';

    // Include fields that can change independently (e.g. schedule_optimization_method)
    const scheduleOptimizationMethodKey = JSON.stringify((projectRun as any).schedule_optimization_method);

    const progressReportingStyleKey = JSON.stringify((projectRun as any).progress_reporting_style);
    const shouldIncludeProgressReportingStyleKey =
      progressReportingStyleKey !== JSON.stringify(currentProjectRun?.progress_reporting_style);

    const qualityControlSettingsKey = JSON.stringify(
      mergeQualityControlSettings((projectRun as any).quality_control_settings ?? null)
    );

    const instructionLevelPreferenceKey = JSON.stringify(
      (projectRun as any).instruction_level_preference ?? null
    );

    // Full decisions blob (spaces, choices, planning tools, etc.) - not just selected_planning_tools.
    // Keying only on tools caused Save and Close to be skipped after kickoff set the same tools list.
    const customizationDecisionsKey = JSON.stringify(
      parseCustomizationDecisions(projectRun.customization_decisions)
    );
    const homeIdKey = String((projectRun as any).home_id ?? '');

    const updateKeyParts = [
      projectRun.id,
      projectRun.status,
      projectRun.progress,
      JSON.stringify(projectRun.completedSteps),
      budgetDataKey,
      issueReportsKey,
      timeTrackingKey,
      initialBudgetKey,
      initialTimelineKey,
      initialSizingKey,
      initialQualityGoalKey,
      scheduleOptimizationMethodKey,
      qualityControlSettingsKey,
      instructionLevelPreferenceKey,
      customizationDecisionsKey,
      homeIdKey,
      scheduleEventsUpdateFingerprint(projectRun),
      shoppingChecklistUpdateFingerprint(projectRun),
      ...(shouldIncludeProgressReportingStyleKey ? [progressReportingStyleKey] : [])
    ];

    const updateKey = updateKeyParts.join('-');
    
    // Skip if this is the exact same update as the last one
    if (lastUpdateRef.current === updateKey) {
      return;
    }

    // Clear any pending updates
    if (updateTimeoutRef.current) {
      clearTimeout(updateTimeoutRef.current);
    }

    // IMMEDIATE optimistic cache update - no debounce for step completion
    // Ensure progress is always a number (handle null, undefined, or missing)
    const safeProgress = Math.round(projectRun.progress ?? 0);
    const updatedProjectRun = { ...projectRun, progress: safeProgress };
    
    // CRITICAL: Ensure initial_budget, initial_timeline, initial_sizing, initial_quality_goal are preserved
    // These come from the database as snake_case but need to be in the context object
    if ((projectRun as any).initial_budget !== undefined) {
      (updatedProjectRun as any).initial_budget = (projectRun as any).initial_budget;
    }
    if ((projectRun as any).initial_timeline !== undefined) {
      (updatedProjectRun as any).initial_timeline = (projectRun as any).initial_timeline;
    }
    if ((projectRun as any).initial_sizing !== undefined) {
      (updatedProjectRun as any).initial_sizing = (projectRun as any).initial_sizing;
    }
    if ((projectRun as any).initial_quality_goal !== undefined) {
      (updatedProjectRun as any).initial_quality_goal = (projectRun as any).initial_quality_goal;
    }
    
    const updatedProjectRuns = projectRuns.map(run => run.id === projectRun.id ? updatedProjectRun : run);
    updateProjectRunsCache(updatedProjectRuns);
    
    if (currentProjectRun?.id === projectRun.id) {
      setCurrentProjectRun(updatedProjectRun);
    }

    // CRITICAL: For budget_data, issue_reports, time_tracking, initial budget fields, and kickoff completion updates, save immediately
    // These are user-initiated changes that must be persisted right away
    const isBudgetDataUpdate = projectRun.budget_data !== undefined;
    const isIssueReportsUpdate = projectRun.issue_reports !== undefined;
    const isTimeTrackingUpdate = projectRun.time_tracking !== undefined;
    const isInitialBudgetUpdate = (projectRun as any).initial_budget !== undefined;
    const isInitialTimelineUpdate = (projectRun as any).initial_timeline !== undefined;
    const isInitialSizingUpdate = (projectRun as any).initial_sizing !== undefined;
    const isInitialQualityGoalUpdate = (projectRun as any).initial_quality_goal !== undefined;
    // Check if this is a kickoff completion update (status changing to 'in-progress' with kickoff steps completed)
    const incomingKickoffComplete = isKickoffPhaseComplete(projectRun.completedSteps || []);
    const previousKickoffComplete = isKickoffPhaseComplete(currentProjectRun?.completedSteps || []);
    const isKickoffCompletion =
      projectRun.status === 'in-progress' &&
      incomingKickoffComplete &&
      (currentProjectRun?.status !== 'in-progress' || !previousKickoffComplete);
    const qcIncoming = (projectRun as any).quality_control_settings;
    const isQualityControlSettingsUpdate =
      qcIncoming !== undefined &&
      JSON.stringify(mergeQualityControlSettings(qcIncoming)) !==
        JSON.stringify(mergeQualityControlSettings(currentProjectRun?.quality_control_settings ?? null));
    const previousCustomizationDecisionsKey = JSON.stringify(
      parseCustomizationDecisions(currentProjectRun?.customization_decisions)
    );
    const isCustomizationDecisionsChange =
      customizationDecisionsKey !== previousCustomizationDecisionsKey;
    const isHomeIdChange =
      String((projectRun as any).home_id ?? '') !==
      String((currentProjectRun as any)?.home_id ?? '');
    const isInstructionLevelPreferenceUpdate =
      (projectRun as any).instruction_level_preference !==
      (currentProjectRun as any)?.instruction_level_preference;
    const prevCompleted = currentProjectRun?.completedSteps || [];
    const nextCompleted = projectRun.completedSteps || [];
    const isKickoffStepProgressUpdate = (KICKOFF_UI_STEP_IDS as readonly string[]).some(
      (id) => nextCompleted.includes(id) !== prevCompleted.includes(id)
    );
    const isStatusChange = projectRun.status !== currentProjectRun?.status;
    const requiresImmediateSave =
      isBudgetDataUpdate ||
      isIssueReportsUpdate ||
      isTimeTrackingUpdate ||
      isInitialBudgetUpdate ||
      isInitialTimelineUpdate ||
      isInitialSizingUpdate ||
      isInitialQualityGoalUpdate ||
      isKickoffCompletion ||
      isKickoffStepProgressUpdate ||
      isQualityControlSettingsUpdate ||
      isCustomizationDecisionsChange ||
      isHomeIdChange ||
      isInstructionLevelPreferenceUpdate ||
      isStatusChange;
    
    // For immediate saves (budget, issues, time tracking), execute right away
    // For other updates, debounce to avoid excessive database writes
    const saveToDatabase = async () => {
      // Prevent concurrent updates — retry with latest cache merge, not a stale closed-over payload
      if (updateInProgressRef.current) {
        setTimeout(() => {
          const latest =
            projectRuns.find((r) => r.id === projectRun.id) ?? currentProjectRun;
          if (!latest || latest.id !== projectRun.id) {
            void updateProjectRun(projectRun);
            return;
          }
          const mergedCompleted = [
            ...new Set([
              ...(latest.completedSteps || []),
              ...(projectRun.completedSteps || []),
            ]),
          ];
          void updateProjectRun({
            ...latest,
            ...projectRun,
            completedSteps: mergedCompleted,
          });
        }, 100);
        return;
      }

      updateInProgressRef.current = true;
      lastUpdateRef.current = updateKey;

      try {
        // CRITICAL: Fetch current values from database to preserve settings that might be omitted
        // in certain update payloads (e.g. when changing schedule_optimization_method).
        let preservedBudget = (projectRun as any).initial_budget;
        let preservedTimeline = (projectRun as any).initial_timeline;
        let preservedSizing = (projectRun as any).initial_sizing;
        let preservedQualityGoal = (projectRun as any).initial_quality_goal;

        let preservedProgressReportingStyle = (projectRun as any).progress_reporting_style;
        let preservedScheduleOptimizationMethod = (projectRun as any).schedule_optimization_method;
        let preservedQualityControlSettings = (projectRun as any).quality_control_settings;
        let mergedCompletedSteps = Array.isArray(projectRun.completedSteps)
          ? [...projectRun.completedSteps]
          : [];
        
        // Always merge completed_steps from DB so concurrent/debounced writes cannot drop kickoff steps
        {
          const { data: currentRun, error: fetchError } = await supabase
            .from('project_runs')
            .select(
              'completed_steps, initial_budget, initial_timeline, initial_sizing, initial_quality_goal, progress_reporting_style, schedule_optimization_method, quality_control_settings'
            )
            .eq('id', projectRun.id)
            .single();
          
          if (!fetchError && currentRun) {
            const dbSteps = parseCompletedStepsColumn(currentRun.completed_steps);
            mergedCompletedSteps = [...new Set([...dbSteps, ...mergedCompletedSteps])];

            // Only use database values if the field was undefined (not explicitly set to null)
            if (preservedBudget === undefined) {
              preservedBudget = currentRun.initial_budget;
            }
            if (preservedTimeline === undefined) {
              preservedTimeline = currentRun.initial_timeline;
            }
            if (preservedSizing === undefined) {
              preservedSizing = currentRun.initial_sizing;
            }
            if (preservedQualityGoal === undefined) {
              preservedQualityGoal = currentRun.initial_quality_goal;
            }

            if (preservedProgressReportingStyle === undefined) {
              preservedProgressReportingStyle = currentRun.progress_reporting_style;
            }

            if (preservedScheduleOptimizationMethod === undefined) {
              preservedScheduleOptimizationMethod = currentRun.schedule_optimization_method;
            }

            if (preservedQualityControlSettings === undefined) {
              preservedQualityControlSettings = currentRun.quality_control_settings;
            }
          }
        }

        // If these settings are still undefined after attempting to preserve from the DB,
        // the database schema is missing the required columns or returned unexpected data.
        if (preservedProgressReportingStyle === undefined) {
          throw new Error('progress_reporting_style is missing from project run data');
        }
        if (preservedScheduleOptimizationMethod === undefined) {
          throw new Error('schedule_optimization_method is missing from project run data');
        }

        // New runs from create_project_run_snapshot may leave these NULL; NOT NULL / CHECK
        // constraints reject PATCH with null. Use the same defaults as documented migrations.
        const VALID_PROGRESS_REPORTING_STYLES = new Set(['linear', 'exponential', 'time-based']);
        const VALID_SCHEDULE_OPTIMIZATION_METHODS = new Set(['single-piece-flow', 'batch-flow']);
        if (
          preservedProgressReportingStyle == null ||
          typeof preservedProgressReportingStyle !== 'string' ||
          !VALID_PROGRESS_REPORTING_STYLES.has(preservedProgressReportingStyle)
        ) {
          preservedProgressReportingStyle = 'linear';
        }
        if (
          preservedScheduleOptimizationMethod == null ||
          typeof preservedScheduleOptimizationMethod !== 'string' ||
          !VALID_SCHEDULE_OPTIMIZATION_METHODS.has(preservedScheduleOptimizationMethod)
        ) {
          preservedScheduleOptimizationMethod = 'single-piece-flow';
        }

        const isPlanningCompletionTransition =
          projectRun.planningCompletedAt != null && currentProjectRun?.planningCompletedAt == null;

        let planningBaselinePayload: ReturnType<typeof buildPlanningScopeBaseline> | null = null;
        if (projectRun.planningCompletedAt != null) {
          if (isPlanningCompletionTransition) {
            planningBaselinePayload = buildPlanningScopeBaseline(
              projectRun,
              projectRun.planningCompletedAt
            );
          } else {
            const { data: baselineCheck, error: baselineCheckError } = await supabase
              .from('project_runs')
              .select('planning_scope_baseline')
              .eq('id', projectRun.id)
              .single();
            if (!baselineCheckError && baselineCheck?.planning_scope_baseline == null) {
              planningBaselinePayload = buildPlanningScopeBaseline(
                projectRun,
                projectRun.planningCompletedAt
              );
            }
          }
        }

        const updateData = {
          name: projectRun.name,
          description: projectRun.description,
          start_date: projectRun.startDate.toISOString(),
          plan_end_date: projectRun.planEndDate.toISOString(),
          end_date: projectRun.endDate?.toISOString(),
          status: projectRun.status,
          project_leader: projectRun.projectLeader,
          accountability_partner: projectRun.accountabilityPartner,
          custom_project_name: projectRun.customProjectName,
          home_id: (projectRun as any).home_id || null,
          current_phase_id: projectRun.currentPhaseId,
          current_operation_id: projectRun.currentOperationId,
          current_step_id: projectRun.currentStepId,
          completed_steps: JSON.stringify(mergedCompletedSteps),
          progress: safeProgress || 0,
          phases: JSON.stringify(projectRun.phases),
          category: Array.isArray(projectRun.category) ? projectRun.category.join(', ') : projectRun.category,
          estimated_time: projectRun.estimatedTime,
          customization_decisions: projectRun.customization_decisions ? JSON.stringify(projectRun.customization_decisions) : null,
          budget_data: projectRun.budget_data ? JSON.stringify(projectRun.budget_data) : null,
          issue_reports: projectRun.issue_reports ? JSON.stringify(projectRun.issue_reports) : null,
          time_tracking: projectRun.time_tracking ? JSON.stringify(projectRun.time_tracking) : null,
          project_photos: projectRun.project_photos ? JSON.stringify(projectRun.project_photos) : null,
          phase_ratings: projectRun.phase_ratings ? JSON.stringify(projectRun.phase_ratings) : null,
          schedule_events: projectRun.schedule_events ? JSON.stringify(projectRun.schedule_events) : null,
          shopping_checklist_data: projectRun.shopping_checklist_data ? JSON.stringify(projectRun.shopping_checklist_data) : null,
          progress_reporting_style: preservedProgressReportingStyle,
          schedule_optimization_method: preservedScheduleOptimizationMethod,
          instruction_level_preference: (projectRun as any).instruction_level_preference || null,
          initial_budget: preservedBudget !== undefined ? preservedBudget : null,
          initial_timeline: preservedTimeline !== undefined ? preservedTimeline : null,
          initial_sizing: preservedSizing !== undefined ? preservedSizing : null,
          initial_quality_goal: preservedQualityGoal !== undefined ? preservedQualityGoal : null,
          ...(projectRun.firstScheduleFinishAt
            ? { first_schedule_finish_at: projectRun.firstScheduleFinishAt.toISOString() }
            : {}),
          updated_at: new Date().toISOString(),
          ...(projectRun.planningCompletedAt != null
            ? {
                planning_completed_at: projectRun.planningCompletedAt.toISOString()
              }
            : {}),
          ...(planningBaselinePayload != null
            ? { planning_scope_baseline: planningBaselinePayload as unknown as Json }
            : {}),
          ...(preservedQualityControlSettings !== undefined
            ? {
                quality_control_settings:
                  preservedQualityControlSettings === null
                    ? null
                    : JSON.stringify(mergeQualityControlSettings(preservedQualityControlSettings))
              }
            : {}),
          ...((projectRun as any).open_decision_count !== undefined
            ? { open_decision_count: (projectRun as any).open_decision_count }
            : {}),
        };

        const { error } = await supabase
          .from('project_runs')
          .update(updateData)
          .eq('id', projectRun.id)
          .eq('user_id', user.id);

        if (error) {
          console.error('❌ ProjectActions - Database update error:', error.message, error);
          throw error;
        }

        if (planningBaselinePayload != null) {
          const merged = { ...projectRun, planningScopeBaseline: planningBaselinePayload };
          const updatedRuns = projectRuns.map((r) => (r.id === projectRun.id ? merged : r));
          updateProjectRunsCache(updatedRuns);
          if (currentProjectRun?.id === projectRun.id) {
            setCurrentProjectRun(merged);
          }
        }

        const shouldLogPlanningChanges =
          currentProjectRun?.planningCompletedAt != null && !isPlanningCompletionTransition;
        if (shouldLogPlanningChanges) {
          const summaries = collectPlanningToolChangeSummaries(currentProjectRun, projectRun);
          if (summaries.length > 0) {
            await appendPlanningChangeEvents({
              projectRunId: projectRun.id,
              userId: user.id,
              planningCompletedAt: currentProjectRun.planningCompletedAt,
              events: summaries,
            });
          }
        }
        
      } catch (error) {
        await reportUserFacingError({
          source: 'project_actions',
          operation: 'update_project_run',
          userId: user.id,
          projectId: projectRun.projectId,
          projectRunId: projectRun.id,
          error,
          userMessage: 'Failed to update project run.',
          notificationTitle: 'Project run update failed',
          toastPresenter: 'ui-toast',
        });
      } finally {
        updateInProgressRef.current = false;
      }
    };
    
    if (requiresImmediateSave) {
      // Await so callers (e.g. Project Customizer Save and Close) finish before
      // dispatching refetch events that would otherwise read stale DB rows.
      await saveToDatabase();
    } else {
      // Debounce other updates
      updateTimeoutRef.current = setTimeout(() => {
        void saveToDatabase();
      }, 300);
    }
  }, [isGuest, updateGuestProjectRun, user, projectRuns, updateProjectRunsCache, currentProjectRun, setCurrentProjectRun]);

  const deleteProject = useCallback(async (projectId: string) => {
    if (!user || !isAdmin) {
      toast({
        title: "Error",
        description: "Only administrators can delete projects",
        variant: "destructive",
      });
      return;
    }

    try {
      const { error } = await supabase
        .from('projects')
        .delete()
        .eq('id', projectId);

      if (error) throw error;

      // Optimistically update cache
      const updatedProjects = projects.filter(p => p.id !== projectId);
      updateProjectsCache(updatedProjects);
      
      if (currentProject?.id === projectId) {
        setCurrentProject(null);
      }
    } catch (error) {
      await reportUserFacingError({
        source: 'project_actions',
        operation: 'delete_project',
        userId: user.id,
        projectId,
        error,
        userMessage: 'Failed to delete project.',
        notificationTitle: 'Project deletion failed',
        toastPresenter: 'ui-toast',
      });
    }
  }, [user, isAdmin, projects, updateProjectsCache, currentProject, setCurrentProject]);

  const deleteProjectRun = useCallback(async (projectRunId: string) => {
    if (isGuest) {
      // Handle guest mode
      deleteGuestProjectRun(projectRunId);
      return;
    }

    if (!user) return;

    try {
      const { error } = await supabase
        .from('project_runs')
        .delete()
        .eq('id', projectRunId)
        .eq('user_id', user.id);

      if (error) throw error;

      // Optimistically update cache
      const updatedProjectRuns = projectRuns.filter(run => run.id !== projectRunId);
      updateProjectRunsCache(updatedProjectRuns);
      
      if (currentProjectRun?.id === projectRunId) {
        setCurrentProjectRun(null);
      }

      // Success - no toast notification needed
    } catch (error) {
      await reportUserFacingError({
        source: 'project_actions',
        operation: 'delete_project_run',
        userId: user.id,
        projectRunId,
        error,
        userMessage: 'Failed to delete project run.',
        notificationTitle: 'Project run deletion failed',
        toastPresenter: 'ui-toast',
      });
    }
  }, [isGuest, deleteGuestProjectRun, user, projectRuns, updateProjectRunsCache, currentProjectRun, setCurrentProjectRun]);

  const refreshProjectRunFromTemplate = useCallback(async (runId: string) => {
    
    if (!user) {
      toast({
        title: "Error",
        description: "You must be logged in to refresh project runs",
        variant: "destructive",
      });
      return;
    }

    try {
      // Call the database function to refresh the project run
      const { data, error } = await (supabase as any).rpc('refresh_project_run_from_template', {
        p_run_id: runId
      });

      if (error) throw error;

      // Fetch the refreshed project run
      const { data: freshRun, error: fetchError } = await supabase
        .from('project_runs')
        .select('*')
        .eq('id', runId)
        .single();

      if (fetchError) throw fetchError;

      if (freshRun) {
        // Transform the data (handle JSON fields and snake_case to camelCase)
        const transformedRun: ProjectRun = {
          id: freshRun.id,
          projectId: freshRun.project_id ?? '',
          name: freshRun.name,
          description: freshRun.description || '',
          home_id: freshRun.home_id || undefined,
          status: freshRun.status as ProjectRun['status'],
          createdAt: new Date(freshRun.created_at),
          updatedAt: new Date(freshRun.updated_at),
          startDate: new Date(freshRun.start_date),
          planEndDate: new Date(freshRun.plan_end_date),
          endDate: freshRun.end_date ? new Date(freshRun.end_date) : undefined,
          phases: typeof freshRun.phases === 'string' ? JSON.parse(freshRun.phases) : freshRun.phases,
          currentPhaseId: freshRun.current_phase_id,
          currentOperationId: freshRun.current_operation_id,
          currentStepId: freshRun.current_step_id,
          completedSteps: typeof freshRun.completed_steps === 'string' ? JSON.parse(freshRun.completed_steps) : freshRun.completed_steps || [],
          progress: freshRun.progress || 0,
          category: (() => {
            const categories = parseProjectCategoryField(freshRun.category);
            return categories.length > 0 ? categories : undefined;
          })(),
          estimatedTime: freshRun.estimated_time,
          effortLevel: freshRun.effort_level as 'Low' | 'Medium' | 'High',
          skillLevel: freshRun.skill_level as 'Beginner' | 'Intermediate' | 'Advanced',
          projectChallenges: freshRun.project_challenges,
          projectChallengeItems: parseProjectChallengeItems(freshRun.project_challenge_items),
          customWorkExamples: parseProjectCustomWorkExamples(freshRun.custom_work_examples),
          projectLeader: freshRun.project_leader,
          customProjectName: freshRun.custom_project_name,
          accountabilityPartner: freshRun.accountability_partner,
          budget_data: typeof freshRun.budget_data === 'string' ? JSON.parse(freshRun.budget_data) : freshRun.budget_data,
          phase_ratings: typeof freshRun.phase_ratings === 'string' ? JSON.parse(freshRun.phase_ratings) : freshRun.phase_ratings,
          issue_reports: typeof freshRun.issue_reports === 'string' ? JSON.parse(freshRun.issue_reports) : freshRun.issue_reports,
          shopping_checklist_data: typeof freshRun.shopping_checklist_data === 'string' ? JSON.parse(freshRun.shopping_checklist_data) : freshRun.shopping_checklist_data,
          schedule_events: typeof freshRun.schedule_events === 'string' ? JSON.parse(freshRun.schedule_events) : freshRun.schedule_events,
          customization_decisions: typeof freshRun.customization_decisions === 'string' ? JSON.parse(freshRun.customization_decisions) : freshRun.customization_decisions,
          instruction_level_preference: freshRun.instruction_level_preference as 'beginner' | 'intermediate' | 'advanced' | undefined,
          progress_reporting_style: freshRun.progress_reporting_style
            ? (freshRun.progress_reporting_style as 'linear' | 'exponential' | 'time-based')
            : undefined,
          // CRITICAL: Include initial_budget, initial_timeline, initial_sizing, initial_quality_goal from database
          initial_budget: freshRun.initial_budget || null,
          initial_timeline: freshRun.initial_timeline || null,
          initial_sizing: (freshRun.initial_sizing as any) || null,
          initial_quality_goal: (freshRun.initial_quality_goal as 'good' | 'great' | 'professional' | null) || null,
          firstScheduleFinishAt: freshRun.first_schedule_finish_at
            ? new Date(freshRun.first_schedule_finish_at)
            : undefined,
          quality_control_settings: parseQualityControlSettingsColumn(freshRun.quality_control_settings),
          planningCompletedAt: freshRun.planning_completed_at
            ? new Date(freshRun.planning_completed_at)
            : undefined,
          planningScopeBaseline:
            freshRun.planning_scope_baseline != null &&
            typeof freshRun.planning_scope_baseline === 'object'
              ? (freshRun.planning_scope_baseline as Record<string, unknown>)
              : undefined
        };

        // Update cache and current project run
        const updatedProjectRuns = projectRuns.map(run => 
          run.id === runId ? transformedRun : run
        );
        updateProjectRunsCache(updatedProjectRuns);
        
        if (currentProjectRun?.id === runId) {
          setCurrentProjectRun(transformedRun);
        }
      }
    } catch (error) {
      await reportUserFacingError({
        source: 'project_actions',
        operation: 'refresh_project_run_from_template',
        userId: user.id,
        projectRunId: runId,
        error,
        userMessage: 'Failed to refresh project run.',
        notificationTitle: 'Project refresh failed',
        toastPresenter: 'ui-toast',
      });
    }
  }, [user, projectRuns, updateProjectRunsCache, currentProjectRun, setCurrentProjectRun]);


  const value = {
    currentProject,
    currentProjectRun,
    setCurrentProject,
    setCurrentProjectRun,
    addProject,
    createProjectRun,
    addProjectRun,
    updateProject,
    updateProjectRun,
    deleteProject,
    deleteProjectRun,
    refreshProjectRunFromTemplate
  };

  return (
    <ProjectActionsContext.Provider value={value}>
      {children}
    </ProjectActionsContext.Provider>
  );
};