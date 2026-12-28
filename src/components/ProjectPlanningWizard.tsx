import React, { useState, useMemo, useEffect, useCallback, useRef } from 'react';
import { Dialog, DialogContent, DialogTitle, DialogDescription } from '@/components/ui/dialog';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Progress } from '@/components/ui/progress';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuTrigger,
  DropdownMenuCheckboxItem,
  DropdownMenuLabel,
} from '@/components/ui/dropdown-menu';
import { ChevronLeft, ChevronRight, Check, CheckCircle, Settings2, Trash2 } from 'lucide-react';
import { toast } from 'sonner';
import { useProject } from '@/contexts/ProjectContext';
import { useRunRiskReevaluation } from '@/hooks/useRunRiskReevaluation';
import {
  PLANNING_TOOLS,
  PLANNING_TOOLS_DISPLAY_ORDER,
  REQUIRED_PLANNING_TOOL_IDS,
  normalizePlanningToolsSelection,
} from './KickoffSteps/ProjectToolsStep';
import type { PlanningToolId } from './KickoffSteps/ProjectToolsStep';
import { CustomizationStep } from './PlanningWizardSteps/CustomizationStep';
import { AssumptionsStep } from './PlanningWizardSteps/AssumptionsStep';
import { ScheduleStep } from './PlanningWizardSteps/ScheduleStep';
import { UncertaintyStep } from './PlanningWizardSteps/UncertaintyStep';
import { BudgetStep } from './PlanningWizardSteps/BudgetStep';
import { ShoppingStep } from './PlanningWizardSteps/ShoppingStep';
import { ToolRentalsStep } from './PlanningWizardSteps/ToolRentalsStep';
import { QualityControlStep } from './PlanningWizardSteps/QualityControlStep';
import { ExpertSupportStep } from './PlanningWizardSteps/ExpertSupportStep';
import { CommunicationPlanStep } from './PlanningWizardSteps/CommunicationPlanStep';
import { usePartnerAppSettings } from '@/hooks/usePartnerAppSettings';
import { useUserRole } from '@/hooks/useUserRole';
import { parseCustomizationDecisions, isScopeReadyForWorkflow } from '@/utils/customizationDecisions';
import { supabase } from '@/integrations/supabase/client';
import { projectRunFromSupabaseRow } from '@/utils/projectRunFromSupabaseRow';
import type { ProjectRun } from '@/interfaces/ProjectRun';
import { ProjectPlanningCountdownBanner } from '@/components/ProjectPlanningCountdownBanner';
import { PlanningJourneyHeader } from '@/components/PlanningJourneyHeader';
import { PlanningConfirmationStep } from './PlanningWizardSteps/PlanningConfirmationStep';
import { PlanningToolOpenCardButton } from './PlanningWizardSteps/PlanningToolOpenCardButton';
import {
  PLANNING_WIZARD_STEP_ACTION_SLOT_CLASSNAME,
  PLANNING_WIZARD_STEP_BODY_CLASSNAME,
  PLANNING_WIZARD_STEP_BUTTON_WRAP_CLASSNAME,
  PLANNING_WIZARD_STEP_CARD_CLASSNAME,
  PLANNING_WIZARD_STEP_CONTENT_CLASSNAME,
  PLANNING_WIZARD_STEP_DESCRIPTION_CLASSNAME,
  PLANNING_WIZARD_STEP_HEADER_CLASSNAME,
  PLANNING_WIZARD_STEP_TITLE_CLASSNAME,
} from '@/components/PlanningWizardSteps/planningWizardOpenAppButton';
import type { Phase } from '@/interfaces/Project';
import { cn } from '@/lib/utils';

interface ProjectPlanningWizardProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onGoToWorkflow?: () => void;
  /** Return from Plan stage to Kickoff (Discover). */
  onReturnToKickoff?: () => void;
  /** When provided, opens Budget from the Budget step without relying on window event */
  onOpenBudgeting?: (options?: { fromPlanningWizard?: boolean; onComplete?: () => void }) => void;
  /** When provided, opens Risk Management at the host level (avoids nested dialog) */
  onOpenRiskManagement?: (options?: { fromPlanningWizard?: boolean; onComplete?: () => void }) => void;
  /** Opens Quality Control with settings expanded (Planning Studio quality tab). */
  onOpenQualityControl?: (options?: { fromPlanningWizard?: boolean; onComplete?: () => void }) => void;
  /** Opens Tool Access / rentals at host level (e.g. UserView). */
  onOpenToolRentals?: (options?: { fromPlanningWizard?: boolean; onComplete?: () => void }) => void;
  /** Opens Expert Support at host level (e.g. UserView). */
  onOpenExpertSupport?: (options?: { fromPlanningWizard?: boolean; onComplete?: () => void }) => void;
  /** Opens Communication Plan at host level (e.g. UserView). */
  onOpenCommunicationPlan?: (options?: { fromPlanningWizard?: boolean; onComplete?: () => void }) => void;
  /** Opens Waste Removal placeholder at host level (e.g. UserView). */
  onOpenWasteRemoval?: (options?: { fromPlanningWizard?: boolean; onComplete?: () => void }) => void;
  /** Opens Assumptions at host level (e.g. UserView). */
  onOpenAssumptions?: (options?: { fromPlanningWizard?: boolean; onComplete?: () => void }) => void;
  /** Persist workflow step completion + outputs when the user finishes every wizard step */
  onWorkflowFullyComplete?: (selectedTools: PlanningToolId[]) => void | Promise<void>;
  /** `fullscreen` = same shell as project kickoff (desktop). `dialog` = modal (e.g. mobile). */
  layout?: 'dialog' | 'fullscreen';
}

export const ProjectPlanningWizard: React.FC<ProjectPlanningWizardProps> = ({
  open,
  onOpenChange,
  onGoToWorkflow,
  onReturnToKickoff,
  onOpenBudgeting,
  onOpenRiskManagement,
  onOpenQualityControl,
  onOpenToolRentals,
  onOpenExpertSupport,
  onOpenCommunicationPlan,
  onOpenWasteRemoval,
  onOpenAssumptions,
  onWorkflowFullyComplete,
  layout = 'dialog',
}) => {
  const { currentProjectRun, updateProjectRun } = useProject();
  const {
    partnerAppsEnabled,
    expertSupportEnabled,
    toolRentalsEnabled,
    wasteRemovalEnabled,
    isWasteRemovalVisible,
  } = usePartnerAppSettings();
  const { isAdmin } = useUserRole();
  const showWasteRemoval = isAdmin && isWasteRemovalVisible;
  // Planning happens against personalized risk, so the applied list is rebuilt on open.
  useRunRiskReevaluation({
    projectRunId: currentProjectRun?.id,
    enabled: open,
  });
  const validToolIds = useMemo(() => new Set(PLANNING_TOOLS.map(t => t.id)), []);
  const [currentStep, setCurrentStep] = useState(0);
  const [completedSteps, setCompletedSteps] = useState<Set<number>>(new Set());
  /** Final review screen after all tool steps are marked complete */
  const [wizardPhase, setWizardPhase] = useState<'steps' | 'confirm'>('steps');
  const stepNavRef = useRef<HTMLDivElement | null>(null);
  const autoOpenTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  /** Step index last auto-opened this studio session (first-pass only). */
  const lastAutoOpenedStepRef = useRef<number | null>(null);
  /** Tracks which run id we hydrated completion for on this open. */
  const hydratedCompletionRunIdRef = useRef<string | null>(null);
  /** Local copy of selected tools so dropdown changes apply immediately without waiting for context */
  const [localSelectedTools, setLocalSelectedTools] = useState<PlanningToolId[] | null>(null);

  const selectedToolsFromContext = useMemo(() => {
    const decisions = parseCustomizationDecisions(currentProjectRun?.customization_decisions);
    const rawSelected = (decisions.selected_planning_tools as unknown as string[] | undefined) ?? [];
    const asIds = rawSelected.filter((id): id is PlanningToolId => validToolIds.has(id as any));
    return normalizePlanningToolsSelection(
      asIds,
      partnerAppsEnabled,
      expertSupportEnabled,
      toolRentalsEnabled,
      wasteRemovalEnabled,
      isAdmin
    );
  }, [
    currentProjectRun?.id,
    currentProjectRun?.customization_decisions,
    partnerAppsEnabled,
    expertSupportEnabled,
    toolRentalsEnabled,
    wasteRemovalEnabled,
    isAdmin,
    validToolIds,
  ]);

  const planningWizardFirstPassCompleted = useMemo(() => {
    const decisions = parseCustomizationDecisions(currentProjectRun?.customization_decisions);
    return decisions.planning_wizard_first_pass_completed === true;
  }, [currentProjectRun?.customization_decisions]);

  // Persist Scope when the run is missing selected_planning_tools (or omitted scope).
  useEffect(() => {
    if (!open || !currentProjectRun) return;
    const decisions = parseCustomizationDecisions(currentProjectRun.customization_decisions);
    const raw = decisions.selected_planning_tools;
    const rawIds = Array.isArray(raw)
      ? raw.filter((id): id is PlanningToolId => typeof id === 'string' && validToolIds.has(id as any))
      : [];
    const normalized = normalizePlanningToolsSelection(
      rawIds,
      partnerAppsEnabled,
      expertSupportEnabled,
      toolRentalsEnabled,
      wasteRemovalEnabled,
      isAdmin
    );
    const prevSig = [...rawIds].sort().join(',');
    const nextSig = [...normalized].sort().join(',');
    if (prevSig === nextSig) return;
    void (async () => {
      const { data, error } = await supabase
        .from('project_runs')
        .select('*')
        .eq('id', currentProjectRun.id)
        .single();
      if (error || !data) {
        console.error('Could not reload the run before saving planning tools:', error);
        return;
      }
      const freshRun = projectRunFromSupabaseRow(data as Record<string, unknown>);
      if (!freshRun) {
        console.error('Could not map the run before saving planning tools.');
        return;
      }
      const freshDecisions = parseCustomizationDecisions(freshRun.customization_decisions);
      void updateProjectRun({
        ...freshRun,
        customization_decisions: {
          ...freshDecisions,
          selected_planning_tools: normalized,
        } as ProjectRun['customization_decisions'],
        updatedAt: new Date(),
      });
    })();
  }, [
    open,
    currentProjectRun?.id,
    currentProjectRun?.customization_decisions,
    partnerAppsEnabled,
    expertSupportEnabled,
    toolRentalsEnabled,
    wasteRemovalEnabled,
    isAdmin,
    validToolIds,
    updateProjectRun,
    currentProjectRun,
  ]);

  const wizardSteps = useMemo(() => {
    const selected = localSelectedTools ?? selectedToolsFromContext;
    const selectedSet = new Set(selected);
    const orderFiltered = PLANNING_TOOLS_DISPLAY_ORDER.filter(id => {
      if (!partnerAppsEnabled && (id === 'expert_support' || id === 'tool_rentals')) return false;
      if (id === 'expert_support' && !expertSupportEnabled) return false;
      if (id === 'tool_rentals' && !toolRentalsEnabled) return false;
      if (id === 'waste_removal' && !showWasteRemoval) return false;
      return true;
    });
    const ordered = orderFiltered.filter(id => selectedSet.has(id));
    // Scope and Assumptions are always required; normalizePlanningToolsSelection guarantees them.
    const steps = ordered.length > 0 ? ordered : ([...REQUIRED_PLANNING_TOOL_IDS] as PlanningToolId[]);
    return steps.map(toolId => {
      const meta = PLANNING_TOOLS.find(t => t.id === toolId);
      const title = meta?.trackerLabel ?? meta?.label ?? toolId;
      return {
        id: `planning-${toolId}`,
        toolId,
        title,
        description: meta?.benefit ?? '',
        doneWhen: meta?.doneWhen ?? '',
      };
    });
  }, [
    localSelectedTools,
    selectedToolsFromContext,
    partnerAppsEnabled,
    expertSupportEnabled,
    toolRentalsEnabled,
    showWasteRemoval,
  ]);

  const wizardStepsRef = useRef(wizardSteps);
  wizardStepsRef.current = wizardSteps;

  const persistCompletedToolIds = useCallback(
    (nextCompleted: Set<number>, markFirstPass?: boolean) => {
      if (!currentProjectRun) return;
      const toolIds = wizardSteps
        .map((s, idx) => (nextCompleted.has(idx) ? s.toolId : null))
        .filter((id): id is PlanningToolId => typeof id === 'string');
      void (async () => {
        const { data, error } = await supabase
          .from('project_runs')
          .select('*')
          .eq('id', currentProjectRun.id)
          .single();
        if (error || !data) {
          console.error('Could not reload the run before saving planning progress:', error);
          return;
        }
        const freshRun = projectRunFromSupabaseRow(data as Record<string, unknown>);
        if (!freshRun) {
          console.error('Could not map the run before saving planning progress.');
          return;
        }
        const decisions = parseCustomizationDecisions(freshRun.customization_decisions);
        void updateProjectRun({
          ...freshRun,
          customization_decisions: {
            ...decisions,
            planning_wizard_completed_tools: toolIds,
            ...(markFirstPass ? { planning_wizard_first_pass_completed: true } : {}),
          } as ProjectRun['customization_decisions'],
          updatedAt: new Date(),
        });
      })();
    },
    [currentProjectRun, updateProjectRun, wizardSteps]
  );

  useEffect(() => {
    if (!open) {
      setLocalSelectedTools(null);
      setCompletedSteps(new Set());
      setCurrentStep(0);
      setWizardPhase('steps');
      lastAutoOpenedStepRef.current = null;
      hydratedCompletionRunIdRef.current = null;
      if (autoOpenTimerRef.current) {
        clearTimeout(autoOpenTimerRef.current);
        autoOpenTimerRef.current = null;
      }
      return;
    }

    const runId = currentProjectRun?.id ?? null;
    if (!runId) return;

    const decisions = parseCustomizationDecisions(currentProjectRun?.customization_decisions);
    const persistedTools = Array.isArray(decisions.planning_wizard_completed_tools)
      ? (decisions.planning_wizard_completed_tools as string[])
      : [];
    const completed = new Set<number>();
    wizardSteps.forEach((step, index) => {
      if (step.toolId && persistedTools.includes(step.toolId)) {
        completed.add(index);
      }
    });

    const isNewHydration = hydratedCompletionRunIdRef.current !== runId;
    if (isNewHydration) {
      hydratedCompletionRunIdRef.current = runId;
      setCompletedSteps(completed);
      setWizardPhase('steps');
      lastAutoOpenedStepRef.current = null;
      const firstIncomplete = wizardSteps.findIndex((_, index) => !completed.has(index));
      setCurrentStep(firstIncomplete >= 0 ? firstIncomplete : 0);
      return;
    }

    setCompletedSteps((prev) => {
      const prevToolIds = new Set(
        Array.from(prev)
          .map((idx) => wizardSteps[idx]?.toolId)
          .filter((id): id is PlanningToolId => typeof id === 'string')
      );
      persistedTools.forEach((id) => {
        if (typeof id === 'string') prevToolIds.add(id as PlanningToolId);
      });
      const next = new Set<number>();
      wizardSteps.forEach((step, index) => {
        if (step.toolId && prevToolIds.has(step.toolId)) next.add(index);
      });
      if (next.size === prev.size && Array.from(next).every((idx) => prev.has(idx))) {
        return prev;
      }
      return next;
    });
  }, [open, currentProjectRun?.id, currentProjectRun?.customization_decisions, wizardSteps]);

  useEffect(() => {
    return () => {
      if (autoOpenTimerRef.current) {
        clearTimeout(autoOpenTimerRef.current);
        autoOpenTimerRef.current = null;
      }
    };
  }, []);

  useEffect(() => {
    if (currentStep >= wizardSteps.length) {
      setCurrentStep(Math.max(0, wizardSteps.length - 1));
    }
  }, [wizardSteps.length, currentStep]);

  const markPlanningWizardFirstPassComplete = useCallback(() => {
    if (!currentProjectRun || planningWizardFirstPassCompleted) return;
    void (async () => {
      const { data, error } = await supabase
        .from('project_runs')
        .select('*')
        .eq('id', currentProjectRun.id)
        .single();
      if (error || !data) {
        console.error('Could not reload the run before saving first-pass completion:', error);
        return;
      }
      const freshRun = projectRunFromSupabaseRow(data as Record<string, unknown>);
      if (!freshRun) {
        console.error('Could not map the run before saving first-pass completion.');
        return;
      }
      const decisions = parseCustomizationDecisions(freshRun.customization_decisions);
      void updateProjectRun({
        ...freshRun,
        customization_decisions: {
          ...decisions,
          planning_wizard_first_pass_completed: true,
        } as ProjectRun['customization_decisions'],
        updatedAt: new Date(),
      });
    })();
  }, [currentProjectRun, planningWizardFirstPassCompleted, updateProjectRun]);

  const openPlanningTool = useCallback(
    (toolId: PlanningToolId | null, onComplete?: () => void) => {
      if (!toolId) return;
      const detail = { fromPlanningWizard: true, onComplete };

      switch (toolId) {
        case 'scope':
          window.dispatchEvent(new CustomEvent('open-project-customizer', { detail }));
          return;
        case 'assumptions':
          if (onOpenAssumptions) onOpenAssumptions(detail);
          else window.dispatchEvent(new CustomEvent('open-assumptions', { detail }));
          return;
        case 'schedule':
          window.dispatchEvent(new CustomEvent('open-project-scheduler', { detail }));
          return;
        case 'communication_plan':
          if (onOpenCommunicationPlan) onOpenCommunicationPlan(detail);
          else window.dispatchEvent(new CustomEvent('open-app', { detail: { actionKey: 'communication-plan' } }));
          return;
        case 'risk':
          onOpenRiskManagement?.(detail);
          return;
        case 'budget':
          if (onOpenBudgeting) onOpenBudgeting(detail);
          else window.dispatchEvent(new CustomEvent('open-project-budgeting', { detail }));
          return;
        case 'shopping_list':
          window.dispatchEvent(new CustomEvent('openShoppingChecklist', { detail }));
          return;
        case 'quality_control':
          onOpenQualityControl?.(detail);
          return;
        case 'tool_rentals':
          if (onOpenToolRentals) onOpenToolRentals(detail);
          else window.dispatchEvent(new CustomEvent('show-tool-rentals'));
          return;
        case 'expert_support':
          if (onOpenExpertSupport) onOpenExpertSupport(detail);
          else window.dispatchEvent(new CustomEvent('show-expert-help'));
          return;
        case 'waste_removal':
          if (onOpenWasteRemoval) onOpenWasteRemoval(detail);
          else window.dispatchEvent(new CustomEvent('open-app', { detail: { actionKey: 'waste-removal', ...detail } }));
          return;
        default:
          return;
      }
    },
    [
      onOpenAssumptions,
      onOpenBudgeting,
      onOpenCommunicationPlan,
      onOpenExpertSupport,
      onOpenQualityControl,
      onOpenRiskManagement,
      onOpenToolRentals,
      onOpenWasteRemoval,
    ]
  );

  const handleStepComplete = useCallback((stepIndex: number) => {
    if (autoOpenTimerRef.current) {
      clearTimeout(autoOpenTimerRef.current);
      autoOpenTimerRef.current = null;
    }

    setCompletedSteps((prev) => {
      const nextCompleted = new Set(prev);
      nextCompleted.add(stepIndex);
      // Persist after computing the next set (avoid side effects reading stale state).
      queueMicrotask(() => {
        persistCompletedToolIds(nextCompleted);

        const steps = wizardStepsRef.current;
        let nextIndex = stepIndex + 1;
        while (nextIndex < steps.length && nextCompleted.has(nextIndex)) {
          nextIndex += 1;
        }

        if (nextIndex < steps.length) {
          // Allow the 2s auto-open effect to fire for the next tool page.
          lastAutoOpenedStepRef.current = null;
          setWizardPhase('steps');
          setCurrentStep(nextIndex);
          return;
        }

        if (steps.length > 0 && steps.every((_, i) => nextCompleted.has(i))) {
          markPlanningWizardFirstPassComplete();
          setWizardPhase('confirm');
        }
      });
      return nextCompleted;
    });
  }, [persistCompletedToolIds, markPlanningWizardFirstPassComplete]);

  const isStepCompleted = (stepIndex: number) => completedSteps.has(stepIndex);

  const allWorkflowStepsComplete =
    wizardSteps.length > 0 &&
    wizardSteps.every((_, i) => completedSteps.has(i));

  // Auto-open the current incomplete tool 2s after landing on that step (including
  // after Save and Close advances from the previous tool).
  useEffect(() => {
    if (!open) return;
    if (wizardPhase !== 'steps') return;
    if (isStepCompleted(currentStep)) return;

    const toolId = wizardSteps[currentStep]?.toolId ?? null;
    if (!toolId) return;
    if (lastAutoOpenedStepRef.current === currentStep) return;

    if (autoOpenTimerRef.current) {
      clearTimeout(autoOpenTimerRef.current);
    }
    autoOpenTimerRef.current = setTimeout(() => {
      autoOpenTimerRef.current = null;
      lastAutoOpenedStepRef.current = currentStep;
      const stepAtOpen = currentStep;
      const toolAtOpen = wizardStepsRef.current[stepAtOpen]?.toolId ?? toolId;
      openPlanningTool(toolAtOpen, () => handleStepComplete(stepAtOpen));
    }, 2000);

    return () => {
      if (autoOpenTimerRef.current) {
        clearTimeout(autoOpenTimerRef.current);
        autoOpenTimerRef.current = null;
      }
    };
  }, [
    open,
    wizardPhase,
    currentStep,
    wizardSteps,
    openPlanningTool,
    handleStepComplete,
    completedSteps,
  ]);

  const scopeStepIndex = useMemo(
    () => wizardSteps.findIndex((step) => step.toolId === 'scope'),
    [wizardSteps]
  );

  const assumptionsStepIndex = useMemo(
    () => wizardSteps.findIndex((step) => step.toolId === 'assumptions'),
    [wizardSteps]
  );

  const isScopeComplete = useMemo(() => {
    if (scopeStepIndex < 0) return true;
    if (completedSteps.has(scopeStepIndex)) return true;
    return isScopeReadyForWorkflow(currentProjectRun);
  }, [scopeStepIndex, completedSteps, currentProjectRun]);

  const isAssumptionsComplete = useMemo(() => {
    if (assumptionsStepIndex < 0) return true;
    return completedSteps.has(assumptionsStepIndex);
  }, [assumptionsStepIndex, completedSteps]);

  /**
   * Scope is always reachable. Assumptions after Scope. Other tools after Scope and Assumptions.
   */
  const canVisitPlanningStep = (index: number) => {
    if (index < 0 || index >= wizardSteps.length) return false;
    const toolId = wizardSteps[index]?.toolId;
    if (toolId === 'scope') return true;
    if (toolId === 'assumptions') return isScopeComplete;
    return isScopeComplete && isAssumptionsComplete;
  };

  const goToPlanningStep = (index: number) => {
    if (!canVisitPlanningStep(index)) {
      if (!isScopeComplete) {
        toast.message('Complete Scope before opening other planning tools');
      } else {
        toast.message('Complete Context before opening other planning tools');
      }
      return;
    }
    if (autoOpenTimerRef.current) {
      clearTimeout(autoOpenTimerRef.current);
      autoOpenTimerRef.current = null;
    }
    setWizardPhase('steps');
    setCurrentStep(index);
  };

  const handlePrevious = () => {
    if (autoOpenTimerRef.current) {
      clearTimeout(autoOpenTimerRef.current);
      autoOpenTimerRef.current = null;
    }
    if (wizardPhase === 'confirm') {
      setWizardPhase('steps');
      setCurrentStep(Math.max(0, wizardSteps.length - 1));
      return;
    }
    if (currentStep > 0) {
      setCurrentStep(currentStep - 1);
    }
  };

  const handleNext = () => {
    if (autoOpenTimerRef.current) {
      clearTimeout(autoOpenTimerRef.current);
      autoOpenTimerRef.current = null;
    }
    if (wizardPhase === 'confirm') return;

    if (currentStep < wizardSteps.length - 1) {
      const nextIndex = currentStep + 1;
      if (!canVisitPlanningStep(nextIndex)) {
        if (!isScopeComplete) {
          toast.message('Complete Scope before opening other planning tools');
        } else {
          toast.message('Complete Context before opening other planning tools');
        }
        return;
      }
      setCurrentStep(nextIndex);
      return;
    }

    if (allWorkflowStepsComplete) {
      markPlanningWizardFirstPassComplete();
      setWizardPhase('confirm');
      return;
    }

    toast.message('Finish all tools to open Planning Summary');
  };

  const handleContinueFromSticky = () => {
    if (autoOpenTimerRef.current) {
      clearTimeout(autoOpenTimerRef.current);
      autoOpenTimerRef.current = null;
    }
    if (wizardPhase === 'confirm') return;

    const stepIndex = currentStep;
    const toolId = wizardSteps[stepIndex]?.toolId ?? null;
    openPlanningTool(toolId, () => handleStepComplete(stepIndex));
  };

  const handleSkipToWorkflow = () => {
    if (!isScopeComplete) {
      toast.message('Complete Scope before opening your project workflow');
      return;
    }
    if (!isAssumptionsComplete) {
      toast.message('Complete Context before opening your project workflow');
      return;
    }
    if (!onGoToWorkflow) return;
    onGoToWorkflow();
  };

  const progress = wizardSteps.length > 0 ? completedSteps.size / wizardSteps.length * 100 : 0;
  const currentToolId = wizardSteps[currentStep]?.toolId ?? null;

  const phasesForSummary = useMemo(
    () => (Array.isArray(currentProjectRun?.phases) ? (currentProjectRun!.phases as Phase[]) : []),
    [currentProjectRun?.phases]
  );

  const scheduledTimelineEnd = useMemo(() => {
    const events = currentProjectRun?.schedule_events?.events;
    if (!Array.isArray(events) || events.length === 0) return null;

    const endDates = events
      .map((event: { date?: string; duration?: number; endTime?: string }) => {
        if (event.date) {
          const d = new Date(event.date);
          if (typeof event.duration === 'number' && !Number.isNaN(event.duration)) {
            d.setMinutes(d.getMinutes() + event.duration);
          }
          return d;
        }
        if (event.endTime) return new Date(event.endTime);
        return null;
      })
      .filter((d): d is Date => d !== null && !Number.isNaN(d.getTime()));

    if (endDates.length === 0) return null;
    return endDates.reduce((latest, d) => (d > latest ? d : latest));
  }, [currentProjectRun?.schedule_events]);

  const [calculatedBudgetTotal, setCalculatedBudgetTotal] = useState<number | null>(null);

  useEffect(() => {
    const runId = currentProjectRun?.id;
    if (!runId) {
      setCalculatedBudgetTotal(null);
      return;
    }
    let cancelled = false;
    void (async () => {
      try {
        const { loadRunBudgetLines } = await import('@/utils/projectBudgetSync');
        const { sumCalculatedTarget } = await import('@/utils/projectBudget');
        const lines = await loadRunBudgetLines(runId);
        if (cancelled) return;
        if (lines.length > 0) {
          setCalculatedBudgetTotal(sumCalculatedTarget(lines));
          return;
        }
      } catch {
        // Fall through to JSONB line items
      }
      if (cancelled) return;
      const items = currentProjectRun?.budget_data?.lineItems;
      if (!Array.isArray(items) || items.length === 0) {
        setCalculatedBudgetTotal(null);
        return;
      }
      let sum = 0;
      let hasAmount = false;
      for (const item of items) {
        if (!item) continue;
        const amount =
          typeof item.budgetedAmount === 'number'
            ? item.budgetedAmount
            : Number.parseFloat(String(item.budgetedAmount ?? ''));
        if (Number.isNaN(amount)) continue;
        sum += amount;
        hasAmount = true;
      }
      setCalculatedBudgetTotal(hasAmount ? sum : null);
    })();
    return () => {
      cancelled = true;
    };
  }, [currentProjectRun?.id, currentProjectRun?.budget_data]);

  const shoppingSummaryForConfirm = useMemo(() => {
    const shopping = currentProjectRun?.shopping_checklist_data;
    const materialRisk = shopping?.materialRiskLevel;
    const qualityTier = shopping?.qualityTierPreference;
    const ordered = shopping?.orderedItems;
    return {
      materialRiskLevel:
        materialRisk === 'basics-only' ||
        materialRisk === 'balanced' ||
        materialRisk === 'contingency-on-everything'
          ? materialRisk
          : null,
      qualityTier:
        qualityTier === 'economy' || qualityTier === 'mid' || qualityTier === 'premium'
          ? qualityTier
          : null,
      orderedItemCount: Array.isArray(ordered) ? ordered.length : null,
    };
  }, [currentProjectRun?.shopping_checklist_data]);

  const effectiveSelectedTools = localSelectedTools ?? selectedToolsFromContext;

  const planningToolsForWizard = useMemo(() => {
    const orderIdx = (id: PlanningToolId) => PLANNING_TOOLS_DISPLAY_ORDER.indexOf(id);
    return PLANNING_TOOLS.filter(t => {
      if (!PLANNING_TOOLS_DISPLAY_ORDER.includes(t.id)) return false;
      if (!partnerAppsEnabled && (t.id === 'expert_support' || t.id === 'tool_rentals')) return false;
      if (t.id === 'expert_support' && !expertSupportEnabled) return false;
      if (t.id === 'tool_rentals' && !toolRentalsEnabled) return false;
      if (t.id === 'waste_removal' && !showWasteRemoval) return false;
      return true;
    }).sort((a, b) => orderIdx(a.id) - orderIdx(b.id));
  }, [partnerAppsEnabled, expertSupportEnabled, toolRentalsEnabled, showWasteRemoval]);

  const handlePlanningToolToggle = useCallback(
    (toolId: PlanningToolId, checked: boolean) => {
      if (!currentProjectRun || REQUIRED_PLANNING_TOOL_IDS.includes(toolId)) return;
      if (!partnerAppsEnabled && (toolId === 'expert_support' || toolId === 'tool_rentals')) return;
      if (toolId === 'expert_support' && !expertSupportEnabled) return;
      if (toolId === 'tool_rentals' && !toolRentalsEnabled) return;
      if (toolId === 'waste_removal' && !showWasteRemoval) return;
      // Use effective selection (local + context) so rapid toggles don't overwrite with stale context
      const effectiveSelected = localSelectedTools ?? selectedToolsFromContext;
      const currentSet = new Set(
        effectiveSelected.filter(id => validToolIds.has(id as any))
      );
      if (checked) currentSet.add(toolId);
      else currentSet.delete(toolId);
      for (const id of REQUIRED_PLANNING_TOOL_IDS) currentSet.add(id);
      if (!partnerAppsEnabled) {
        currentSet.delete('expert_support');
        currentSet.delete('tool_rentals');
        currentSet.delete('waste_removal');
      } else {
        if (!expertSupportEnabled) currentSet.delete('expert_support');
        if (!toolRentalsEnabled) currentSet.delete('tool_rentals');
        if (!wasteRemovalEnabled || !isAdmin) currentSet.delete('waste_removal');
      }
      const next = Array.from(currentSet);
      setLocalSelectedTools(next);
      void (async () => {
        const { data, error } = await supabase
          .from('project_runs')
          .select('*')
          .eq('id', currentProjectRun.id)
          .single();
        if (error || !data) {
          console.error('Could not reload the run before saving planning tool selection:', error);
          return;
        }
        const freshRun = projectRunFromSupabaseRow(data as Record<string, unknown>);
        if (!freshRun) {
          console.error('Could not map the run before saving planning tool selection.');
          return;
        }
        const freshDecisions = parseCustomizationDecisions(freshRun.customization_decisions);
        void updateProjectRun({
          ...freshRun,
          customization_decisions: {
            ...freshDecisions,
            selected_planning_tools: next,
          } as ProjectRun['customization_decisions'],
          updatedAt: new Date(),
        });
      })();
    },
    [
      currentProjectRun,
      updateProjectRun,
      localSelectedTools,
      selectedToolsFromContext,
      validToolIds,
      partnerAppsEnabled,
      expertSupportEnabled,
      toolRentalsEnabled,
      wasteRemovalEnabled,
      isAdmin,
      showWasteRemoval,
    ]
  );

  const renderCurrentStep = () => {
    if (wizardPhase === 'confirm') {
      const toolStatuses = wizardSteps
        .map((s, index) => {
          if (s.toolId == null) return null;
          const meta = PLANNING_TOOLS.find((t) => t.id === s.toolId);
          return {
            toolId: s.toolId,
            label: meta?.label ?? s.title,
            doneWhen: meta?.doneWhen ?? s.doneWhen ?? '',
            complete: isStepCompleted(index),
          };
        })
        .filter((row): row is NonNullable<typeof row> => row != null);
      return (
        <PlanningConfirmationStep
          selectedTools={effectiveSelectedTools}
          toolStatuses={toolStatuses}
          phases={phasesForSummary}
          customizationDecisionsRaw={currentProjectRun?.customization_decisions}
          initialBudget={currentProjectRun?.initial_budget}
          initialTimeline={currentProjectRun?.initial_timeline}
          scheduledTimelineEnd={scheduledTimelineEnd}
          calculatedBudgetTotal={calculatedBudgetTotal}
          initialQualityGoal={currentProjectRun?.initial_quality_goal}
          shoppingMaterialRiskLevel={shoppingSummaryForConfirm.materialRiskLevel}
          shoppingQualityTier={shoppingSummaryForConfirm.qualityTier}
          shoppingOrderedItemCount={shoppingSummaryForConfirm.orderedItemCount}
          onOpenTool={(toolId) => openPlanningTool(toolId)}
        />
      );
    }

    const stepProps = {
      onComplete: () => handleStepComplete(currentStep),
      isCompleted: isStepCompleted(currentStep)
    };

    if (currentToolId === null) {
      return <CustomizationStep {...stepProps} />;
    }

    switch (currentToolId) {
      case 'scope':
        return <CustomizationStep {...stepProps} />;
      case 'assumptions':
        return (
          <AssumptionsStep
            {...stepProps}
            onOpenAssumptions={onOpenAssumptions}
          />
        );
      case 'schedule':
        return (
          <ScheduleStep
            {...stepProps}
          />
        );
      case 'communication_plan':
        return (
          <CommunicationPlanStep
            {...stepProps}
            onOpenCommunicationPlan={onOpenCommunicationPlan}
          />
        );
      case 'risk':
        return <UncertaintyStep {...stepProps} onOpenRiskManagement={onOpenRiskManagement} />;
      case 'budget':
        return <BudgetStep {...stepProps} onOpenBudgeting={onOpenBudgeting} />;
      case 'shopping_list':
        return <ShoppingStep {...stepProps} />;
      case 'tool_rentals':
        return <ToolRentalsStep {...stepProps} onOpenToolRentals={onOpenToolRentals} />;
      case 'waste_removal':
        return (
          <div className="space-y-3">
            <Card className={PLANNING_WIZARD_STEP_CARD_CLASSNAME}>
              <CardHeader className={PLANNING_WIZARD_STEP_HEADER_CLASSNAME}>
                <CardTitle className={PLANNING_WIZARD_STEP_TITLE_CLASSNAME}>
                  <Trash2 className="h-5 w-5" aria-hidden />
                  Waste Removal
                </CardTitle>
              </CardHeader>
              <CardContent className={PLANNING_WIZARD_STEP_CONTENT_CLASSNAME}>
                <div className={PLANNING_WIZARD_STEP_BODY_CLASSNAME}>
                  <div className={PLANNING_WIZARD_STEP_ACTION_SLOT_CLASSNAME}>
                    <div className={PLANNING_WIZARD_STEP_BUTTON_WRAP_CLASSNAME}>
                      <p className={PLANNING_WIZARD_STEP_DESCRIPTION_CLASSNAME}>
                        Reserve disposal planning for this run. Tools for this step are still shipping.
                      </p>
                      <PlanningToolOpenCardButton
                        toolId="waste_removal"
                        onClick={() => {
                          openPlanningTool('waste_removal', stepProps.onComplete);
                        }}
                      />
                    </div>
                  </div>
                </div>
              </CardContent>
            </Card>
          </div>
        );
      case 'quality_control':
        return (
          <QualityControlStep
            {...stepProps}
            onOpenQualityControlApp={onOpenQualityControl}
          />
        );
      case 'expert_support':
        return <ExpertSupportStep {...stepProps} onOpenExpertSupport={onOpenExpertSupport} />;
      default:
        return (
          <Card>
            <CardContent className="p-6">
              <p className="text-sm text-muted-foreground">
                Use this tool from the workflow when you reach the relevant step.
              </p>
            </CardContent>
          </Card>
        );
    }
  };

  const currentStepPurpose =
    wizardPhase === 'confirm'
      ? 'Review your project plan'
      : wizardSteps[currentStep]?.description?.trim() ||
        wizardSteps[currentStep]?.title ||
        '';

  if (layout === 'fullscreen' && !open) {
    return null;
  }

  const renderStickyActions = () => {
    /** Match Kickoff: Exit 30% + Continue 70%, except Scope is Continue-only full width. */
    const primaryButtonClass =
      'font-display h-14 min-h-14 max-h-14 w-full shrink-0 rounded-xl px-3 text-sm font-semibold leading-none';
    const exitButtonClass =
      'font-display h-14 min-h-14 max-h-14 w-full shrink-0 rounded-xl px-2 text-sm font-semibold leading-none';

    const exitButton = onGoToWorkflow ? (
      <Button
        type="button"
        variant="outline"
        className={exitButtonClass}
        onClick={handleSkipToWorkflow}
      >
        Exit
      </Button>
    ) : null;

    if (wizardPhase === 'confirm') {
      const returnToPlanning = (
        <Button
          type="button"
          variant="outline"
          className={exitButtonClass}
          onClick={() => goToPlanningStep(0)}
        >
          Return to Planning
        </Button>
      );

      const startProject = (
        <Button
          type="button"
          disabled={!allWorkflowStepsComplete && wizardSteps.some((s) => s.toolId != null)}
          className={cn(primaryButtonClass, 'bg-success hover:bg-success')}
          onClick={async () => {
            if (!allWorkflowStepsComplete && wizardSteps.some((s) => s.toolId != null)) return;
            if (!isScopeComplete) {
              toast.message('Complete Scope before starting your project');
              return;
            }
            if (!isAssumptionsComplete) {
              toast.message('Complete Context before starting your project');
              return;
            }
            if (onWorkflowFullyComplete) {
              await onWorkflowFullyComplete(effectiveSelectedTools);
            }
            onOpenChange(false);
          }}
        >
          Start project
        </Button>
      );

      return (
        <div className="grid h-14 w-full grid-cols-[3fr_7fr] items-center gap-2">
          {returnToPlanning}
          <div className="min-w-0">{startProject}</div>
        </div>
      );
    }

    const stepDone = isStepCompleted(currentStep);
    const onRequiredGateStep = currentToolId === 'scope' || currentToolId === 'assumptions';

    const primary = stepDone ? (
      <button
        type="button"
        onClick={handleNext}
        className="flex h-14 min-h-14 max-h-14 w-full shrink-0 items-center justify-center gap-1.5 rounded-xl border border-success/30 bg-success/10 px-3 text-sm font-semibold leading-none text-success"
      >
        <Check className="h-3.5 w-3.5 shrink-0" aria-hidden />
        Step complete
      </button>
    ) : (
      <Button
        type="button"
        className={primaryButtonClass}
        disabled={!currentToolId}
        onClick={handleContinueFromSticky}
      >
        Continue
      </Button>
    );

    // Scope and Assumptions: Continue only, full width (Exit after both required tools).
    if (onRequiredGateStep || !exitButton) {
      return <div className="h-14 w-full shrink-0">{primary}</div>;
    }

    return (
      <div className="grid h-14 w-full grid-cols-[3fr_7fr] items-center gap-2">
        {exitButton}
        <div className="min-w-0">{primary}</div>
      </div>
    );
  };

  const renderAdjustToolsMenu = (align: 'center' | 'end' = 'center') => (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button
          variant="ghost"
          size="sm"
          className="h-8 px-2 text-[10px] text-muted-foreground sm:text-xs"
        >
          <Settings2 className="mr-1 h-3.5 w-3.5 shrink-0" />
          Adjust tools
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align={align} className="w-56">
        <DropdownMenuLabel>Planning tools for this run</DropdownMenuLabel>
        {planningToolsForWizard.map(({ id, label }) => {
          const isRequired = REQUIRED_PLANNING_TOOL_IDS.includes(id);
          const effectiveSelected = localSelectedTools ?? selectedToolsFromContext;
          const checked = effectiveSelected.includes(id);
          return (
            <DropdownMenuCheckboxItem
              key={id}
              checked={checked}
              onSelect={(event) => event.preventDefault()}
              onCheckedChange={(value) => handlePlanningToolToggle(id, value === true)}
              disabled={isRequired}
            >
              {label}
            </DropdownMenuCheckboxItem>
          );
        })}
      </DropdownMenuContent>
    </DropdownMenu>
  );

  const shell = (
    <div className="mx-auto flex h-full min-h-0 w-full max-w-6xl flex-col gap-2 overflow-hidden p-2 sm:gap-3 sm:p-3 md:h-[min(800px,calc(100dvh-5rem))] md:min-h-[min(800px,calc(100dvh-5rem))]">
      <div className="flex shrink-0 items-center justify-between gap-2">
        <PlanningJourneyHeader
          activeStage="plan"
          className="min-w-0 flex-1"
          onDiscoverClick={onReturnToKickoff}
        />
        {open && currentProjectRun ? (
          <ProjectPlanningCountdownBanner
            minimal
            projectCreatedAt={(() => {
              const key = `pp_planning_started_${currentProjectRun.id}`;
              const existing = sessionStorage.getItem(key);
              if (existing) return new Date(existing);
              const started = new Date().toISOString();
              sessionStorage.setItem(key, started);
              return new Date(started);
            })()}
            className="shrink-0"
          />
        ) : null}
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={() => onOpenChange(false)}
          className="min-h-9 shrink-0 text-xs sm:text-sm"
        >
          Close
        </Button>
      </div>

      <Card className="shrink-0">
        <CardContent className="space-y-1.5 p-1.5 sm:p-2 md:p-2.5">
          {/* Mobile: compact dots */}
          <div className="flex items-center gap-1 sm:hidden">
            <Button
              type="button"
              variant="outline"
              size="icon"
              className="h-8 w-8 shrink-0"
              onClick={handlePrevious}
              disabled={wizardPhase === 'steps' && currentStep === 0}
              aria-label="Previous step"
            >
              <ChevronLeft className="h-4 w-4" />
            </Button>
            <div className="scrollbar-hide flex min-w-0 flex-1 items-center justify-center gap-0 overflow-x-auto py-0.5">
              {wizardSteps.map((step, index) => {
                const visitable = canVisitPlanningStep(index);
                return (
                  <React.Fragment key={step.id}>
                    {index > 0 ? (
                      <div className="h-px w-1 shrink-0 bg-muted-foreground/30" aria-hidden />
                    ) : null}
                    <button
                      type="button"
                      onClick={() => goToPlanningStep(index)}
                      aria-label={`${step.title}, step ${index + 1}`}
                      aria-current={wizardPhase === 'steps' && index === currentStep ? 'step' : undefined}
                      aria-disabled={!visitable}
                      className={`
                        flex h-6 w-6 shrink-0 items-center justify-center rounded-full border-2 transition-colors
                        ${visitable ? 'cursor-pointer' : 'cursor-not-allowed opacity-50'}
                        ${
                          wizardPhase === 'confirm'
                            ? 'border-success/40 bg-success text-success-foreground'
                            : index === currentStep
                              ? 'border-primary bg-primary text-primary-foreground'
                              : isStepCompleted(index)
                                ? 'border-success/40 bg-success text-success-foreground'
                                : 'border-muted-foreground bg-background'
                        }
                      `}
                    >
                      {wizardPhase === 'confirm' || isStepCompleted(index) ? (
                        <CheckCircle className="h-3 w-3" aria-hidden />
                      ) : (
                        <span className="text-[10px] font-semibold">{index + 1}</span>
                      )}
                    </button>
                  </React.Fragment>
                );
              })}
              {wizardSteps.length > 0 ? (
                <>
                  <div className="h-px w-1 shrink-0 bg-muted-foreground/30" aria-hidden />
                  <button
                    type="button"
                    onClick={() => {
                      if (!allWorkflowStepsComplete) {
                        toast.message('Finish all tools to open Planning Summary');
                        return;
                      }
                      markPlanningWizardFirstPassComplete();
                      setWizardPhase('confirm');
                    }}
                    disabled={!allWorkflowStepsComplete && wizardPhase !== 'confirm'}
                    aria-label="Go to Planning Summary"
                    className={`
                      flex h-6 w-6 shrink-0 items-center justify-center rounded-full border-2
                      ${
                        wizardPhase === 'confirm'
                          ? 'border-primary bg-primary text-primary-foreground'
                          : allWorkflowStepsComplete
                            ? 'cursor-pointer border-muted-foreground bg-background'
                            : 'cursor-not-allowed border-muted-foreground/40 opacity-50'
                      }
                    `}
                  >
                    <span className="text-[10px] font-semibold">{wizardSteps.length + 1}</span>
                  </button>
                </>
              ) : null}
            </div>
            <div className="shrink-0 text-center leading-none tabular-nums">
              <div className="text-[10px] font-medium text-muted-foreground">
                {wizardPhase === 'confirm' ? 'Sum' : `${currentStep + 1}/${wizardSteps.length}`}
              </div>
            </div>
            <Button
              type="button"
              variant="outline"
              size="icon"
              className="h-8 w-8 shrink-0"
              onClick={handleNext}
              disabled={wizardPhase === 'confirm'}
              aria-label="Next step"
            >
              <ChevronRight className="h-4 w-4" />
            </Button>
          </div>

          {/* sm+: labeled strip */}
          <div className="hidden flex-col gap-1.5 sm:flex sm:flex-row sm:items-center sm:justify-between sm:gap-2">
            <div className="flex min-w-0 flex-1 items-start gap-1">
              <div
                ref={stepNavRef}
                className="scrollbar-hide flex min-w-0 flex-1 items-start overflow-x-auto px-0.5 pb-1 sm:overflow-visible sm:px-1 sm:pb-0"
              >
                {wizardSteps.map((step, index) => {
                  const visitable = canVisitPlanningStep(index);
                  return (
                    <React.Fragment key={step.id}>
                      {index > 0 ? (
                        <div
                          className="mt-[13px] h-0.5 w-2 shrink-0 self-start bg-muted-foreground/25 sm:mt-[15px] sm:min-w-2 sm:flex-1 sm:w-auto"
                          aria-hidden
                        />
                      ) : null}
                      <div className="flex w-11 shrink-0 flex-col items-center px-0.5 sm:w-14 md:w-[4.25rem]">
                        <button
                          type="button"
                          onClick={() => goToPlanningStep(index)}
                          aria-label={`Go to ${step.title}, step ${index + 1}`}
                          aria-current={
                            wizardPhase === 'steps' && index === currentStep ? 'step' : undefined
                          }
                          aria-disabled={!visitable}
                          className={`
                            flex h-7 w-7 shrink-0 items-center justify-center rounded-full border-2 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 md:h-8 md:w-8
                            ${visitable ? 'cursor-pointer' : 'cursor-not-allowed opacity-50'}
                            ${
                              wizardPhase === 'confirm'
                                ? 'border-success/40 bg-success text-success-foreground'
                                : index === currentStep
                                  ? 'border-primary bg-primary text-primary-foreground'
                                  : isStepCompleted(index)
                                    ? 'border-success/40 bg-success text-success-foreground'
                                    : 'border-muted-foreground bg-background'
                            }
                          `}
                        >
                          {wizardPhase === 'confirm' || isStepCompleted(index) ? (
                            <CheckCircle className="h-3.5 w-3.5 md:h-4 md:w-4" aria-hidden />
                          ) : (
                            <span className="text-[11px] font-medium md:text-sm">{index + 1}</span>
                          )}
                        </button>
                        <p
                          className={`mt-1 w-full text-center text-[9px] font-medium leading-[1.15] md:text-xs line-clamp-3 break-words ${
                            wizardPhase === 'confirm'
                              ? 'text-success'
                              : index === currentStep
                                ? 'text-primary'
                                : isStepCompleted(index)
                                  ? 'text-success'
                                  : 'text-muted-foreground'
                          }`}
                        >
                          {step.title}
                        </p>
                      </div>
                    </React.Fragment>
                  );
                })}
                {wizardSteps.length > 0 ? (
                  <>
                    <div
                      className="mt-[13px] h-0.5 w-2 shrink-0 self-start bg-muted-foreground/25 sm:mt-[15px] sm:min-w-2 sm:flex-1 sm:w-auto"
                      aria-hidden
                    />
                    <div className="flex w-11 shrink-0 flex-col items-center px-0.5 sm:w-14 md:w-[4.25rem]">
                      <button
                        type="button"
                        onClick={() => {
                          if (!allWorkflowStepsComplete) {
                            toast.message('Finish all tools to open Planning Summary');
                            return;
                          }
                          markPlanningWizardFirstPassComplete();
                          setWizardPhase('confirm');
                        }}
                        disabled={!allWorkflowStepsComplete && wizardPhase !== 'confirm'}
                        aria-label="Go to Planning Summary"
                        aria-current={wizardPhase === 'confirm' ? 'step' : undefined}
                        className={`
                          flex h-7 w-7 shrink-0 items-center justify-center rounded-full border-2 transition-colors md:h-8 md:w-8
                          ${
                            wizardPhase === 'confirm'
                              ? 'cursor-pointer border-primary bg-primary text-primary-foreground'
                              : allWorkflowStepsComplete
                                ? 'cursor-pointer border-muted-foreground bg-background'
                                : 'cursor-not-allowed border-muted-foreground/40 bg-background text-muted-foreground/50'
                          }
                        `}
                      >
                        <span className="text-[11px] font-medium md:text-sm">
                          {wizardSteps.length + 1}
                        </span>
                      </button>
                      <p
                        className={`mt-1 w-full text-center text-[9px] font-medium leading-[1.15] md:text-xs line-clamp-3 ${
                          wizardPhase === 'confirm'
                            ? 'text-primary'
                            : allWorkflowStepsComplete
                              ? 'text-muted-foreground'
                              : 'text-muted-foreground/60'
                        }`}
                      >
                        Summary
                      </p>
                    </div>
                  </>
                ) : null}
              </div>
            </div>

            <div className="flex w-full flex-col items-end gap-0 sm:w-auto">
              <div className="flex w-full items-center justify-end gap-1.5 sm:w-auto">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  aria-label="Previous step"
                  onClick={handlePrevious}
                  disabled={wizardPhase === 'steps' && currentStep === 0}
                  className="h-9 w-9 shrink-0 p-0 lg:h-9 lg:w-auto lg:px-3"
                >
                  <ChevronLeft className="h-4 w-4 lg:mr-1" />
                  <span className="hidden lg:inline">Previous</span>
                </Button>
                <div className="flex min-w-[70px] flex-col items-center px-1 text-center leading-tight">
                  <div className="text-[10px] font-medium text-foreground sm:text-xs">
                    {wizardPhase === 'confirm' ? 'Planning' : 'Step'}
                  </div>
                  <div className="text-[10px] text-muted-foreground sm:text-xs">
                    {wizardPhase === 'confirm'
                      ? 'Summary'
                      : `${currentStep + 1} of ${wizardSteps.length}`}
                  </div>
                  <Progress value={progress} className="mx-auto mt-1 h-1.5 w-16 sm:h-2 sm:w-20" />
                </div>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  aria-label="Next step"
                  onClick={handleNext}
                  disabled={wizardPhase === 'confirm'}
                  className="h-9 w-9 shrink-0 p-0 lg:h-9 lg:w-auto lg:px-3"
                >
                  <span className="hidden lg:inline">Next</span>
                  <ChevronRight className="h-4 w-4 lg:ml-1" />
                </Button>
              </div>
            </div>
          </div>

          <div className="border-t border-border/60 pt-1.5">
            <div className="flex items-center justify-between gap-2">
              {currentStepPurpose ? (
                <p className="min-w-0 flex-1 text-xs text-muted-foreground sm:text-sm">
                  {currentStepPurpose}
                </p>
              ) : (
                <div className="min-w-0 flex-1" />
              )}
              <div className="hidden shrink-0 sm:flex sm:items-center sm:justify-end sm:gap-1.5">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  tabIndex={-1}
                  aria-hidden
                  className="pointer-events-none invisible h-9 w-9 shrink-0 p-0 lg:h-9 lg:w-auto lg:px-3"
                >
                  <ChevronLeft className="h-4 w-4 lg:mr-1" />
                  <span className="hidden lg:inline">Previous</span>
                </Button>
                <div className="flex min-w-[70px] justify-center px-1">
                  {renderAdjustToolsMenu('center')}
                </div>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  tabIndex={-1}
                  aria-hidden
                  className="pointer-events-none invisible h-9 w-9 shrink-0 p-0 lg:h-9 lg:w-auto lg:px-3"
                >
                  <span className="hidden lg:inline">Next</span>
                  <ChevronRight className="h-4 w-4 lg:ml-1" />
                </Button>
              </div>
            </div>
            <div className="mt-1 flex justify-center sm:hidden">{renderAdjustToolsMenu('center')}</div>
          </div>
        </CardContent>
      </Card>

      <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain [-webkit-overflow-scrolling:touch]">
        <div className="min-w-0">{renderCurrentStep()}</div>
      </div>

      <Card className="z-10 h-[5.5rem] shrink-0 border-t bg-background">
        <CardContent className="flex h-full items-center p-3">{renderStickyActions()}</CardContent>
      </Card>
    </div>
  );

  if (layout === 'fullscreen') {
    return (
      <div className="relative flex h-full min-h-0 w-full flex-1 flex-col overflow-hidden">
        <span className="sr-only">Planning Studio</span>
        {shell}
      </div>
    );
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="flex h-[100dvh] max-h-[100dvh] w-[calc(100vw-1rem)] max-w-6xl flex-col gap-0 overflow-hidden border-0 p-0 sm:w-full md:h-[min(100dvh,56rem)] md:max-h-[min(100dvh,56rem)] md:max-w-6xl md:rounded-lg md:border [&>button]:hidden">
        <DialogTitle className="sr-only">Planning Studio</DialogTitle>
        <DialogDescription className="sr-only">Iterate planning tools, review your Planning Summary, then start your project</DialogDescription>
        <div className="relative flex min-h-0 flex-1 flex-col overflow-hidden">{shell}</div>
      </DialogContent>
    </Dialog>
  );
};

