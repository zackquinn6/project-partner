import React, { useState, useEffect, useRef, useMemo, useCallback } from "react";
import { finishDateFromScheduleEventsBlob } from "@/utils/estimatedFinishDate";
import { useNavigate } from "react-router-dom";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Badge } from "@/components/ui/badge";
import { Progress } from "@/components/ui/progress";
import { ChevronLeft, ChevronRight, Play, CheckCircle, ExternalLink, Image, Video, AlertTriangle, Info, ShoppingCart, Plus, Award, Eye, EyeOff, HelpCircle, Calendar as CalendarIcon, Sparkles, Camera } from "lucide-react";
import { toast } from "sonner";
import { getStepIndicator } from './FlowTypeLegend';
import { WorkflowSidebar } from './WorkflowSidebar';
import {
  SidebarProvider,
  useSidebar,
} from "@/components/ui/sidebar";
import { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from "@/components/ui/accordion";
import { useProject } from '@/contexts/ProjectContext';
import { useProjectData } from '@/contexts/ProjectDataContext';
import { supabase } from '@/integrations/supabase/client';
import { Output, Project, AppReference, Phase } from '@/interfaces/Project';
import { ProjectRun } from '@/interfaces/ProjectRun';
import ProjectListing from './ProjectListing';
import { MobileWorkflowView } from './MobileWorkflowView';
import { OutputDetailPopup } from './OutputDetailPopup';
import { hydrateLastChanceOnPhases } from '@/utils/lastChanceHydration';
import { StepQualityCheckpointBanner } from '@/components/StepQualityCheckpointBanner';
import { ProjectCloseComparison } from '@/components/ProjectCloseComparison';
import { stageProgressForStep } from '@/utils/stageProgress';
import {
  contractorSignOffBlocksPhaseComplete,
  loadContractorAssignmentsForRun,
  previousAssignedPhaseBlocksStep,
} from '@/utils/contractorPhaseGate';
import { calculateProjectProgress, getWorkflowStepsCount } from '@/utils/progressCalculation';
import { useWorkflowMicroDecisions } from '@/hooks/useWorkflowMicroDecisions';
import {
  getInstructionSectionsForStep,
  stepHasVisibleInstructionContent,
  getVisibleInstructionSectionIds,
  filterToolsByVisibleSections,
  filterMaterialsByVisibleSections,
  filterSectionRowsForMicroDecisions,
} from '@/utils/microDecisionVisibility';
import { AccountabilityMessagePopup } from './AccountabilityMessagePopup';
import { PhaseRatingPopup } from './PhaseRatingPopup';
import { ExpertHelpWindow } from './ExpertHelpWindow';
import { SomethingWrongDialog } from './SomethingWrongDialog';
import { AssumptionsWindow } from './AssumptionsWindow';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog';
import { useSuccessGuarantee } from '@/hooks/useSuccessGuarantee';
import { recordGuaranteeEvent } from '@/utils/successGuarantee';
import { reworkTriggerStepId } from '@/utils/reworkPaths';
import {
  areRunAssumptionsReadyForWorkflow,
  fetchRunAssumptions,
} from '@/utils/projectAssumptions';
import { ProjectHelpChatWindow } from './ProjectHelpChatWindow';
import { PhaseCompletionPopup } from './PhaseCompletionPopup';
import { OrderingWindow } from './OrderingWindow';
import { MaterialsSelectionWindow } from './MaterialsSelectionWindow';
import { MaterialsSelectionDialog } from './MaterialsSelectionDialog';
import { KickoffWorkflow } from './KickoffWorkflow';
import type { KickoffCompletePayload } from './KickoffWorkflow';
import { ProjectWorkflowOverviewPage } from './ProjectWorkflowOverviewPage';
import { ProjectVisualizerDialog } from './ProjectVisualizerDialog';
import type { ScopeMeasurementTarget } from '@/utils/scopeMeasurements';
import { WorkflowVideosDialog } from './WorkflowVideosDialog';
import { loadAllWorkflowVideos, type WorkflowVideoItem } from '@/utils/workflowVideos';
import { ProjectPlanningWizard } from './ProjectPlanningWizard';
import { UnplannedWorkWindow } from './UnplannedWorkWindow';
import { ProjectSurvey } from './ProjectSurvey';
import { PhotoUpload } from './PhotoUpload';
import { NoteUpload } from './NoteUpload';
import { NotesGallery } from './NotesGallery';
import { PhotoGallery } from './PhotoGallery';
import { ProjectCompletionPopup } from './ProjectCompletionPopup';
import { ToolsMaterialsSection } from './ToolsMaterialsSection';
import { ToolInstructionsPopup } from './ToolInstructionsPopup';
import ProfileManager from './ProfileManager';
import { DecisionRollupWindow } from './DecisionRollupWindow';
import { KeyCharacteristicsWindow } from './KeyCharacteristicsWindow';
import { ProjectCustomizer } from './ProjectCustomizer/ProjectCustomizer';
import { ProjectScheduler } from './ProjectScheduler';
import { ChangeManagementWindow } from './ChangeManagementWindow';
import { ProgressViewsWindow } from './ProgressViewsWindow';
import { ScaledStepProgressDialog } from './ScaledStepProgressDialog';
import { MultiContentRenderer } from './MultiContentRenderer';
import { CompactAppsSection } from './CompactAppsSection';
import { useResponsive } from '@/hooks/useResponsive';
import { useStepInstructions } from '@/hooks/useStepInstructions';
import { useRunStepRisk } from '@/hooks/useRunStepRisk';
import {
  StepMustGetRightCallout,
  StepRiskPriorityBadge,
} from '@/components/StepRiskPriorityBadge';
import { ToolRentalsWindow } from './ToolRentalsWindow';
import { HomeManager } from './HomeManager';
import { 
  isKickoffPhaseComplete,
  getStepCompletionKey,
  isStepCompleted,
  extractStepIdFromCompletionKey,
  KICKOFF_UI_STEP_IDS
} from '@/utils/projectUtils';
import {
  DEFAULT_QUALITY_GOAL,
  filterPhasesForQualityGoal,
  parseQualityGoalColumn,
} from '@/utils/qualityGoal';
import { collectPlanningWizardWorkflowCompletion } from '@/utils/planningWizardCompletion';
import { parseCustomizationDecisions, isScopeReadyForWorkflow } from '@/utils/customizationDecisions';
import type { PlanningToolId } from '@/components/KickoffSteps/ProjectToolsStep';
import { useUserRole } from '@/hooks/useUserRole';
import { useGlobalPublicSettings } from '@/hooks/useGlobalPublicSettings';
import { useAiFeatureSettings } from '@/hooks/useAiFeatureSettings';
import { usePartnerAppSettings } from '@/hooks/usePartnerAppSettings';
import { useMembership } from '@/contexts/MembershipContext';
import { useAuth } from '@/contexts/AuthContext';
import { UpgradePrompt } from './UpgradePrompt';
import { markOrderingStepIncompleteIfNeeded, extractProjectToolsAndMaterials } from '@/utils/shoppingUtils';
import { shoppingPlanSeed } from '@/utils/shoppingPlan';
import { loadUserOwnedTools, OwnedToolRecord } from '@/utils/ownedToolsMatching';
import { applyScheduleSlip } from '@/utils/scheduleSlip';
import { ProjectCompletionHandler } from './ProjectCompletionHandler';
import { ProjectBudgetingWindow } from './ProjectBudgetingWindow';
import { AfterActionReviewWindow } from './AfterActionReviewWindow';
import { ProjectPerformanceWindow } from './ProjectPerformanceWindow';
import { RiskManagementWindow } from './RiskManagementWindow';
import { RiskDashboardWindow } from './RiskDashboardWindow';
import { CommunicationPlanWindow } from './communication-plan/CommunicationPlanWindow';
import { QualityCheckWindow } from './QualityCheckWindow';
import { WasteRemovalWindow } from './WasteRemovalWindow';
import { cn } from '@/lib/utils';
import { enforceStandardPhaseOrdering } from '@/utils/phaseOrderingUtils';
import { PostKickoffNotification } from './PostKickoffNotification';
import { useLocalStorage } from '@/hooks/useLocalStorage';
import { 
  organizeWorkflowNavigation, 
  convertToGroupedSteps,
  getFlowType,
  type ProjectSpace as WorkflowProjectSpace
} from '@/utils/workflowNavigationUtils';
import { getNativeAppById, NATIVE_APPS } from '@/utils/appsRegistry';
import {
  mergeQualityControlSettings,
  isOutputInQualityScope,
  parseQualityControlSettingsColumn,
  stepRequiresPhotoForQc,
} from '@/utils/qualityControlSettings';
import { useQcAdminSettings } from '@/hooks/useQcAdminSettings';
import { isRiskFocusRun } from '@/utils/projectRunRiskFocus';
import { 
  formatEstimatedFinishDate,
  shouldRefreshEstimatedFinishDate
} from '@/utils/estimatedFinishDate';
import { 
  shouldRegenerateSchedule,
  autoRegenerateSchedule
} from '@/utils/autoScheduleRegeneration';
import { projectRunFromSupabaseRow } from '@/utils/projectRunFromSupabaseRow';
import { instructionLevelFromProfileSkill } from '@/utils/instructionLevelFromProfile';
import { reportUserFacingError } from '@/utils/errorReporting';

/**
 * Survives UserView remounts during kickoff→Planning Studio handoff.
 * Ephemeral React state alone can reset to closed if the tree remounts mid-save.
 */
const pendingPlanningStudioByRunId = new Set<string>();

function markPlanningStudioPending(runId: string | undefined | null) {
  if (runId) pendingPlanningStudioByRunId.add(runId);
}

function clearPlanningStudioPending(runId: string | undefined | null) {
  if (runId) pendingPlanningStudioByRunId.delete(runId);
}

function WorkflowNavCollapseToggle({
  visibleWhen,
}: {
  visibleWhen?: "collapsed" | "expanded";
}) {
  const { state, toggleSidebar } = useSidebar();
  const collapsed = state === "collapsed";

  if (visibleWhen === "collapsed" && !collapsed) return null;
  if (visibleWhen === "expanded" && collapsed) return null;

  const button = (
    <Button
      type="button"
      variant="ghost"
      size="icon"
      className="h-8 w-8 shrink-0 text-foreground"
      onClick={toggleSidebar}
      aria-label={collapsed ? "Show navigation" : "Hide navigation"}
      aria-expanded={!collapsed}
    >
      {collapsed ? <ChevronRight className="h-4 w-4" /> : <ChevronLeft className="h-4 w-4" />}
    </Button>
  );

  if (visibleWhen === "collapsed") {
    return (
      <div className="sticky top-0 z-20 w-fit bg-background/90 backdrop-blur-sm pl-2 pt-2 pb-1">
        {button}
      </div>
    );
  }

  return button;
}

interface UserViewProps {
  resetToListing?: boolean;
  forceListingMode?: boolean;
  onProjectSelected?: () => void;
  projectRunId?: string;
  showProfile?: boolean;
}
export default function UserView({
  resetToListing,
  forceListingMode,
  onProjectSelected,
  projectRunId,
  showProfile
}: UserViewProps) {
  const navigate = useNavigate();
  const { projectCatalogEnabled } = useGlobalPublicSettings();
  const { aiProjectHelpChatEnabled } = useAiFeatureSettings();
  const {
    isExpertSupportVisible,
    isToolRentalsVisible,
    isWasteRemovalVisible,
  } = usePartnerAppSettings();
  const { isMobile } = useResponsive();
  const { isAdmin } = useUserRole();
  const showWasteRemoval = isAdmin && isWasteRemovalVisible;
  const { canAccessApp, hasProjectsTier, hasRiskRadarTier, loading: membershipLoading } = useMembership();
  const { user } = useAuth();
  const qualityControlPdfUserLabel = useMemo(() => {
    if (!user) return '';
    const meta = user.user_metadata as Record<string, unknown> | undefined;
    const fullName = meta?.full_name;
    if (typeof fullName === 'string' && fullName.trim()) return fullName.trim();
    const metaName = meta?.name;
    if (typeof metaName === 'string' && metaName.trim()) return metaName.trim();
    if (user.email) return user.email;
    return '';
  }, [user]);
  const [showUpgradePrompt, setShowUpgradePrompt] = useState(false);
  const [upgradePromptFeature, setUpgradePromptFeature] = useState('this app');
  const {
    currentProject,
    currentProjectRun,
    projectRuns,
    projects,
    setCurrentProjectRun,
    updateProjectRun,
    deleteProjectRun
  } = useProject();
  const safeProjectRuns = projectRuns ?? [];
  useEffect(() => {
    const name =
      currentProjectRun?.customProjectName?.trim() ||
      currentProjectRun?.name?.trim() ||
      '';
    document.title = name ? `Project Partner - ${name}` : 'Project Partner';
  }, [currentProjectRun?.customProjectName, currentProjectRun?.name]);
  const { refetchProjectRuns, updateProjectRunsCache } = useProjectData();
  const guarantee = useSuccessGuarantee(currentProjectRun?.id, currentProjectRun?.projectId);
  const guaranteeCovered = guarantee.coverage.status === 'covered';
  const { requirePhotosOnStandardPhases } = useQcAdminSettings();
  /** Steps whose required gate was skipped this session (coverage already ended for the run). */
  const [bypassedGateStepIds, setBypassedGateStepIds] = useState<Set<string>>(new Set());
  const [gateBypassConfirmOpen, setGateBypassConfirmOpen] = useState(false);
  const [gateBypassSaving, setGateBypassSaving] = useState(false);
  const [viewMode, setViewMode] = useState<'listing' | 'workflow'>(() =>
    typeof projectRunId === 'string' && projectRunId.length > 0 ? 'workflow' : 'listing'
  );
  const [workflowMainView, setWorkflowMainView] = useState<'overview' | 'steps'>('overview');
  const workflowMainScrollRef = useRef<HTMLElement | null>(null);
  const scrollWorkflowMainToTop = useCallback(() => {
    workflowMainScrollRef.current?.scrollTo({ top: 0, behavior: 'smooth' });
  }, []);
  const lastWorkflowProjectRunIdRef = useRef<string | null>(null);
  const handleLaunchAppRef = useRef<(app: AppReference) => void>(() => {});
  /** Run ids for which we already applied profile-based instruction level (no DB preference yet). */
  const instructionLevelProfileInitRunIdsRef = useRef<Set<string>>(new Set());
  const currentProjectRunForInstructionRef = useRef(currentProjectRun);
  currentProjectRunForInstructionRef.current = currentProjectRun;
  const [currentStepIndex, setCurrentStepIndex] = useState(0);
  const stepRuntimeStartTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const pendingRuntimeStepKeyRef = useRef<string | null>(null);
  const [completedSteps, setCompletedSteps] = useState<Set<string>>(new Set());
  const [checkedMaterials, setCheckedMaterials] = useState<Record<string, Set<string>>>({});
  const [checkedTools, setCheckedTools] = useState<Record<string, Set<string>>>({});
  const [checkedOutputs, setCheckedOutputs] = useState<Record<string, Set<string>>>({});
  const [stepPhotosRefreshNonce, setStepPhotosRefreshNonce] = useState(0);
  const [stepPhotoCountForCompletion, setStepPhotoCountForCompletion] = useState<number | null>(null);
  const [toolInstructions, setToolInstructions] = useState<{ id: string; name: string } | null>(null);
  const [projectVisualizerOpen, setProjectVisualizerOpen] = useState(false);
  
  // Project spaces state for workflow navigation
  const [projectSpaces, setProjectSpaces] = useState<WorkflowProjectSpace[]>([]);
  const [spacesLoading, setSpacesLoading] = useState(false);
  
  // Estimated finish date state
  const [estimatedFinishDate, setEstimatedFinishDate] = useState<Date | null>(null);
  const [estimatedFinishDateLoading, setEstimatedFinishDateLoading] = useState(false);
  const [lastFinishDateRefresh, setLastFinishDateRefresh] = useState<Date | null>(null);
  
  // Something Wrong? / rework triage
  const [issueReportOpen, setIssueReportOpen] = useState(false);
  const [selectedOutput, setSelectedOutput] = useState<Output | null>(null);
  const [outputPopupOpen, setOutputPopupOpen] = useState(false);
  const [expertHelpOpen, setExpertHelpOpen] = useState(false);
  const [projectHelpChatOpen, setProjectHelpChatOpen] = useState(false);
  const [helpChatInitialMessage, setHelpChatInitialMessage] = useState<string | null>(null);
  const [expertEscalateContext, setExpertEscalateContext] = useState<{
    threadId?: string | null;
    stepTitle?: string | null;
    recentMessages?: Array<{ role: string; content: string }>;
  } | null>(null);
  const [showProfileManager, setShowProfileManager] = useState(false);
  
  // App overrides state - loaded from database to get custom app names/icons
  const [appOverrides, setAppOverrides] = useState<Map<string, { app_name: string; description?: string; icon?: string; }>>(new Map());

  // Handle showProfile prop - don't switch to workflow if profile should be shown
  useEffect(() => {
    if (showProfile && !showProfileManager) {
      setShowProfileManager(true);
    }
  }, [showProfile, showProfileManager]);

  const [phaseCompletionPopupOpen, setPhaseCompletionPopupOpen] = useState(false);
  const [selectedPhase, setSelectedPhase] = useState<any>(null);
  const [orderingWindowOpen, setOrderingWindowOpen] = useState(false);
  const [userOwnedTools, setUserOwnedTools] = useState<OwnedToolRecord[]>([]);

  // Sync owned tools for shopping personalization (Own vs Need)
  useEffect(() => {
    if (!user?.id) {
      setUserOwnedTools([]);
      return;
    }
    let cancelled = false;
    void loadUserOwnedTools(user.id).then((tools) => {
      if (!cancelled) setUserOwnedTools(tools);
    });
    return () => {
      cancelled = true;
    };
  }, [user?.id, orderingWindowOpen]);
  const [accountabilityPopupOpen, setAccountabilityPopupOpen] = useState(false);
  const [messageType, setMessageType] = useState<'phase-complete' | 'issue-report'>('phase-complete');

  // Phase rating state
  const [phaseRatingOpen, setPhaseRatingOpen] = useState(false);
  const [currentCompletedPhaseName, setCurrentCompletedPhaseName] = useState<string>("");
  const [phaseCompletionOpen, setPhaseCompletionOpen] = useState(false);
  
  // CRITICAL FIX: Store the completed phase object before navigation changes currentStep
  const [completedPhase, setCompletedPhase] = useState<any>(null);

  // New windows state
  const [unplannedWorkOpen, setUnplannedWorkOpen] = useState(false);
  const [projectSurveyOpen, setProjectSurveyOpen] = useState(false);
  const [projectCompletionOpen, setProjectCompletionOpen] = useState(false);
  const [decisionRollupOpen, setDecisionRollupOpen] = useState(false);
  const [decisionRollupMode, setDecisionRollupMode] = useState<'initial-plan' | 'final-plan' | 'unplanned-work'>('initial-plan');
  const [keyCharacteristicsOpen, setKeyCharacteristicsOpen] = useState(false);
  const [projectCustomizerOpen, setProjectCustomizerOpen] = useState(false);
  const [scopeMeasurementTarget, setScopeMeasurementTarget] = useState<ScopeMeasurementTarget | null>(null);
  const [projectCustomizerMode, setProjectCustomizerMode] = useState<'initial-plan' | 'final-plan' | 'unplanned-work' | 'replan'>('replan');
  const [projectCustomizerFromPlanningWizard, setProjectCustomizerFromPlanningWizard] = useState(false);
  const [projectSchedulerOpen, setProjectSchedulerOpen] = useState(false);
  const [changeManagementOpen, setChangeManagementOpen] = useState(false);
  const [projectPlanningWizardOpen, setProjectPlanningWizardOpen] = useState(false);
  /** Re-open Kickoff from Planning Studio even after kickoff steps are already complete. */
  const [forceShowKickoff, setForceShowKickoff] = useState(false);
  const [kickoffReviewRunId, setKickoffReviewRunId] = useState<string | null>(null);
  const [materialsSelectionOpen, setMaterialsSelectionOpen] = useState(false);
  const [shoppingChecklistExpandSettingsAccordion, setShoppingChecklistExpandSettingsAccordion] = useState(false);
  const [shoppingChecklistCollapseAllOnOpen, setShoppingChecklistCollapseAllOnOpen] = useState(false);
  const [toolRentalsOpen, setToolRentalsOpen] = useState(false);
  const [wasteRemovalOpen, setWasteRemovalOpen] = useState(false);
  const [homeManagerOpen, setHomeManagerOpen] = useState(false);
  const [projectBudgetingOpen, setProjectBudgetingOpen] = useState(false);
  const [afterActionReviewOpen, setAfterActionReviewOpen] = useState(false);
  const [aarProjectRun, setAarProjectRun] = useState<ProjectRun | null>(null);
  const [riskManagementOpen, setRiskManagementOpen] = useState(false);
  const [riskManagementPlanningPresentation, setRiskManagementPlanningPresentation] = useState(false);
  /**
   * App-grid launch only. The component lights inside Risk Radar carry a run id on their event,
   * so Index owns that listener and this window never double-opens beside it.
   */
  const [riskDashboardOpen, setRiskDashboardOpen] = useState(false);
  const [projectPerformanceOpen, setProjectPerformanceOpen] = useState(false);
  const [communicationPlanOpen, setCommunicationPlanOpen] = useState(false);
  const [communicationPlanFromPlanningWizard, setCommunicationPlanFromPlanningWizard] = useState(false);
  const [assumptionsOpen, setAssumptionsOpen] = useState(false);
  const [assumptionsFromPlanningWizard, setAssumptionsFromPlanningWizard] = useState(false);
  const [qualityCheckOpen, setQualityCheckOpen] = useState(false);
  const [qualityCheckExpandSettingsAccordion, setQualityCheckExpandSettingsAccordion] = useState(false);
  const [photoGalleryOpen, setPhotoGalleryOpen] = useState(false);
  const [mobilePhotoUploadOpen, setMobilePhotoUploadOpen] = useState(false);
  const [workflowVideosOpen, setWorkflowVideosOpen] = useState(false);
  const [workflowVideosLoading, setWorkflowVideosLoading] = useState(false);
  const [workflowVideosItems, setWorkflowVideosItems] = useState<WorkflowVideoItem[]>([]);
  const [notesGalleryOpen, setNotesGalleryOpen] = useState(false);
  const [notesGalleryInitialStepId, setNotesGalleryInitialStepId] = useState<string>('');
  const [progressViewsOpen, setProgressViewsOpen] = useState(false);
  const [scaledProgressDialogOpen, setScaledProgressDialogOpen] = useState(false);
  const [currentScaledStep, setCurrentScaledStep] = useState<{ id: string; title: string } | null>(null);
  const [selectedMaterialsForShopping, setSelectedMaterialsForShopping] = useState<{
    materials: any[];
    tools: any[];
  }>({ materials: [], tools: [] });
  const [previousToolsAndMaterials, setPreviousToolsAndMaterials] = useState<{ tools: any[], materials: any[] } | null>(null);
  type PlanningWizardToolCloseKey =
    | 'customizer'
    | 'assumptions'
    | 'scheduler'
    | 'shopping'
    | 'budget'
    | 'risk'
    | 'quality'
    | 'toolRentals'
    | 'expertSupport'
    | 'communicationPlan'
    | 'wasteRemoval';

  const planningWizardToolCloseCallbacksRef = useRef<Partial<Record<PlanningWizardToolCloseKey, () => void>>>({});

  const registerPlanningWizardToolCloseCallback = useCallback((
    key: PlanningWizardToolCloseKey,
    callback?: unknown
  ) => {
    if (typeof callback === 'function') {
      planningWizardToolCloseCallbacksRef.current[key] = callback as () => void;
      return;
    }
    delete planningWizardToolCloseCallbacksRef.current[key];
  }, []);

  const completePlanningWizardToolCloseCallback = useCallback((
    key: PlanningWizardToolCloseKey
  ) => {
    const callback = planningWizardToolCloseCallbacksRef.current[key];
    delete planningWizardToolCloseCallbacksRef.current[key];
    if (typeof callback === 'function') {
      callback();
    }
  }, []);
  
  // Detail level state - defaults to 'intermediate' for balanced detail
  const [instructionLevel, setInstructionLevel] = useState<'beginner' | 'intermediate' | 'advanced'>('intermediate');

  // Check if kickoff phase is complete for project runs - MOVED UP to fix TypeScript error
  const isKickoffComplete = currentProjectRun
    ? isKickoffPhaseComplete(currentProjectRun.completedSteps ?? [])
    : true;

  const isScopePlanningComplete = currentProjectRun
    ? isScopeReadyForWorkflow(currentProjectRun)
    : true;

  // Restore Planning Studio if kickoff completion marked it pending and this tree remounted.
  // Also keep studio open until Scope (project customizer) is completed — workflow stays blocked.
  useEffect(() => {
    const runId = currentProjectRun?.id;
    if (!runId || forceShowKickoff || projectPlanningWizardOpen) return;
    if (!isKickoffComplete) return;
    if (currentProjectRun.planningCompletedAt) {
      clearPlanningStudioPending(runId);
      return;
    }
    if (!isScopePlanningComplete) {
      markPlanningStudioPending(runId);
      setProjectPlanningWizardOpen(true);
      return;
    }
    if (!pendingPlanningStudioByRunId.has(runId)) return;
    setProjectPlanningWizardOpen(true);
  }, [
    currentProjectRun?.id,
    currentProjectRun?.planningCompletedAt,
    currentProjectRun?.customization_decisions,
    isKickoffComplete,
    isScopePlanningComplete,
    forceShowKickoff,
    projectPlanningWizardOpen,
  ]);

  // When entering a workflow, default to the overview page (per project run).
  useEffect(() => {
    const projectRunId = currentProjectRun?.id;
    if (viewMode === 'workflow' && isKickoffComplete && projectRunId) {
      if (lastWorkflowProjectRunIdRef.current !== projectRunId) {
        setWorkflowMainView('overview');
        lastWorkflowProjectRunIdRef.current = projectRunId;
        setForceShowKickoff(false);
      }
    }

    if (viewMode !== 'workflow') {
      lastWorkflowProjectRunIdRef.current = null;
      setForceShowKickoff(false);
    }
  }, [viewMode, isKickoffComplete, currentProjectRun?.id]);

  // Post-kickoff notification state
  const [showPostKickoffNotification, setShowPostKickoffNotification] = useState(false);
  const [dontShowPostKickoffNotification, setDontShowPostKickoffNotification] = useLocalStorage<boolean>(
    'dontShowPostKickoffNotification',
    false
  );

  // Sync detail level with project run; seed from user profile when the run has no saved preference yet
  useEffect(() => {
    const run = currentProjectRun;
    const runId = run?.id;
    if (!run || !runId || !user?.id) return;

    const pref = run.instruction_level_preference;
    const validPref =
      pref === 'beginner' || pref === 'intermediate' || pref === 'advanced';

    if (validPref) {
      setInstructionLevel(pref);
      return;
    }

    if (instructionLevelProfileInitRunIdsRef.current.has(runId)) return;
    instructionLevelProfileInitRunIdsRef.current.add(runId);

    let cancelled = false;
    (async () => {
      const { data, error } = await supabase
        .from('user_profiles')
        .select('skill_level')
        .eq('user_id', user.id)
        .maybeSingle();

      if (cancelled) {
        instructionLevelProfileInitRunIdsRef.current.delete(runId);
        return;
      }

      if (error) {
        await reportUserFacingError({
          source: 'project_workflow',
          operation: 'load_instruction_level_profile',
          userId: user.id,
          projectRunId: runId,
          error,
          userMessage: 'Failed to load instruction preferences.',
          notificationTitle: 'Instruction preference profile load failed',
        });
        instructionLevelProfileInitRunIdsRef.current.delete(runId);
        setInstructionLevel('intermediate');
        return;
      }

      const mapped = instructionLevelFromProfileSkill(data?.skill_level);
      const latest = currentProjectRunForInstructionRef.current;
      if (!latest || latest.id !== runId) {
        instructionLevelProfileInitRunIdsRef.current.delete(runId);
        return;
      }

      if (mapped) {
        setInstructionLevel(mapped);
        await updateProjectRun({
          ...latest,
          instruction_level_preference: mapped,
        });
      } else {
        setInstructionLevel('intermediate');
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [
    currentProjectRun?.id,
    currentProjectRun?.instruction_level_preference,
    user?.id,
    updateProjectRun,
  ]);

  // Handle instruction level change and save to project run
  const handleInstructionLevelChange = async (level: 'beginner' | 'intermediate' | 'advanced') => {
    setInstructionLevel(level);
    if (currentProjectRun) {
      await updateProjectRun({
        ...currentProjectRun,
        instruction_level_preference: level
      });
    }
  };

  // Add event listener for Project Dashboard force listing
  useEffect(() => {
    const handleForceProgressBoardListing = () => {
      setViewMode('listing');
      setCurrentProjectRun(null);
    };

    window.addEventListener('force-project-dashboard-listing', handleForceProgressBoardListing);

    return () => {
      window.removeEventListener('force-project-dashboard-listing', handleForceProgressBoardListing);
    };
  }, [setCurrentProjectRun]);

  // Load app overrides from database to get custom app names/icons
  useEffect(() => {
    const loadAppOverrides = async () => {
      try {
        const { data: appOverridesData, error } = await supabase
          .from('app_overrides')
          .select('*');
        
        if (error) {
          console.error('Error loading app overrides:', error);
          return;
        }
        
        const overrideMap = new Map<string, { app_name: string; description?: string; icon?: string; }>();
        if (appOverridesData) {
          appOverridesData.forEach(override => {
            overrideMap.set(override.app_id, {
              app_name: override.app_name,
              description: override.description || undefined,
              icon: override.icon || undefined
            });
          });
        }
        setAppOverrides(overrideMap);
      } catch (error) {
        console.error('Error loading app overrides:', error);
      }
    };
    
    loadAppOverrides();
  }, []);

  // Add event listeners for Course Correct window actions
  useEffect(() => {
    const handleOpenProjectScheduler = (event?: Event) => {
      const detail = (event as CustomEvent<{ fromPlanningWizard?: boolean; onComplete?: () => void }> | undefined)?.detail;
      if (detail?.fromPlanningWizard) {
        registerPlanningWizardToolCloseCallback('scheduler', detail.onComplete);
      }
      setProjectSchedulerOpen(true);
    };
    const handleOpenChangeManagement = () => {
      setChangeManagementOpen(true);
    };
    const handleOpenMaterialsSelection = (event?: Event) => {
      const detail = (event as CustomEvent<{ expandSettingsAccordionWhenOpen?: boolean }> | undefined)?.detail;
      setShoppingChecklistCollapseAllOnOpen(false);
      setShoppingChecklistExpandSettingsAccordion(detail?.expandSettingsAccordionWhenOpen === true);
      setMaterialsSelectionOpen(true);
    };
    const handleOpenShoppingChecklist = (event?: Event) => {
      const detail = (event as CustomEvent<{ fromPlanningWizard?: boolean; onComplete?: () => void }> | undefined)?.detail;
      if (detail?.fromPlanningWizard) {
        registerPlanningWizardToolCloseCallback('shopping', detail.onComplete);
      }
      setShoppingChecklistExpandSettingsAccordion(false);
      setShoppingChecklistCollapseAllOnOpen(detail?.fromPlanningWizard === true);
      if (currentProjectRun && !currentProjectRun.shopping_checklist_data) {
        void updateProjectRun({
          ...currentProjectRun,
          shopping_checklist_data: shoppingPlanSeed(),
        });
      }
      setOrderingWindowOpen(true);
    };
    const handleOpenOrderingWindow = (event?: Event) => {
      const detail = (event as CustomEvent<{ expandSettingsAccordionWhenOpen?: boolean }> | undefined)?.detail;
      setShoppingChecklistCollapseAllOnOpen(false);
      setShoppingChecklistExpandSettingsAccordion(detail?.expandSettingsAccordionWhenOpen === true);
      setOrderingWindowOpen(true);
    };
    const handleOpenProjectCustomizer = (event?: any) => {
      const mode = event?.detail?.mode || 'replan';
      const fromPlanningWizard = event?.detail?.fromPlanningWizard || false;
      const onComplete = event?.detail?.onComplete;
      
      // Store the onComplete callback if opened from Planning Studio
      if (fromPlanningWizard && onComplete) {
        registerPlanningWizardToolCloseCallback('customizer', onComplete);
      }
      
      setProjectCustomizerFromPlanningWizard(Boolean(fromPlanningWizard));
      setProjectCustomizerMode(mode);
      setProjectCustomizerOpen(true);
    };
    const handleOpenProjectBudgeting = (event?: Event) => {
      const detail = (event as CustomEvent<{ fromPlanningWizard?: boolean; onComplete?: () => void }> | undefined)?.detail;
      if (detail?.fromPlanningWizard) {
        registerPlanningWizardToolCloseCallback('budget', detail.onComplete);
      }
      setProjectBudgetingOpen(true);
    };
    const handleOpenAfterActionReview = (event: Event) => {
      const id = (event as CustomEvent<{ projectRunId?: string }>).detail?.projectRunId;
      if (!id) return;
      const runs = projectRuns ?? [];
      const run = runs.find((r) => r.id === id);
      if (!run) {
        toast.error('Project not found. Refresh the dashboard and try again.');
        return;
      }
      setAarProjectRun(run);
      setAfterActionReviewOpen(true);
    };

    window.addEventListener('openProjectScheduler', handleOpenProjectScheduler);
    window.addEventListener('open-project-scheduler', handleOpenProjectScheduler);
    window.addEventListener('open-change-management', handleOpenChangeManagement);
    window.addEventListener('openMaterialsSelection', handleOpenMaterialsSelection);
    window.addEventListener('openShoppingChecklist', handleOpenShoppingChecklist);
    window.addEventListener('openOrderingWindow', handleOpenOrderingWindow);
    window.addEventListener('openProjectCustomizer', handleOpenProjectCustomizer as EventListener);
    window.addEventListener('open-project-customizer', handleOpenProjectCustomizer as EventListener);
    window.addEventListener('open-project-budgeting', handleOpenProjectBudgeting);
    window.addEventListener('open-after-action-review', handleOpenAfterActionReview as EventListener);

    return () => {
      window.removeEventListener('openProjectScheduler', handleOpenProjectScheduler);
      window.removeEventListener('open-project-scheduler', handleOpenProjectScheduler);
      window.removeEventListener('open-change-management', handleOpenChangeManagement);
      window.removeEventListener('openMaterialsSelection', handleOpenMaterialsSelection);
      window.removeEventListener('openShoppingChecklist', handleOpenShoppingChecklist);
      window.removeEventListener('openOrderingWindow', handleOpenOrderingWindow);
      window.removeEventListener('openProjectCustomizer', handleOpenProjectCustomizer);
      window.removeEventListener('open-project-customizer', handleOpenProjectCustomizer);
      window.removeEventListener('open-project-budgeting', handleOpenProjectBudgeting);
      window.removeEventListener('open-after-action-review', handleOpenAfterActionReview as EventListener);
    };
  }, [projectRuns, registerPlanningWizardToolCloseCallback]);

  
  // Get the active project data from either currentProject or currentProjectRun
  const activeProject = currentProjectRun || currentProject;
  
  // Load project spaces from database with dynamic linkage
  // CRITICAL: Always read space names directly from database - never copy/store them
  // This ensures workflow navigation automatically updates when space names change
  useEffect(() => {
    if (!currentProjectRun?.id) {
      setProjectSpaces([]);
      return;
    }
    
    const loadSpaces = async () => {
      setSpacesLoading(true);
      try {
        const { data: spacesData, error } = await (supabase as any)
          .from('project_run_spaces')
          .select('id, space_name, space_type, priority')
          .eq('project_run_id', currentProjectRun.id)
          .order('priority', { ascending: true, nullsLast: true });
        
        if (error) {
          console.error('❌ Error fetching spaces from database:', error);
          throw error;
        }
        
        // CRITICAL: Map space_name directly from database - this is dynamic linkage
        // If space_name changes in database, this will reflect it immediately
        const spaces: WorkflowProjectSpace[] = (spacesData || []).map(space => ({
          id: space.id,
          space_name: space.space_name, // Dynamic: always reads from database
          priority: space.priority,
          spaceType: space.space_type
        }));
        
        setProjectSpaces(spaces);
        
        // If no spaces exist, log a warning
        if (spaces.length === 0) {
          console.error('❌ CRITICAL: No spaces found for project run! Default "Room 1" should have been created by create_project_run_snapshot. This will prevent workflow navigation from working correctly.');
        }
      } catch (error) {
        await reportUserFacingError({
          source: 'project_workflow',
          operation: 'load_project_spaces',
          userId: user?.id,
          projectRunId: currentProjectRun.id,
          error,
          userMessage: 'Failed to load project spaces.',
          notificationTitle: 'Workflow spaces load failed',
        });
        setProjectSpaces([]);
      } finally {
        setSpacesLoading(false);
      }
    };
    
    loadSpaces();
    
    // CRITICAL: Set up Supabase realtime subscription for dynamic linkage
    // This automatically updates workflow navigation when space names change in database
    const channel = supabase
      .channel(`project-spaces-${currentProjectRun.id}`)
      .on(
        'postgres_changes',
        {
          event: '*', // Listen for INSERT, UPDATE, DELETE
          schema: 'public',
          table: 'project_run_spaces',
          filter: `project_run_id=eq.${currentProjectRun.id}`
        },
        (payload) => {
          
          // Reload spaces from database to get updated names
          // This ensures workflow navigation always shows current space names
          loadSpaces();
        }
      )
      .subscribe();
    
    // Handler for refresh events (manual triggers)
    const handleRefresh = async () => {
      // Reload spaces
      await loadSpaces();
      
      // CRITICAL: Refetch project runs to get updated schedule_optimization_method
      // This ensures organizedNavigation useMemo sees the change and rebuilds
      await refetchProjectRuns();
    };
    
    // Listen for refresh events
    window.addEventListener('project-customizer-updated', handleRefresh);
    window.addEventListener('project-scheduler-updated', handleRefresh);
    window.addEventListener('project-replanned', handleRefresh);
    window.addEventListener('space-name-updated', handleRefresh);
    
    return () => {
      // Cleanup: unsubscribe when component unmounts or project changes
      supabase.removeChannel(channel);
      window.removeEventListener('project-customizer-updated', handleRefresh);
      window.removeEventListener('project-scheduler-updated', handleRefresh);
      window.removeEventListener('project-replanned', handleRefresh);
      window.removeEventListener('space-name-updated', handleRefresh);
    };
  }, [currentProjectRun?.id]);

  // When the project run has no phases in memory (e.g. stale cache or partial load), refetch from DB
  // so the workflow navigation pane can display standard phases (Kickoff, Planning, Closing, etc.)
  const lastRefetchedPhasesRunId = React.useRef<string | null>(null);
  React.useEffect(() => {
    const run = currentProjectRun;
    if (!run?.id || !updateProjectRunsCache || !setCurrentProjectRun || !projectRuns.length) return;
    const hasPhases = run.phases != null && Array.isArray(run.phases) && run.phases.length > 0;
    if (hasPhases) {
      lastRefetchedPhasesRunId.current = null;
      return;
    }
    if (lastRefetchedPhasesRunId.current === run.id) return;
    lastRefetchedPhasesRunId.current = run.id;
    (async () => {
      try {
        const { data: row, error } = await supabase
          .from('project_runs')
          .select('phases')
          .eq('id', run.id)
          .single();
        if (error || !row?.phases) return;
        let parsed: Phase[] = [];
        try {
          parsed = typeof row.phases === 'string' ? JSON.parse(row.phases) : row.phases;
        } catch {
          return;
        }
        if (!Array.isArray(parsed) || parsed.length === 0) return;
        const hydrated = await hydrateLastChanceOnPhases(parsed);
        const updatedRun = { ...run, phases: hydrated };
        setCurrentProjectRun(updatedRun);
        updateProjectRunsCache(projectRuns.map(r => (r.id === run.id ? updatedRun : r)));
      } finally {
        lastRefetchedPhasesRunId.current = null;
      }
    })();
  }, [currentProjectRun?.id, currentProjectRun?.phases, projectRuns, setCurrentProjectRun, updateProjectRunsCache]);

  const lastHydratedLastChanceRunId = React.useRef<string | null>(null);
  React.useEffect(() => {
    const run = currentProjectRun;
    if (!run?.id || !Array.isArray(run.phases) || run.phases.length === 0) return;
    const needsHydration = (run.phases as Phase[]).some((phase) =>
      (phase.operations || []).some((op) =>
        (op.steps || []).some((step) => typeof step.lastChanceToFix !== 'boolean'),
      ),
    );
    if (!needsHydration) return;
    if (lastHydratedLastChanceRunId.current === run.id) return;
    lastHydratedLastChanceRunId.current = run.id;
    void hydrateLastChanceOnPhases(run.phases as Phase[])
      .then((hydrated) => {
        const updatedRun = { ...run, phases: hydrated };
        setCurrentProjectRun(updatedRun);
        updateProjectRunsCache?.(
          projectRuns.map((r) => (r.id === run.id ? updatedRun : r)),
        );
      })
      .catch((error) => {
        void reportUserFacingError({
          source: 'project_workflow',
          operation: 'hydrate_last_chance_to_fix',
          userId: user?.id,
          projectRunId: run.id,
          error,
          userMessage: 'Could not load last-chance checkpoints for this run.',
          notificationTitle: 'Last-chance checkpoint load failed',
        });
      });
  }, [currentProjectRun, projectRuns, setCurrentProjectRun, updateProjectRunsCache, user?.id]);
  
  // CRITICAL ARCHITECTURE:
  // - UserView ONLY displays project runs (immutable snapshots)
  // - Process Map operates on templates, not project runs
  // - Project runs are immutable snapshots - phases are copied (not linked) at creation time
  // - All phases (standard and custom) are copied into the snapshot, not dynamically linked
  
  // CRITICAL: UserView ONLY displays project runs (immutable snapshots)
  // Process Map operates on templates, not project runs
  // Project runs are immutable snapshots - they should NEVER dynamically load phases from database
  // All phases (standard and custom) are copied into the snapshot at creation time, not linked
  // Project runs: use ONLY the immutable snapshot from project_runs.phases.
  // Memoize ordering so callers (e.g. micro-decisions) do not see a new array every render.
  const workflowPhases = React.useMemo(() => {
    if (!currentProjectRun) return [];

    let parsedPhases: Phase[] = [];
    try {
      if (Array.isArray(currentProjectRun.phases)) {
        parsedPhases = currentProjectRun.phases;
      } else if (typeof currentProjectRun.phases === 'string') {
        parsedPhases = JSON.parse(currentProjectRun.phases);
      } else if (currentProjectRun.phases) {
        parsedPhases = currentProjectRun.phases as Phase[];
      }
    } catch (e) {
      console.error('❌ Error parsing project run phases:', e, currentProjectRun.phases);
      parsedPhases = [];
    }

    const raw = Array.isArray(parsedPhases) ? parsedPhases : [];
    if (raw.length === 0) {
      console.error('❌ CRITICAL ERROR: Project run has no phases!', {
        runId: currentProjectRun.id,
        runName: currentProjectRun.name,
        projectId: currentProjectRun.projectId
      });
      toast.error('Project run is missing phases. Please contact support or try creating a new project run.');
    }

    const ordered = enforceStandardPhaseOrdering(raw);
    const qualityGoal =
      parseQualityGoalColumn(currentProjectRun.initial_quality_goal) ?? DEFAULT_QUALITY_GOAL;
    const completed = Array.isArray(currentProjectRun.completedSteps)
      ? currentProjectRun.completedSteps
      : [];
    return filterPhasesForQualityGoal(ordered, qualityGoal, completed);
  }, [
    currentProjectRun?.id,
    currentProjectRun?.phases,
    currentProjectRun?.name,
    currentProjectRun?.projectId,
    currentProjectRun?.initial_quality_goal,
    currentProjectRun?.completedSteps,
  ]);

  const microRuntime = useWorkflowMicroDecisions(
    currentProjectRun?.id,
    currentProjectRun?.projectId,
    instructionLevel,
    workflowPhases,
    currentProjectRun?.customization_decisions
  );
  
  // CRITICAL: Project runs should preserve exact template phase structure
  // Template structure: Standard phases → Custom phases → Standard phases (Ordering) → Close Project
  // Navigation logic:
  // - Single-piece-flow (default): Standard phases show once, custom phases repeated per space
  // - Batch-flow: Standard phases show once, spaces nested inside custom phases
  const organizedNavigation = React.useMemo(() => {
    if (!workflowPhases || workflowPhases.length === 0) {
      return [];
    }
    
    // UserView ONLY displays project runs (immutable snapshots)
    // Use organizeWorkflowNavigation to properly structure based on flow type
    // This handles single-piece-flow vs batch-flow correctly
    const result = organizeWorkflowNavigation(workflowPhases, projectSpaces, currentProjectRun);
    
    return result;
  }, [workflowPhases, projectSpaces, currentProjectRun]);
  
  // Flatten all steps from organized navigation
  // This maintains the correct order based on flow type
  const allSteps = React.useMemo(() => {
    if (organizedNavigation.length === 0) return [];
    
    let stepIndex = 0;
    const baseSteps = organizedNavigation.flatMap(item => {
      return item.steps.map((step) => {
        // Use actual materials and tools from database - no sample data
        let materials = step.materials || [];
        let tools = step.tools || [];
        
        // Determine phase and operation names based on navigation structure
        let phaseName = (step as any).phaseName || item.name;
        let phaseId = (step as any).phaseId || item.id;
        let operationName = (step as any).operationName || 'General';
        let operationId = (step as any).operationId || '';
        
        // For space containers, preserve original phase info from step
        if (item.type === 'space-container' && item.phase) {
          phaseName = item.phase.name;
          phaseId = item.phase.id;
        } else if (item.phase) {
          phaseName = item.phase.name;
          phaseId = item.phase.id;
        }
        
        // Find the operation this step belongs to
        if (item.phase) {
          for (const operation of item.phase.operations || []) {
            if (operation.steps?.some(s => s.id === step.id)) {
              operationName = operation.name;
              operationId = operation.id;
              break;
            }
          }
        }
        
        // Ensure apps are properly parsed if they come as JSON strings
        let apps = step.apps || [];
        if (typeof apps === 'string') {
          try {
            apps = JSON.parse(apps);
          } catch (e) {
            console.error('Failed to parse apps JSON for step:', step.id, e);
            apps = [];
          }
        }
        if (!Array.isArray(apps)) {
          apps = [];
        }
        
        // Enrich apps with icon data from registry and overrides if missing
        apps = apps.map(app => {
          // Extract actionKey for lookup
          const actionKey = app.actionKey || app.id?.replace('app-', '');
          
          // Check for app override first (custom names/icons from database)
          const override = actionKey ? appOverrides.get(actionKey) : null;
          
          // Get base app from registry
          const nativeApp = actionKey ? getNativeAppById(actionKey) : null;
          
          // Build enriched app with priority: override > existing app data > native app > fallback
          return {
            ...app,
            icon: app.icon || override?.icon || nativeApp?.icon || 'Sparkles',
            appName: app.appName || override?.app_name || nativeApp?.appName || app.appName,
            description: app.description || override?.description || nativeApp?.description || app.description
          };
        });
        
        // Preserve spaceId and spaceName if they exist (from workflowNavigationUtils)
        const spaceId = (step as any).spaceId;
        const spaceName = (step as any).spaceName;
        
        return {
          ...step,
          phaseName,
          phaseId,
          operationName,
          operationId,
          materials,
          tools,
          apps, // Ensure apps are properly parsed and enriched array
          navigationType: item.type, // Track navigation type for display
          // Preserve spaceId and spaceName from step if they exist (from workflowNavigationUtils)
          // Fallback to item.spaces for space-container type
          spaceId: spaceId || (item.type === 'space-container' ? item.spaces?.[0]?.id : undefined),
          spaceName: spaceName || (item.type === 'space-container' ? item.spaces?.[0]?.space_name : undefined),
          originalIndex: stepIndex++
        };
      });
    });

    if (
      currentProjectRun &&
      !microRuntime.loading &&
      microRuntime.shouldApply
    ) {
      return baseSteps
        .filter((step) => {
          const secs = getInstructionSectionsForStep(
            step,
            microRuntime.instructionSectionsByStepId
          );
          return stepHasVisibleInstructionContent(
            secs,
            microRuntime.choices,
            microRuntime.catalog
          );
        })
        .map((step) => {
          const secs = getInstructionSectionsForStep(
            step,
            microRuntime.instructionSectionsByStepId
          );
          const vis = getVisibleInstructionSectionIds(
            secs,
            microRuntime.choices,
            microRuntime.catalog
          );
          return {
            ...step,
            tools: filterToolsByVisibleSections(step.tools || [], vis),
            materials: filterMaterialsByVisibleSections(step.materials || [], vis),
          };
        });
    }

    return baseSteps;
  }, [organizedNavigation, appOverrides, currentProjectRun, microRuntime]);

  const openWorkflowVideosGallery = useCallback(async () => {
    if (allSteps.length === 0) {
      toast.error('No workflow steps to scan for videos.');
      return;
    }
    setWorkflowVideosOpen(true);
    setWorkflowVideosLoading(true);
    try {
      const options =
        currentProjectRun?.id != null
          ? ({ mode: 'run' as const, projectRunId: currentProjectRun.id })
          : ({ mode: 'template' as const });
      const items = await loadAllWorkflowVideos(
        allSteps.map((s) => ({
          id: s.id,
          step: s.step,
          phaseName: s.phaseName,
          operationName: s.operationName,
          contentSections: s.contentSections,
          content: s.content,
        })),
        options
      );
      setWorkflowVideosItems(items);
    } catch (err) {
      console.error(err);
      toast.error('Could not load project videos');
      setWorkflowVideosItems([]);
    } finally {
      setWorkflowVideosLoading(false);
    }
  }, [allSteps, currentProjectRun?.id]);

  const [workflowVideosAvailability, setWorkflowVideosAvailability] = useState<{
    key: string;
    available: boolean;
  } | null>(null);
  const workflowVideosStepKey = useMemo(
    () => [...new Set(allSteps.map((s) => s.id))].join(','),
    [allSteps]
  );
  const workflowVideosKey = `${currentProjectRun?.id ?? 'template'}:${workflowVideosStepKey}`;
  const workflowVideosStepsRef = useRef(allSteps);
  workflowVideosStepsRef.current = allSteps;
  const workflowVideosRunId = currentProjectRun?.id;

  useEffect(() => {
    if (!isKickoffComplete || !workflowVideosStepKey) return;
    let cancelled = false;
    const options =
      workflowVideosRunId != null
        ? ({ mode: 'run' as const, projectRunId: workflowVideosRunId })
        : ({ mode: 'template' as const });
    loadAllWorkflowVideos(
      workflowVideosStepsRef.current.map((s) => ({
        id: s.id,
        step: s.step,
        phaseName: s.phaseName,
        operationName: s.operationName,
        contentSections: s.contentSections,
        content: s.content,
      })),
      options
    )
      .then((items) => {
        if (!cancelled) {
          setWorkflowVideosAvailability({ key: workflowVideosKey, available: items.length > 0 });
        }
      })
      .catch((err) => {
        console.error('Could not check project videos', err);
        if (!cancelled) {
          setWorkflowVideosAvailability({ key: workflowVideosKey, available: false });
          toast.error('Could not load project videos');
        }
      });
    return () => {
      cancelled = true;
    };
  }, [isKickoffComplete, workflowVideosStepKey, workflowVideosKey, workflowVideosRunId]);

  const hasWorkflowVideos =
    workflowVideosAvailability?.key === workflowVideosKey && workflowVideosAvailability.available;

  const persistedCompletedStepsSignature = useMemo(() => {
    const arr = currentProjectRun?.completedSteps;
    if (!Array.isArray(arr)) return '';
    return [...arr].sort().join(',');
  }, [currentProjectRun?.completedSteps]);

  /** When steps are marked complete in the DB (kickoff, Planning Studio, etc.), mirror required outputs as checked in the main workflow UI. */
  useEffect(() => {
    if (!currentProjectRun?.id || allSteps.length === 0) return;
    const completedArr = currentProjectRun.completedSteps;
    if (!Array.isArray(completedArr) || completedArr.length === 0) return;

    setCheckedOutputs((prev) => {
      const next = { ...prev };
      let changed = false;
      for (const step of allSteps) {
        const spaceId = (step as { spaceId?: string | null }).spaceId ?? null;
        if (!isStepCompleted(completedArr, step.id, spaceId)) continue;
        const outputs = step.outputs || [];
        if (outputs.length === 0) continue;
        const existing = new Set(next[step.id] || []);
        const beforeSize = existing.size;
        for (const o of outputs) {
          existing.add(o.id);
        }
        if (existing.size !== beforeSize) {
          next[step.id] = existing;
          changed = true;
        }
      }
      return changed ? next : prev;
    });
  }, [currentProjectRun?.id, persistedCompletedStepsSignature, allSteps]);
  
  // CRITICAL DEBUG: Log what's actually in the data - simplified output
  const firstPhase = workflowPhases?.[0];
  const firstOperation = firstPhase?.operations?.[0];
  const firstStep = firstOperation?.steps?.[0];
  
  const operationsLength = Array.isArray(firstPhase?.operations) ? firstPhase.operations.length : (firstPhase?.operations ? 1 : 0);
  const stepsLength = Array.isArray(firstOperation?.steps) ? firstOperation.steps.length : (firstOperation?.steps ? 1 : 0);
  
  
  // CRITICAL FIX: Use ref instead of state to avoid race conditions
  const isCompletingStepRef = useRef(false);
  
  // Initialize completed steps from project run data ONLY on project change
  // CRITICAL: Do NOT sync on completedSteps changes to prevent infinite loop
  useEffect(() => {
    // Don't overwrite local state while completing a step
    if (isCompletingStepRef.current) {
      return;
    }
    
    if (currentProjectRun?.completedSteps && Array.isArray(currentProjectRun.completedSteps)) {
      // Only update if the data is actually different to avoid unnecessary re-renders
      const currentCompleted = Array.from(completedSteps).sort().join(',');
      const dbCompleted = [...currentProjectRun.completedSteps].sort().join(',');
      
      if (currentCompleted !== dbCompleted) {
        const newCompletedSteps = new Set(currentProjectRun.completedSteps);
        setCompletedSteps(newCompletedSteps);
      }
    } else if (currentProjectRun && completedSteps.size > 0) {
      // Clear completed steps if project run has no completed steps
      setCompletedSteps(new Set());
    }
  }, [currentProjectRun?.id]); // CRITICAL FIX: Only depend on project ID, not completedSteps
  
  // Navigate to first incomplete step when workflow opens - ENHANCED DEBUG VERSION
  useEffect(() => {
    if (viewMode === 'workflow' && allSteps.length > 0 && isKickoffComplete) {
      const firstIncompleteIndex = allSteps.findIndex(step => 
        !isStepCompleted(completedSteps, step.id, (step as any).spaceId)
      );
      
      // CRITICAL FIX: Don't auto-navigate if user manually selected a step
      // Only auto-navigate on initial load or when no specific step is selected
      const shouldAutoNavigate = firstIncompleteIndex !== -1 && (
        currentStepIndex === 0 || // Initial load
        allSteps[currentStepIndex] && isStepCompleted(
          completedSteps, 
          allSteps[currentStepIndex].id, 
          (allSteps[currentStepIndex] as any).spaceId
        ) // Current step is completed
      );
      
      if (shouldAutoNavigate) {
        setCurrentStepIndex(firstIncompleteIndex);
        scrollWorkflowMainToTop();
      }
    }
  }, [viewMode, allSteps.length, isKickoffComplete, completedSteps, scrollWorkflowMainToTop]);

  // Load project run if projectRunId is provided
  useEffect(() => {
    // Project Dashboard / force-listing: never restore a project from a stale
    // location.state.projectRunId that has not cleared yet after navigate().
    if (forceListingMode) {
      if (currentProjectRun) {
        setCurrentProjectRun(null);
      }
      setViewMode((prev) => (prev === 'listing' ? prev : 'listing'));
      return;
    }

    // If location has no projectRunId yet, do NOT clear currentProjectRun.
    // Navigation sets the run in context first, then updates location.state — clearing
    // here races that order and thrash-opens kickoff (max update depth via micro-decisions).
    // Dashboard / delete flows clear the run explicitly via setCurrentProjectRun(null).
    if (!projectRunId) {
      if (!currentProjectRun) {
        setViewMode((prev) => (prev === 'listing' ? prev : 'listing'));
      }
      return;
    }

    // CRITICAL: If projectRunId is provided, we MUST load it regardless of current viewMode
    // This ensures new projects from ProjectCatalog open to kickoff even if we're in listing mode
    {
      const projectRun = safeProjectRuns.find(run => run.id === projectRunId);

      // Never treat "not in projectRuns yet" as deleted: refetch resolves before React
      // re-renders context (e.g. after create_project_run_snapshot), so the new id can be
      // missing briefly even though it exists. Always load via DB when absent from the list.
      if (projectRun) {
        // Don't auto-open cancelled or Not a fit runs from a stale projectRunId
        if (projectRun.status === 'cancelled' || projectRun.status === 'not-a-fit') {
          return;
        }
        // Avoid rewriting context with a new object identity on every projectRuns refresh
        if (currentProjectRun?.id !== projectRun.id) {
          setCurrentProjectRun(projectRun);
        }
        setViewMode((prev) => (prev === 'workflow' ? prev : 'workflow'));
      } else {
        // Project run not in array yet - fetch directly from database
        const fetchProjectRun = async () => {
          try {
            const { data: freshRun, error } = await supabase
              .from('project_runs')
              .select('*')
              .eq('id', projectRunId)
              .single();
            
            if (error) {
              await reportUserFacingError({
                source: 'project_workflow',
                operation: 'load_project_run_from_database',
                userId: user?.id,
                projectRunId: projectRunId,
                error,
                userMessage: 'Failed to open project run.',
                notificationTitle: 'Workflow project load failed',
              });
              // If project run doesn't exist (was deleted), clear it and go to listing
              if (error.code === 'PGRST116' || error.message?.includes('0 rows')) {
                setCurrentProjectRun(null);
                setViewMode('listing');
                (onProjectSelected as any)?.('listing');
                navigate('/', {
                  replace: true,
                  state: isMobile ? { view: 'user', mobileView: 'projects' } : { view: 'user' },
                });
              }
              return;
            }
            
            if (!freshRun) {
              console.error('❌ Project run not found in database:', projectRunId);
              setCurrentProjectRun(null);
              setViewMode('listing');
              (onProjectSelected as any)?.('listing');
              navigate('/', {
                replace: true,
                state: isMobile ? { view: 'user', mobileView: 'projects' } : { view: 'user' },
              });
              return;
            }
            
            // Transform database data to ProjectRun format (same as ProjectDataContext)
            let parsedPhases: any[] = [];
            if (freshRun.phases) {
              if (Array.isArray(freshRun.phases)) {
                parsedPhases = freshRun.phases;
              } else if (typeof freshRun.phases === 'string') {
                try {
                  parsedPhases = JSON.parse(freshRun.phases);
                } catch (e) {
                  console.error('❌ Error parsing phases JSON:', e);
                }
              }
            }
            
            let parsedCompletedSteps: string[] = [];
            if (freshRun.completed_steps) {
              if (Array.isArray(freshRun.completed_steps)) {
                parsedCompletedSteps = freshRun.completed_steps as any;
              } else if (typeof freshRun.completed_steps === 'string') {
                try {
                  parsedCompletedSteps = JSON.parse(freshRun.completed_steps);
                } catch (e) {
                  console.error('❌ Error parsing completed_steps JSON:', e);
                }
              }
            }
            
            let customizationDecisions: any = null;
            if (freshRun.customization_decisions) {
              try {
                customizationDecisions = typeof freshRun.customization_decisions === 'string'
                  ? JSON.parse(freshRun.customization_decisions)
                  : freshRun.customization_decisions;
              } catch (e) {
                console.error('Failed to parse customization_decisions JSON:', e);
              }
            }
            
            const transformedRun: ProjectRun = {
              id: freshRun.id,
              projectId: freshRun.project_id,
              name: freshRun.name,
              description: freshRun.description || '',
              projectChallenges: freshRun.project_challenges,
              isManualEntry: freshRun.is_manual_entry || false,
              createdAt: new Date(freshRun.created_at),
              updatedAt: new Date(freshRun.updated_at),
              startDate: new Date(freshRun.start_date),
              planEndDate: new Date(freshRun.plan_end_date),
              endDate: freshRun.end_date ? new Date(freshRun.end_date) : undefined,
              status: freshRun.status as ProjectRun['status'],
              projectLeader: freshRun.project_leader,
              accountabilityPartner: freshRun.accountability_partner,
              customProjectName: freshRun.custom_project_name,
              home_id: freshRun.home_id,
              currentPhaseId: freshRun.current_phase_id,
              currentOperationId: freshRun.current_operation_id,
              currentStepId: freshRun.current_step_id,
              completedSteps: Array.isArray(parsedCompletedSteps) ? parsedCompletedSteps : [],
              progress: freshRun.progress,
              phases: Array.isArray(parsedPhases) ? parsedPhases : [],
              category: freshRun.category as any,
              effortLevel: freshRun.effort_level as Project['effortLevel'],
              skillLevel: freshRun.skill_level as Project['skillLevel'],
              estimatedTime: freshRun.estimated_time,
              scalingUnit: freshRun.scaling_unit as Project['scalingUnit'],
              customization_decisions: customizationDecisions,
              instruction_level_preference: (freshRun.instruction_level_preference as 'beginner' | 'intermediate' | 'advanced') || 'intermediate',
              initial_budget: freshRun.initial_budget,
              initial_timeline: freshRun.initial_timeline,
              initial_sizing: freshRun.initial_sizing as any,
              initial_quality_goal: freshRun.initial_quality_goal as any,
              progress_reporting_style: freshRun.progress_reporting_style
                ? (freshRun.progress_reporting_style as 'linear' | 'exponential' | 'time-based')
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
            
            if (transformedRun.status === 'cancelled' || transformedRun.status === 'not-a-fit') {
              return;
            }

            if (currentProjectRunForInstructionRef.current?.id !== transformedRun.id) {
              setCurrentProjectRun(transformedRun);
            }
            setViewMode((prev) => (prev === 'workflow' ? prev : 'workflow'));
          } catch (error) {
            await reportUserFacingError({
              source: 'project_workflow',
              operation: 'transform_project_run_for_workflow',
              userId: user?.id,
              projectRunId: projectRunId,
              error,
              userMessage: 'Failed to open project run.',
              notificationTitle: 'Workflow project open failed',
            });
          }
        };
        
        fetchProjectRun();
      }
      
      if (currentProjectRun && currentProjectRun.id === projectRunId) {
        // Project run is already loaded - ensure viewMode is 'workflow'
        // This handles the case where project run was loaded but viewMode wasn't set correctly
        setViewMode((prev) => {
          if (prev === 'listing') {
            onProjectSelected?.();
            return 'workflow';
          }
          return prev;
        });
      }
    }
  }, [
    forceListingMode,
    projectRunId,
    projectRuns,
    setCurrentProjectRun,
    onProjectSelected,
    currentProjectRun?.id,
    navigate,
    isMobile,
    user?.id,
  ]);

  // SIMPLIFIED VIEW MODE LOGIC - Single effect to prevent race conditions
  useEffect(() => {
    // View mode logic
    // CRITICAL FIX: Don't open cancelled / Not a fit projects - clear them completely
    // (Not a fit is reopened explicitly from the Project Dashboard via Restart.)
    if (
      currentProjectRun &&
      (currentProjectRun.status === 'cancelled' || currentProjectRun.status === 'not-a-fit')
    ) {
      setCurrentProjectRun(null);
      setViewMode('listing');
      return;
    }

    // CRITICAL FIX: ALWAYS respect forceListingMode - Project Dashboard must show listing.
    // Do not require !projectRunId: navigate() clears it on the next render, and a stale
    // id would otherwise reopen the last project and clear forceListingMode via onProjectSelected.
    if (forceListingMode) {
      if (viewMode !== 'listing') {
        setViewMode('listing');
      }
      return;
    }
    
    // CRITICAL: If projectRunId is provided, prioritize opening the project directly
    // This ensures project selection from dropdown opens the project, not listing
    if (projectRunId && !currentProjectRun) {
      // Don't set viewMode yet - wait for project run to load in the other useEffect
      return;
    }

    // Only auto-open project workflow if not in listing mode and not showing profile
    if (currentProjectRun && !showProfile) {
      // CRITICAL: For new project runs (kickoff incomplete), we MUST be in 'workflow' mode
      // so that the kickoff component can render (it only renders when viewMode === 'workflow')
      if (isKickoffComplete) {
        if (viewMode !== 'workflow') {
          setViewMode('workflow');
          onProjectSelected?.();
        }
      } else {
        // CRITICAL: Kickoff component only renders when viewMode === 'workflow'
        // So we must ensure viewMode is 'workflow' for incomplete kickoff
        if (viewMode !== 'workflow') {
          setViewMode('workflow');
        }
      }
      return;
    }

    // Determine new view mode based on priority
    let newViewMode: 'listing' | 'workflow' = viewMode;

    // CRITICAL: If projectRunId is provided (project selected from dropdown or catalog), prioritize opening to workflow
    // This ensures direct project opening, not going to listing mode
    if (projectRunId && currentProjectRun) {
      newViewMode = 'workflow';
    } else if (showProfile || forceListingMode) {
      newViewMode = 'listing';
    } else if (resetToListing && !currentProjectRun) {
      newViewMode = 'listing';
      setShowProfileManager(false);
    }

    // Only update if view mode actually changed
    if (newViewMode !== viewMode) {
      setViewMode(newViewMode);
    }
    
  }, [resetToListing, forceListingMode, showProfile, currentProjectRun, projectRunId, viewMode, onProjectSelected]);
  
  const currentStep = allSteps[currentStepIndex];

  /** Applied risk per step for this run, so priority shows at the moment of work. */
  const { byStepId: stepRiskByStepId } = useRunStepRisk(currentProjectRun?.id);
  const currentStepRisk = currentStep?.id ? stepRiskByStepId.get(currentStep.id) : undefined;

  useEffect(() => {
    if (!currentProjectRun || !currentStep) {
      setStepPhotoCountForCompletion(null);
      return;
    }
    let cancelled = false;
    void (async () => {
      const { count, error } = await supabase
        .from('project_run_photos')
        .select('id', { count: 'exact' })
        .eq('project_run_id', currentProjectRun.id)
        .eq('step_title', currentStep.step);
      if (!cancelled) {
        if (error) {
          await reportUserFacingError({
            source: 'project_workflow',
            operation: 'load_step_photo_count',
            userId: user?.id,
            projectRunId: currentProjectRun.id,
            stepId: currentStep.id,
            error,
            userMessage: 'Failed to verify step photos.',
            notificationTitle: 'Workflow step photo count failed',
          });
          return;
        }
        if (count === null) {
          await reportUserFacingError({
            source: 'project_workflow',
            operation: 'load_step_photo_count',
            userId: user?.id,
            projectRunId: currentProjectRun.id,
            stepId: currentStep.id,
            error: new Error('Missing step photo count for completion check'),
            userMessage: 'Failed to verify step photos.',
            notificationTitle: 'Workflow step photo count missing',
          });
          return;
        }
        setStepPhotoCountForCompletion(count);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [currentProjectRun?.id, currentStep?.id, stepPhotosRefreshNonce]);
  
  // Function to refresh estimated finish date
  const refreshEstimatedFinishDate = React.useCallback(async (forceRefresh: boolean = false) => {
    if (!currentProjectRun || !workflowPhases || workflowPhases.length === 0) {
      setEstimatedFinishDate(null);
      return;
    }
    
    // Check if refresh is needed
    if (!forceRefresh && !shouldRefreshEstimatedFinishDate(lastFinishDateRefresh)) {
      return;
    }
    
    setEstimatedFinishDateLoading(true);
    try {
      // Get schedule_events from project run
      const scheduleEvents = currentProjectRun.schedule_events as any;
      
      // Check if project has been scheduled (has events in schedule_events from Project Scheduler)
      // A project is scheduled if "Generate schedule" has been created and applied in the project scheduler app
      const hasSchedule = scheduleEvents?.events && 
                         Array.isArray(scheduleEvents.events) && 
                         scheduleEvents.events.length > 0;
      
      if (!hasSchedule) {
        // Project hasn't been scheduled yet - show N/A for Est. Finish
        setEstimatedFinishDate(null);
        setLastFinishDateRefresh(new Date());
        return;
      }
      
      // Project has been scheduled - extract finish date from saved schedule events
      // Use only the dates from the saved schedule, don't recalculate
      if (scheduleEvents.events && scheduleEvents.events.length > 0) {
        // Find the latest event end date
        // Events have date field (YYYY-MM-DD) and duration (in minutes)
        const latestEndDate = finishDateFromScheduleEventsBlob(scheduleEvents);
        if (latestEndDate) {
          setEstimatedFinishDate(latestEndDate);
          setLastFinishDateRefresh(new Date());
          return;
        }
      }
      
      // If we can't extract a date from events, show N/A
      setEstimatedFinishDate(null);
      setLastFinishDateRefresh(new Date());
    } catch (error) {
      console.error('Error calculating estimated finish date:', error);
      setEstimatedFinishDate(null);
    } finally {
      setEstimatedFinishDateLoading(false);
    }
  }, [currentProjectRun, workflowPhases, completedSteps, lastFinishDateRefresh]);
  
  // Function to check and auto-regenerate schedule if needed
  const checkAndRegenerateSchedule = React.useCallback(async () => {
    if (!currentProjectRun || !currentProject || !workflowPhases || workflowPhases.length === 0 || !isKickoffComplete) {
      return;
    }
    
    // Check if schedule needs regeneration (older than 1 day)
    if (shouldRegenerateSchedule(currentProjectRun)) {
      
      // Get completed steps from project run (ensure we have latest data)
      const completedStepsFromRun = new Set<string>(
        Array.isArray(currentProjectRun.completedSteps) 
          ? currentProjectRun.completedSteps 
          : []
      );
      
      const success = await autoRegenerateSchedule(
        currentProjectRun,
        currentProject,
        workflowPhases,
        completedStepsFromRun
      );
      
      if (success) {
        // Reload project run to get updated schedule
        const { data: updatedRun, error } = await supabase
          .from('project_runs')
          .select('*')
          .eq('id', currentProjectRun.id)
          .single();
        
        if (!error && updatedRun) {
          const transformed = projectRunFromSupabaseRow(
            updatedRun as unknown as Record<string, unknown>
          );
          if (transformed) {
            setCurrentProjectRun(transformed);
            refreshEstimatedFinishDate(true);
          }
        }
      }
    }
  }, [currentProjectRun, currentProject, workflowPhases, isKickoffComplete, setCurrentProjectRun, refreshEstimatedFinishDate]);

  const handlePlanningWizardFullyComplete = React.useCallback(
    async (tools: PlanningToolId[]): Promise<string[]> => {
      if (!currentProjectRun) return [];
      const phases = Array.isArray(currentProjectRun.phases) ? (currentProjectRun.phases as Phase[]) : [];
      const { stepIds, outputEntries } = collectPlanningWizardWorkflowCompletion(phases, tools);
      const planningCompletedAt = new Date();
      const planningPhase = phases.find((phase) => phase?.id === 'planning-phase');
      const orderingPhase = phases.find((phase) => phase?.id === 'ordering-phase');
      const hasPlanningRating = (currentProjectRun.phase_ratings || []).some(
        (rating) => rating.phaseId === planningPhase?.id
      );
      const planningRating =
        planningPhase && !hasPlanningRating
          ? {
              phaseId: planningPhase.id,
              phaseName: planningPhase.name,
              rating: 5,
              timestamp: planningCompletedAt.toISOString(),
            }
          : null;
      const updatedPhaseRatings = planningRating
        ? [...(currentProjectRun.phase_ratings || []), planningRating]
        : currentProjectRun.phase_ratings;
      const existingCompleted = [...(currentProjectRun.completedSteps || [])];

      if (stepIds.length === 0) {
        await updateProjectRun({
          ...currentProjectRun,
          phase_ratings: updatedPhaseRatings,
          currentPhaseId: orderingPhase?.id ?? currentProjectRun.currentPhaseId,
          planningCompletedAt,
          updatedAt: new Date(),
        });
        return existingCompleted;
      }

      const uniqueCompleted = [...new Set([...existingCompleted, ...stepIds])];

      setCheckedOutputs((prev) => {
        const next = { ...prev };
        for (const { stepId, outputIds } of outputEntries) {
          next[stepId] = new Set([...(next[stepId] || []), ...outputIds]);
        }
        return next;
      });

      setCompletedSteps(new Set(uniqueCompleted));

      const tempRun = { ...currentProjectRun, completedSteps: uniqueCompleted };
      let calculatedProgress = 0;
      try {
        calculatedProgress = calculateProjectProgress(tempRun);
      } catch {
        void reportUserFacingError({
          source: 'project_workflow',
          operation: 'complete_planning_wizard_progress_calculation',
          userId: user?.id,
          projectRunId: currentProjectRun.id,
          error: new Error('Progress reporting style is missing for this project run'),
          userMessage: 'Project progress settings are missing for this run.',
          notificationTitle: 'Planning completion progress calculation failed',
        });
        return uniqueCompleted;
      }
      const newStatus = calculatedProgress >= 100 ? 'complete' : currentProjectRun.status;
      if (planningPhase) {
        setCompletedPhase(planningPhase);
        setCurrentCompletedPhaseName(planningPhase.name);
      }

      await updateProjectRun({
        ...currentProjectRun,
        completedSteps: uniqueCompleted,
        progress: Math.round(calculatedProgress),
        status: newStatus,
        phase_ratings: updatedPhaseRatings,
        currentPhaseId: orderingPhase?.id ?? currentProjectRun.currentPhaseId,
        planningCompletedAt,
        updatedAt: new Date(),
      });
      return uniqueCompleted;
    },
    [currentProjectRun, updateProjectRun, user?.id]
  );

  const openWorkflowAtFirstIncompleteStep = React.useCallback(
    (completedList: string[]) => {
      const completedSet = new Set(completedList);
      const firstIncompleteIndex = allSteps.findIndex(
        (step) => !isStepCompleted(completedSet, step.id, (step as any).spaceId)
      );
      setWorkflowMainView('steps');
      if (firstIncompleteIndex >= 0) {
        setCurrentStepIndex(firstIncompleteIndex);
      }
      scrollWorkflowMainToTop();
    },
    [allSteps, scrollWorkflowMainToTop]
  );

  const firstIncompleteWorkflowStep = React.useMemo(() => {
    return (
      allSteps.find(
        (step) => !isStepCompleted(completedSteps, step.id, (step as any).spaceId)
      ) ?? null
    );
  }, [allSteps, completedSteps]);
  
  // Check and regenerate schedule on project open
  useEffect(() => {
    if (viewMode === 'workflow' && currentProjectRun && workflowPhases.length > 0 && isKickoffComplete) {
      // Check if schedule needs regeneration
      checkAndRegenerateSchedule();
      // Also refresh estimated finish date
      refreshEstimatedFinishDate(false);
    }
  }, [viewMode, currentProjectRun?.id, workflowPhases.length, isKickoffComplete, checkAndRegenerateSchedule, refreshEstimatedFinishDate]);
  
  // Set up daily check for schedule regeneration (check every hour)
  useEffect(() => {
    if (!currentProjectRun || !isKickoffComplete) return;
    
    const interval = setInterval(() => {
      checkAndRegenerateSchedule();
    }, 60 * 60 * 1000); // Check every hour
    
    return () => clearInterval(interval);
  }, [currentProjectRun?.id, isKickoffComplete, checkAndRegenerateSchedule]);
  
  // CRITICAL FIX: Calculate progress from actual workflow steps using unified utility
  // This ensures consistent progress calculation everywhere
  // Use progress reporting style from project run (defaults to 'linear')
  const { total: totalSteps, completed: completedStepsCount } = currentProjectRun 
    ? getWorkflowStepsCount(currentProjectRun) 
    : { total: 0, completed: 0 };
  const progress = (() => {
    if (!currentProjectRun) return 0;
    try {
      return calculateProjectProgress(currentProjectRun);
    } catch (error) {
      void reportUserFacingError({
        source: 'project_workflow',
        operation: 'calculate_project_progress',
        userId: user?.id,
        projectRunId: currentProjectRun.id,
        error,
        userMessage: 'Project progress settings are missing for this run.',
        notificationTitle: 'Workflow progress calculation failed',
      });
      return 0;
    }
  })();

  const qualityControlAppTitle = useMemo(() => {
    const override = appOverrides.get('quality-check');
    return override?.app_name ?? NATIVE_APPS['quality-check'].appName;
  }, [appOverrides]);
  
  // Progress calculation
  
  
  // CRITICAL: Update database progress to match calculated progress
  // Remove the automatic progress update - it causes infinite loops
  // Progress will be updated only when steps are completed in handleStepComplete
  const handleNext = () => {
    if (currentStepIndex < allSteps.length - 1) {
      setCurrentStepIndex(currentStepIndex + 1);
    }
  };
  const handlePrevious = () => {
    if (currentStepIndex > 0) {
      setCurrentStepIndex(currentStepIndex - 1);
    }
  };

  // Navigate to specific step by ID
  const navigateToStep = (stepId: string) => {
    const stepIndex = allSteps.findIndex(step => step.id === stepId);
    if (stepIndex !== -1) {
      setCurrentStepIndex(stepIndex);
      scrollWorkflowMainToTop();
      return true;
    } else {
      console.error(`❌ Step not found: ${stepId}`);
      return false;
    }
  };

  const navigateToStepInstance = (stepId: string, spaceId?: string | null) => {
    const stepIndex = allSteps.findIndex(step => {
      if (step.id !== stepId) return false;
      if (!spaceId) return true;
      return (step as any).spaceId === spaceId;
    });

    if (stepIndex !== -1) {
      setCurrentStepIndex(stepIndex);
      scrollWorkflowMainToTop();
      return true;
    }

    console.error(`❌ Step instance not found: ${stepId}${spaceId ? ` (space: ${spaceId})` : ''}`);
    return false;
  };

  const handleProjectNameClick = () => {
    setWorkflowMainView('overview');
    scrollWorkflowMainToTop();
  };

  const workflowTemplateProject =
    currentProject || projects.find(project => project.id === currentProjectRun?.projectId) || null;

  const startUserProjectRuntime = React.useCallback(async (stepId: string, stepKey: string) => {
    if (!currentProjectRun?.id) return;
    const now = new Date().toISOString();
    const { data: existing, error: readError } = await supabase
      .from('user_projects_runtime')
      .select('id, started_at')
      .eq('project_run_id', currentProjectRun.id)
      .eq('step_id', stepKey)
      .maybeSingle();
    if (readError) {
      console.error('Failed reading user_projects_runtime row:', readError);
      return;
    }
    if (!existing) {
      const { error: insertError } = await supabase.from('user_projects_runtime').insert({
        project_run_id: currentProjectRun.id,
        step_id: stepKey,
        canonical_step_id: stepId,
        started_at: now,
      });
      if (insertError) console.error('Failed inserting user_projects_runtime row:', insertError);
      return;
    }
    if (existing.started_at) return;
    const { error: updateError } = await supabase
      .from('user_projects_runtime')
      .update({ started_at: now, updated_at: now })
      .eq('id', existing.id);
    if (updateError) console.error('Failed updating user_projects_runtime start time:', updateError);
  }, [currentProjectRun?.id]);

  const endUserProjectRuntime = React.useCallback(async (stepId: string, stepKey: string) => {
    if (!currentProjectRun?.id) return;
    const now = new Date().toISOString();
    const { data: existing, error: readError } = await supabase
      .from('user_projects_runtime')
      .select('id, started_at')
      .eq('project_run_id', currentProjectRun.id)
      .eq('step_id', stepKey)
      .maybeSingle();
    if (readError) {
      console.error('Failed reading user_projects_runtime row for end time:', readError);
      return;
    }
    if (!existing) {
      const { error: insertError } = await supabase.from('user_projects_runtime').insert({
        project_run_id: currentProjectRun.id,
        step_id: stepKey,
        canonical_step_id: stepId,
        ended_at: now,
      });
      if (insertError) console.error('Failed inserting user_projects_runtime end row:', insertError);
      return;
    }
    const { error: updateError } = await supabase
      .from('user_projects_runtime')
      .update({ ended_at: now, updated_at: now })
      .eq('id', existing.id);
    if (updateError) console.error('Failed updating user_projects_runtime end time:', updateError);

    if (existing.started_at) {
      const { recordStepActualFromRuntime } = await import('@/utils/executionLearning');
      void recordStepActualFromRuntime({
        projectRun: currentProjectRun,
        project: currentProject ?? null,
        stepId,
        canonicalStepId: stepId,
        startedAt: existing.started_at,
        endedAt: now,
      });
    }
  }, [currentProjectRun, currentProject]);

  // Track step start time when user keeps a step open for 15 seconds
  useEffect(() => {
    if (stepRuntimeStartTimerRef.current) {
      clearTimeout(stepRuntimeStartTimerRef.current);
      stepRuntimeStartTimerRef.current = null;
    }
    pendingRuntimeStepKeyRef.current = null;
    if (workflowMainView !== 'steps' || !currentStep || !currentProjectRun) return;
    const stepKey = getStepCompletionKey(currentStep.id, (currentStep as any).spaceId);
    pendingRuntimeStepKeyRef.current = stepKey;
    stepRuntimeStartTimerRef.current = setTimeout(() => {
      if (pendingRuntimeStepKeyRef.current !== stepKey) return;
      void startUserProjectRuntime(currentStep.id, stepKey);
    }, 15000);
    return () => {
      if (stepRuntimeStartTimerRef.current) {
        clearTimeout(stepRuntimeStartTimerRef.current);
        stepRuntimeStartTimerRef.current = null;
      }
    };
  }, [workflowMainView, currentStep?.id, (currentStep as any)?.spaceId, currentProjectRun?.id, startUserProjectRuntime]); // Track when step or project changes
  // Helper functions for check-off functionality
  const toggleMaterialCheck = (stepId: string, materialId: string) => {
    setCheckedMaterials(prev => {
      const stepMaterials = prev[stepId] || new Set();
      const newSet = new Set(stepMaterials);
      if (newSet.has(materialId)) {
        newSet.delete(materialId);
      } else {
        newSet.add(materialId);
      }
      return { ...prev, [stepId]: newSet };
    });
  };

  const toggleToolCheck = (stepId: string, toolId: string) => {
    setCheckedTools(prev => {
      const stepTools = prev[stepId] || new Set();
      const newSet = new Set(stepTools);
      if (newSet.has(toolId)) {
        newSet.delete(toolId);
      } else {
        newSet.add(toolId);
      }
      return { ...prev, [stepId]: newSet };
    });
  };

  const toggleOutputCheck = (stepId: string, outputId: string) => {
    setCheckedOutputs(prev => {
      const stepOutputs = prev[stepId] || new Set();
      const newSet = new Set(stepOutputs);
      if (newSet.has(outputId)) {
        newSet.delete(outputId);
      } else {
        newSet.add(outputId);
      }
      return { ...prev, [stepId]: newSet };
    });
  };

  // Time tracking functions
  const startTimeTracking = async (type: 'phase' | 'operation' | 'step', id: string) => {
    if (!currentProjectRun) return;
    
    const now = new Date().toISOString();
    const timeTracking = currentProjectRun.time_tracking || {};
    
    const updatedTimeTracking = {
      ...timeTracking,
      [type + 's']: {
        ...timeTracking[type + 's' as keyof typeof timeTracking],
        [id]: {
          ...timeTracking[type + 's' as keyof typeof timeTracking]?.[id],
          startTime: now
        }
      }
    };
    
    await updateProjectRun({
      ...currentProjectRun,
      time_tracking: updatedTimeTracking,
      updatedAt: new Date()
    });
  };

  const endTimeTracking = async (type: 'phase' | 'operation' | 'step', id: string) => {
    if (!currentProjectRun) return;
    
    const now = new Date().toISOString();
    const timeTracking = currentProjectRun.time_tracking || {};
    const currentEntry = timeTracking[type + 's' as keyof typeof timeTracking]?.[id];
    
    if (!currentEntry?.startTime) return;
    
    const startTime = new Date(currentEntry.startTime);
    const endTime = new Date(now);
    const totalTime = Math.round((endTime.getTime() - startTime.getTime()) / (1000 * 60)); // in minutes
    
    const updatedTimeTracking = {
      ...timeTracking,
      [type + 's']: {
        ...timeTracking[type + 's' as keyof typeof timeTracking],
        [id]: {
          ...currentEntry,
          endTime: now,
          totalTime
        }
      }
    };
    
    await updateProjectRun({
      ...currentProjectRun,
      time_tracking: updatedTimeTracking,
      updatedAt: new Date()
    });
  };

  // Required outputs + optional photo rule for step completion (per project QC settings)
  const areAllOutputsCompleted = (step: typeof currentStep) => {
    if (!step) return true;
    if (bypassedGateStepIds.has(step.id)) return true;
    const qc = mergeQualityControlSettings(currentProjectRun?.quality_control_settings);
    const outputs = step.outputs || [];
    const required = outputs.filter((o) => isOutputInQualityScope(o, qc.require_all_outputs));
    if (required.length > 0) {
      const stepOutputs = checkedOutputs[step.id] || new Set();
      if (!required.every((output) => stepOutputs.has(output.id))) {
        return false;
      }
    }
    const photosRequired = stepRequiresPhotoForQc({
      requirePhotosPerStep: qc.require_photos_per_step,
      requirePhotosOnStandardPhases,
      phaseIsStandard: getCurrentPhase()?.isStandard === true,
    });
    if (
      photosRequired &&
      currentProjectRun &&
      currentStep &&
      step.id === currentStep.id &&
      (stepPhotoCountForCompletion ?? 0) < 1
    ) {
      return false;
    }
    return true;
  };

  const handleConfirmGateBypass = async () => {
    if (!currentStep || !currentProjectRun) return;
    setGateBypassSaving(true);
    try {
      await recordGuaranteeEvent(currentProjectRun.id, 'gate_bypassed', currentStep.id, currentStep.step);
      setBypassedGateStepIds((prev) => new Set([...prev, currentStep.id]));
      setGateBypassConfirmOpen(false);
      await guarantee.refresh();
      toast.message('Gate skipped', {
        description: 'Success guarantee coverage for this run has ended.',
      });
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Could not skip the gate.');
    } finally {
      setGateBypassSaving(false);
    }
  };

  const handleWorkflowFullyComplete = async (tools: PlanningToolId[]) => {
    if (!currentProjectRun) return;
    if (currentProjectRun.planningCompletedAt) {
      clearPlanningStudioPending(currentProjectRun.id);
      setProjectPlanningWizardOpen(false);
      openWorkflowAtFirstIncompleteStep(currentProjectRun.completedSteps);
      return;
    }
    clearPlanningStudioPending(currentProjectRun.id);
    try {
      const runAssumptions = await fetchRunAssumptions(currentProjectRun.id);
      if (!areRunAssumptionsReadyForWorkflow(runAssumptions)) {
        toast.message('Complete Context in Planning Studio before starting your project');
        setProjectPlanningWizardOpen(true);
        return;
      }
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Could not load plan context.');
      return;
    }
    const completed = await handlePlanningWizardFullyComplete(tools);
    openWorkflowAtFirstIncompleteStep(completed);
  };

  const handleStepComplete = async () => {
    if (!currentStep) return;
    
    // Set flag to prevent useEffect from overwriting state during completion
    isCompletingStepRef.current = true;
    
    try {
      if (currentProjectRun?.id && currentStep.id !== 'celebrate-step') {
        const currentPhaseForGate = getCurrentPhase();
        if (currentPhaseForGate) {
          const assignments = await loadContractorAssignmentsForRun(currentProjectRun.id);
          const phasesForGate = (
            Array.isArray(currentProjectRun.phases) ? currentProjectRun.phases : []
          ) as Phase[];
          const previousBlock = previousAssignedPhaseBlocksStep({
            assignments,
            phases: phasesForGate,
            currentPhase: currentPhaseForGate,
          });
          if (previousBlock) {
            toast.error(previousBlock);
            return;
          }
          const phaseSteps = getAllStepsInPhase(currentPhaseForGate);
          const remaining = phaseSteps.filter(
            (step: { id: string }) =>
              !isStepCompleted(completedSteps, step.id, (step as { spaceId?: string }).spaceId) &&
              step.id !== currentStep.id,
          ).length;
          const signOffBlock = contractorSignOffBlocksPhaseComplete({
            assignments,
            phase: currentPhaseForGate,
            remainingIncompleteInPhase: remaining + 1,
          });
          if (signOffBlock && remaining === 0) {
            toast.error(signOffBlock);
            return;
          }
        }
      }

      const qc = mergeQualityControlSettings(currentProjectRun?.quality_control_settings);
      const gateBypassed = bypassedGateStepIds.has(currentStep.id);
      const stepOutputsList = currentStep.outputs || [];
      const requiredOutputs = stepOutputsList.filter((o) =>
        isOutputInQualityScope(o, qc.require_all_outputs)
      );
      const stepCheckedOutputs = checkedOutputs[currentStep.id] || new Set();
      const allOutputsCompleted =
        gateBypassed ||
        requiredOutputs.length === 0 ||
        requiredOutputs.every((output) => stepCheckedOutputs.has(output.id));

      const photosRequired = stepRequiresPhotoForQc({
        requirePhotosPerStep: qc.require_photos_per_step,
        requirePhotosOnStandardPhases,
        phaseIsStandard: getCurrentPhase()?.isStandard === true,
      });
      if (photosRequired && currentProjectRun && !gateBypassed) {
        const { count, error: photoCountError } = await supabase
          .from('project_run_photos')
          .select('id', { count: 'exact' })
          .eq('project_run_id', currentProjectRun.id)
          .eq('step_title', currentStep.step);
        if (photoCountError) {
          await reportUserFacingError({
            source: 'project_workflow',
            operation: 'verify_required_step_photos',
            userId: user?.id,
            projectRunId: currentProjectRun.id,
            stepId: currentStep.id,
            error: photoCountError,
            userMessage: 'Could not verify photos for this step.',
            notificationTitle: 'Workflow photo verification failed',
          });
          return;
        }
        if (count === null) {
          await reportUserFacingError({
            source: 'project_workflow',
            operation: 'verify_required_step_photos',
            userId: user?.id,
            projectRunId: currentProjectRun.id,
            stepId: currentStep.id,
            error: new Error('Photo count check returned no count'),
            userMessage: 'Could not verify photos for this step.',
            notificationTitle: 'Workflow photo verification failed',
          });
          return;
        }
        if (count < 1) {
          toast.error('Add at least one photo tagged to this step before completing it (Quality Control setting).');
          return;
        }
      }

      if (allOutputsCompleted) {
        
        // Add step to completed steps with immediate persistence
        // Use composite key (stepId:spaceId) when spaceId exists for per-space tracking
        const stepCompletionKey = getStepCompletionKey(
          currentStep.id, 
          (currentStep as any).spaceId
        );
        const newCompletedSteps = [...new Set([...completedSteps, stepCompletionKey])];
        setCompletedSteps(new Set(newCompletedSteps));
        
        
        // Immediately update the project run to persist the step completion
        if (currentProjectRun) {
          // Preserve all kickoff UI step completion keys when persisting other workflow steps
          const preservedKickoffSteps = currentProjectRun.completedSteps.filter(stepId => {
            const extractedStepId = extractStepIdFromCompletionKey(stepId);
            return (KICKOFF_UI_STEP_IDS as readonly string[]).includes(extractedStepId);
          });
          
          // Filter out kickoff steps from new completed steps (handle both simple and composite keys)
          const workflowCompletedSteps = newCompletedSteps.filter(stepId => {
            const extractedStepId = extractStepIdFromCompletionKey(stepId);
            return !extractedStepId.startsWith('kickoff-');
          });
          const allCompletedSteps = [...preservedKickoffSteps, ...workflowCompletedSteps];
          const uniqueCompletedSteps = [...new Set(allCompletedSteps)];
          
          // Use the centralized progress calculation utility (includes ALL steps)
          const tempProjectRun = { ...currentProjectRun, completedSteps: uniqueCompletedSteps };
          let calculatedProgress = 0;
          try {
            calculatedProgress = calculateProjectProgress(tempProjectRun);
          } catch (error) {
            await reportUserFacingError({
              source: 'project_workflow',
              operation: 'calculate_step_completion_progress',
              userId: user?.id,
              projectRunId: currentProjectRun.id,
              stepId: currentStep.id,
              error,
              userMessage: 'Project progress settings are missing for this run.',
              notificationTitle: 'Workflow step progress calculation failed',
            });
            calculatedProgress = 0;
          }
          
          // Set status to 'complete' if progress is 100%
          const newStatus = calculatedProgress >= 100 ? 'complete' : currentProjectRun.status;
          
          const updatedProjectRun = {
            ...currentProjectRun,
            completedSteps: uniqueCompletedSteps,
            progress: Math.round(calculatedProgress),
            status: newStatus,
            updatedAt: new Date()
          };
          
          // Immediately persisting step completion
          
          // CRITICAL: Wait for database update to complete before clearing flag
          await updateProjectRun(updatedProjectRun);
          
          // NOTE: project_run_steps table does not exist - step completion tracking is disabled
          // Step completion is tracked via project_runs.completed_steps array instead
          
        }
        
        // End time tracking for step
        endTimeTracking('step', currentStep.id);
        const runtimeStepKey = getStepCompletionKey(currentStep.id, (currentStep as any).spaceId);
        await endUserProjectRuntime(currentStep.id, runtimeStepKey);
        
        // Check if this completes a phase - FIXED VERSION
        const currentPhase = getCurrentPhase();
        
        if (currentPhase) {
          const phaseSteps = getAllStepsInPhase(currentPhase);
          
          const newCompletedStepsSet = new Set(newCompletedSteps);
          const isPhaseComplete = phaseSteps.every((step) =>
            isStepCompleted(newCompletedStepsSet, step.id, (step as { spaceId?: string }).spaceId)
          );
          
          // Phase completion check
          
          if (isPhaseComplete) {
            
            // CRITICAL FIX: Store completed phase BEFORE navigation changes currentStep
            setCompletedPhase(currentPhase);
            setCurrentCompletedPhaseName(currentPhase.name);
            
            // End time tracking for phase
            endTimeTracking('phase', currentPhase.id);
            
            // Refresh estimated finish date on phase completion
            refreshEstimatedFinishDate(true);
            
            // Auto-regenerate schedule on phase completion
            if (currentProjectRun && currentProject && workflowPhases.length > 0) {
              
              // Use the updated completed steps set (includes the step just completed)
              autoRegenerateSchedule(
                currentProjectRun,
                currentProject,
                workflowPhases,
                newCompletedStepsSet
              ).then(success => {
                if (success) {
                  // Reload project run to get updated schedule
                  supabase
                    .from('project_runs')
                    .select('*')
                    .eq('id', currentProjectRun.id)
                    .single()
                    .then(({ data: updatedRun, error }) => {
                      if (!error && updatedRun) {
                        const transformed = projectRunFromSupabaseRow(
                          updatedRun as unknown as Record<string, unknown>
                        );
                        if (transformed) {
                          setCurrentProjectRun(transformed);
                          refreshEstimatedFinishDate(true);
                        }
                      }
                    });
                }
              });
            }
            
            // Automatically mark phase as complete - open PhaseCompletionPopup to verify outputs
            // Phase is considered complete when all steps are done, popup just checks outputs
            setPhaseCompletionOpen(true);
            
            // Note: Phase completion is automatically determined by completed steps
            // No need to store separately - it's inferred from all steps being complete
          }
        }
        
        // Check if all steps are now complete
        const completedAfterStep = new Set(newCompletedSteps);
        const allStepsComplete = allSteps.every((step) =>
          isStepCompleted(completedAfterStep, step.id, (step as { spaceId?: string }).spaceId)
        );
        
        if (allStepsComplete) {
          
          // Update project run with completion data
          const completionUpdate = {
            ...currentProjectRun,
            status: 'complete' as const,
            end_date: new Date(),
            completedSteps: newCompletedSteps,
            progress: 100,
            updatedAt: new Date()
          };
          
          await updateProjectRun(completionUpdate);
          
          setProjectCompletionOpen(true);
        } else if (currentStepIndex < allSteps.length - 1) {
          handleNext();
        }
      }
    } catch (error) {
      await reportUserFacingError({
        source: 'project_workflow',
        operation: 'complete_workflow_step',
        userId: user?.id,
        projectRunId: currentProjectRun?.id,
        stepId: currentStep?.id ?? null,
        error,
        userMessage: 'Failed to complete workflow step.',
        notificationTitle: 'Workflow step completion failed',
      });
    } finally {
      // Clear the flag regardless of success or failure
      // Use setTimeout to ensure database update propagates before clearing
      setTimeout(() => {
        isCompletingStepRef.current = false;
      }, 100);
    }
  };

  // Helper functions for phase completion check - FIXED VERSION
  const getCurrentPhase = () => {
    if (!currentStep || !activeProject) {
      return null;
    }
    
    // CRITICAL FIX: Use the step's stored phaseName first as it's most reliable
    if (currentStep.phaseName) {
      const processedPhases = activeProject.phases;
      if (!Array.isArray(processedPhases)) {
        console.error("❌ getCurrentPhase: project phases missing or not an array", {
          stepId: currentStep.id,
          projectId: activeProject.id,
        });
        return null;
      }
      const phaseByName = processedPhases.find(phase => phase.name === currentStep.phaseName);
      
      if (phaseByName) {
        return phaseByName;
      }
    }
    
    // If phase not found by name, step data is invalid
    console.error("❌ getCurrentPhase: Step phaseName not found in project phases!", {
      stepId: currentStep.id,
      stepName: currentStep.step,
      stepPhaseName: currentStep.phaseName,
      availablePhases: Array.isArray(activeProject.phases)
        ? activeProject.phases.map(p => p.name)
        : []
    });
    return null;
  };

  const getAllStepsInPhase = (phase: any) => {
    if (!phase) return [];
    return phase.operations.flatMap((operation: any) => operation.steps);
  };

  // Handle phase rating submission
  const handlePhaseRatingSubmit = async (rating: number) => {
    if (!currentProjectRun) return;

    const ratingData = {
      phaseId: getCurrentPhase()?.id,
      phaseName: currentCompletedPhaseName,
      rating,
      timestamp: new Date().toISOString()
    };

    // Add to existing phase ratings array
    const updatedPhaseRatings = [
      ...(currentProjectRun.phase_ratings || []),
      ratingData
    ];

    // Update project run with new rating
    await updateProjectRun({
      ...currentProjectRun,
      phase_ratings: updatedPhaseRatings,
      updatedAt: new Date()
    });
    
    // Show accountability partner message after rating
    setMessageType('phase-complete');
    setAccountabilityPopupOpen(true);
  };

  // Handle issue report from phase rating
  const handleReportIssueFromRating = () => {
    setPhaseRatingOpen(false);
    setIssueReportOpen(true);
  };
  
  // Handle app launches
  const handleLaunchApp = (app: AppReference) => {
    
    // Handle external apps (no subscription gate)
    if (app.appType === 'external-link' && app.linkUrl) {
      window.open(app.linkUrl, app.openInNewTab ? '_blank' : '_self');
      return;
    }
    
    if (app.appType === 'external-embed' && app.embedUrl) {
      return;
    }
    
    // Native apps: require subscription unless app is free (Home maintenance, Task manager, My tools library)
    if (app.actionKey && !canAccessApp(app.actionKey)) {
      if (app.actionKey === 'risk-management' || app.actionKey === 'risk-focus') {
        setUpgradePromptFeature('Risk Radar');
      } else if (app.actionKey === 'project-catalog') {
        setUpgradePromptFeature('Projects membership');
      } else {
        setUpgradePromptFeature('this app');
      }
      setShowUpgradePrompt(true);
      return;
    }
    
    // Handle native apps
    switch (app.actionKey) {
      case 'home-maintenance':
        window.dispatchEvent(new CustomEvent('show-home-maintenance'));
        break;
      case 'task-manager':
        window.dispatchEvent(new CustomEvent('show-home-task-list'));
        break;
      case 'project-kickoff':
        if (!currentProjectRun) throw new Error('Cannot open kickoff without a project run.');
        setProjectPlanningWizardOpen(false);
        setViewMode('workflow');
        setKickoffReviewRunId(currentProjectRun.id);
        setForceShowKickoff(true);
        break;
      case 'project-planning-wizard':
        setForceShowKickoff(false);
        markPlanningStudioPending(currentProjectRun?.id);
        setProjectPlanningWizardOpen(true);
        break;
      case 'project-customizer':
        setProjectCustomizerFromPlanningWizard(false);
        setProjectCustomizerMode('initial-plan');
        setProjectCustomizerOpen(true);
        break;
      case 'project-scheduler':
        setProjectSchedulerOpen(true);
        break;
      case 'change-management':
        if (!currentProjectRun) {
          toast.error('Open a project run first.');
          break;
        }
        setChangeManagementOpen(true);
        break;
      case 'shopping-checklist':
        setShoppingChecklistExpandSettingsAccordion(false);
        setShoppingChecklistCollapseAllOnOpen(false);
        setOrderingWindowOpen(true);
        break;
      case 'materials-selection':
        setMaterialsSelectionOpen(true);
        break;
      case 'my-homes':
        setHomeManagerOpen(true);
        break;
      case 'my-profile':
        setShowProfileManager(true);
        break;
      case 'my-tools':
        window.dispatchEvent(new CustomEvent('show-tools-library-grid'));
        break;
      case 'tool-access':
        if (!isToolRentalsVisible) break;
        setToolRentalsOpen(true);
        break;
      case 'project-budgeting':
        setProjectBudgetingOpen(true);
        break;
      case 'project-performance':
        setProjectPerformanceOpen(true);
        break;
      case 'risk-management':
        setRiskManagementPlanningPresentation(false);
        setRiskManagementOpen(true);
        break;
      case 'risk-dashboard':
        setRiskDashboardOpen(true);
        break;
      case 'risk-focus':
        window.dispatchEvent(new CustomEvent('open-risk-focus-launcher'));
        break;
      case 'quality-check':
        setQualityCheckExpandSettingsAccordion(false);
        setQualityCheckOpen(true);
        break;
      case 'after-action-review':
        if (!currentProjectRun) {
          toast.error('Open a project run first.');
          break;
        }
        setAarProjectRun(currentProjectRun);
        setAfterActionReviewOpen(true);
        break;
      case 'communication-plan':
        if (!currentProjectRun) {
          toast.error('Open a project run first.');
          break;
        }
        setCommunicationPlanFromPlanningWizard(false);
        setCommunicationPlanOpen(true);
        break;
      case 'waste-removal':
        if (!showWasteRemoval) break;
        setWasteRemovalOpen(true);
        break;
      case 'project-catalog':
        navigate('/projects');
        break;
      case 'progress-board':
        window.dispatchEvent(new CustomEvent('force-project-dashboard-listing'));
        navigate('/', { state: { view: 'user' } });
        break;
      default:
        console.warn('Unknown app action:', app.actionKey);
    }
  };

  handleLaunchAppRef.current = handleLaunchApp;

  // Add event listener for open-app custom event
  useEffect(() => {
    const handleOpenApp = (event: Event) => {
      const customEvent = event as CustomEvent;
      if (customEvent.detail && customEvent.detail.actionKey) {
        handleLaunchAppRef.current({
          appType: 'native',
          actionKey: customEvent.detail.actionKey
        } as AppReference);
      }
    };

    window.addEventListener('open-app', handleOpenApp as EventListener);

    return () => {
      window.removeEventListener('open-app', handleOpenApp as EventListener);
    };
  }, []);

  useEffect(() => {
    if (membershipLoading || !currentProjectRun) return;
    if (currentProjectRun.status === 'cancelled') return;
    if (currentProjectRun.isManualEntry) return;
    const risk = isRiskFocusRun(currentProjectRun);
    const denied = (risk && !hasRiskRadarTier) || (!risk && !hasProjectsTier);
    if (!denied) return;
    setUpgradePromptFeature(risk ? 'Risk Radar' : 'Projects membership');
    setShowUpgradePrompt(true);
    setCurrentProjectRun(null);
    setViewMode('listing');
    navigate('/', { replace: true, state: { view: 'user' } });
    onProjectSelected?.();
  }, [
    membershipLoading,
    currentProjectRun,
    hasProjectsTier,
    hasRiskRadarTier,
    setCurrentProjectRun,
    navigate,
    onProjectSelected,
  ]);
  
  // Fetch step instructions based on instruction level
  const { instruction, loading: instructionLoading } = useStepInstructions(
    currentStep?.id || '',
    instructionLevel,
    currentProjectRun?.id
  );

  const renderContent = (step: typeof currentStep) => {
    if (!step) return null;

    // If we have instruction data for this level, render from step_instructions or project_run_step_instructions (via hook).
    if (instruction && !instructionLoading) {
      const sectionRows = Array.isArray(instruction.content.sections) ? instruction.content.sections : [];
      const textRows = instruction.content.text ? [{
        type: 'text' as const,
        title: '',
        content: instruction.content.text,
        display_order: 0
      }] : [];
      const photoRows = (instruction.content.photos || []).map((photo, idx) => ({
        type: 'image' as const,
        title: photo.caption || photo.alt || '',
        content: photo.url,
        display_order: 1000 + idx
      }));
      const videoRows = (instruction.content.videos || []).map((video, idx) => ({
        type: 'video' as const,
        title: video.title || '',
        content:
          typeof video.embed === 'string' && video.embed.trim().length > 0
            ? video.embed.trim()
            : video.url,
        display_order: 2000 + idx
      }));
      const linkRows = (instruction.content.links || []).map((link, idx) => ({
        type: 'link' as const,
        title: link.title || link.url,
        content: link.url,
        display_order: 3000 + idx
      }));

      const normalizedSectionRows = sectionRows.map((section: any, idx: number) => ({
        ...section,
        type: section.type === 'warning' ? 'safety-warning' : section.type,
        display_order: typeof section.display_order === 'number' ? section.display_order : (10 + idx)
      }));

      const filteredSectionRows = filterSectionRowsForMicroDecisions(
        normalizedSectionRows,
        Boolean(currentProjectRun) && microRuntime.shouldApply && !microRuntime.loading,
        microRuntime.choices,
        microRuntime.catalog
      );

      return <MultiContentRenderer sections={[...textRows, ...filteredSectionRows, ...photoRows, ...videoRows, ...linkRows]} />;
    }
    
    // Use original content if no instruction data
    // Handle multi-content sections (new format with buttons)
    if (step.contentSections && step.contentSections.length > 0) {
      const handleButtonAction = (action: string) => {
        switch (action) {
          case 'project-customizer':
            setProjectCustomizerMode('initial-plan');
            setProjectCustomizerOpen(true);
            break;
          case 'project-scheduler':
            setProjectSchedulerOpen(true);
            break;
          case 'shopping-checklist':
            setShoppingChecklistExpandSettingsAccordion(false);
            setMaterialsSelectionOpen(true);
            break;
          case 'after-action-review':
            if (!currentProjectRun) {
              toast.error('Open a project run first.');
              break;
            }
            setAarProjectRun(currentProjectRun);
            setAfterActionReviewOpen(true);
            break;
          default:
            console.warn('Unknown button action:', action);
        }
      };
      
      const sectionsForRenderer =
        Boolean(currentProjectRun) && microRuntime.shouldApply && !microRuntime.loading
          ? filterSectionRowsForMicroDecisions(
              step.contentSections,
              true,
              microRuntime.choices,
              microRuntime.catalog
            )
          : step.contentSections;

      return <MultiContentRenderer 
        sections={sectionsForRenderer} 
        onButtonAction={handleButtonAction}
      />;
    }
    
    // Handle case where content might be an array (backwards compatibility)
    if (Array.isArray(step.content) && step.content.length > 0) {
      const handleButtonAction = (action: string) => {
        switch (action) {
          case 'project-customizer':
            setProjectCustomizerMode('initial-plan');
            setProjectCustomizerOpen(true);
            break;
          case 'project-scheduler':
            setProjectSchedulerOpen(true);
            break;
          case 'shopping-checklist':
            setShoppingChecklistExpandSettingsAccordion(false);
            setMaterialsSelectionOpen(true);
            break;
          case 'after-action-review':
            if (!currentProjectRun) {
              toast.error('Open a project run first.');
              break;
            }
            setAarProjectRun(currentProjectRun);
            setAfterActionReviewOpen(true);
            break;
          default:
            console.warn('Unknown button action:', action);
        }
      };
      
      const contentArrayForRenderer =
        Boolean(currentProjectRun) && microRuntime.shouldApply && !microRuntime.loading
          ? filterSectionRowsForMicroDecisions(step.content, true, microRuntime.choices, microRuntime.catalog)
          : step.content;

      return <MultiContentRenderer 
        sections={contentArrayForRenderer} 
        onButtonAction={handleButtonAction}
      />;
    }
    
    
    const rawContentStr = typeof step.content === 'string' ? step.content : '';
    // For default text content only: show selected instruction level when content has **LEVEL:** segments
    const contentStrForText = (() => {
      if (!rawContentStr) return '';
      const markers = ['**BEGINNER:**', '**INTERMEDIATE:**', '**ADVANCED:**'] as const;
      const hasMarkers = markers.some(m => rawContentStr.includes(m));
      if (!hasMarkers) return rawContentStr;
      const levelIndex = instructionLevel === 'beginner' ? 0 : instructionLevel === 'intermediate' ? 1 : 2;
      const startMarker = markers[levelIndex];
      const start = rawContentStr.indexOf(startMarker);
      if (start === -1) return rawContentStr;
      const afterStart = rawContentStr.slice(start + startMarker.length).trimStart();
      const nextMarker = markers.slice(levelIndex + 1).find(m => afterStart.includes(m));
      const end = nextMarker ? afterStart.indexOf(nextMarker) : afterStart.length;
      return afterStart.slice(0, end).trim();
    })();

    switch (step.contentType) {
      case 'document':
        return <div className="space-y-4">
            <div className="p-4 bg-warning-soft/10 border border-warning-soft/40 rounded-lg">
              <div className="flex items-center gap-2 mb-2">
                <ExternalLink className="w-5 h-5 text-warning-soft" />
                <span className="font-medium text-warning-soft">External Resource</span>
              </div>
              <div className="text-foreground break-all">
                {rawContentStr}
              </div>
            </div>
          </div>;
      case 'image':
        return <div className="space-y-4">
            <div className="flex items-center gap-2 mb-4">
              <Image className="w-5 h-5 text-primary" />
              <span className="font-medium">Visual Reference</span>
            </div>
            {step.image && <img src={step.image} alt={step.step} className="w-full rounded-lg shadow-card max-w-2xl" />}
            <div className="prose prose-sm max-w-none">
              <div className="whitespace-pre-wrap">{contentStrForText}</div>
            </div>
          </div>;
      case 'video':
        return <div className="space-y-4">
            <div className="flex items-center gap-2 mb-4">
              <Video className="w-5 h-5 text-primary" />
              <span className="font-medium">Tutorial Video</span>
            </div>
            <div className="aspect-video rounded-lg overflow-hidden shadow-card">
              <iframe src={rawContentStr} className="w-full h-full" allowFullScreen title={step.step} />
            </div>
          </div>;
      default:
        return <div className="prose max-w-none">
            <div className="whitespace-pre-wrap text-foreground leading-relaxed">
              {contentStrForText}
            </div>
          </div>;
    }
  };

  // Group steps using the new navigation structure
  // This respects the flow type (Single Piece Flow vs Batch Flow) and space priority
  const groupedSteps = React.useMemo(() => {
    if (organizedNavigation.length === 0 || allSteps.length === 0) {
      return {};
    }
    
    // CRITICAL: Group steps correctly for WorkflowSidebar structure
    // Space containers need nested structure: { "Space": { "Phase": { "Operation": [steps] } } }
    // Regular phases: { "Phase": { "Operation": [steps] } }
    const grouped: Record<string, any> = {};
    
    organizedNavigation.forEach(item => {
      if (item.type === 'space-container' && item.spaces && item.spaces.length > 0) {
        // Space container: Create nested structure Space → Phase → Operation → Steps
        // Each space container contains steps from potentially multiple phases
        const space = item.spaces[0];
        const spaceKey = space.space_name;
        
        // Initialize space if it doesn't exist
        if (!grouped[spaceKey]) {
          grouped[spaceKey] = {}; // Nested structure for space container: { "Phase": { "Operation": [steps] } }
        }
        
        // Group steps by phase name first, then by operation
        // This preserves the phase structure within each space container
        const stepsByPhase = new Map<string, Map<string, any[]>>();
        
        item.steps.forEach(step => {
          const phaseName = (step as any).phaseName || item.phase?.name || 'Workflow';
          const operationName = (step as any).operationName || 'General';
          
          // Initialize phase map if needed
          if (!stepsByPhase.has(phaseName)) {
            stepsByPhase.set(phaseName, new Map<string, any[]>());
          }
          
          // Initialize operation array if needed
          const phaseOps = stepsByPhase.get(phaseName)!;
          if (!phaseOps.has(operationName)) {
            phaseOps.set(operationName, []);
          }
          
          // Add step if not already present (dedupe by step ID)
          const opSteps = phaseOps.get(operationName)!;
          if (!opSteps.some(s => s.id === step.id)) {
            opSteps.push(step);
          }
        });
        
        // Now add the grouped steps to the space container
        // CRITICAL: Filter out phases that don't exist in workflowPhases to prevent orphaned phases
        // Preserve phase order from template by sorting phase names according to original order
        const phaseNamesOrdered = Array.from(stepsByPhase.keys())
          .filter(phaseName => {
            // Only include phases that actually exist in workflowPhases
            const exists = workflowPhases.some(p => p.name === phaseName);
            if (!exists) {
              console.warn(`⚠️ Filtering out orphaned phase "${phaseName}" - not found in workflowPhases`);
            }
            return exists;
          })
          .sort((a, b) => {
            // Find the original order of phases in workflowPhases
            const aIndex = workflowPhases.findIndex(p => p.name === a);
            const bIndex = workflowPhases.findIndex(p => p.name === b);
            if (aIndex === -1 && bIndex === -1) return 0;
            if (aIndex === -1) return 1;
            if (bIndex === -1) return -1;
            return aIndex - bIndex;
          });
        
        phaseNamesOrdered.forEach(phaseName => {
          const operations = stepsByPhase.get(phaseName)!;
          
          if (!grouped[spaceKey][phaseName]) {
            grouped[spaceKey][phaseName] = {};
          }
          
          // Preserve operation order from original phase
          const originalPhase = workflowPhases.find(p => p.name === phaseName);
          if (!originalPhase) {
            console.warn(`⚠️ Phase "${phaseName}" not found in workflowPhases, skipping`);
            return;
          }
          
          const operationNamesOrdered = (originalPhase.operations ?? []).map(op => op.name);
          
          // Add operations in their original order
          operationNamesOrdered.forEach(operationName => {
            if (operations.has(operationName)) {
              grouped[spaceKey][phaseName][operationName] = operations.get(operationName)!;
            }
          });
        });
      } else if (item.phase) {
        // Regular phase (standard or custom): group by phase name, then operation
        const phaseName = item.phase.name;
        
        if (!grouped[phaseName]) {
          grouped[phaseName] = {}; // Flat structure for regular phase
        }
        
        // Group steps by operation, preserving operation order from original phase
        const stepsByOperation = new Map<string, any[]>();
        item.steps.forEach(step => {
          const operationName = (step as any).operationName || 'General';
          
          if (!stepsByOperation.has(operationName)) {
            stepsByOperation.set(operationName, []);
          }

          // Dedupe by step ID
          const opSteps = stepsByOperation.get(operationName)!;
          if (!opSteps.some(s => s.id === step.id)) {
            opSteps.push(step);
          }
        });
        
        // Add operations in their original order from the phase
        const operationNamesOrdered = (item.phase.operations ?? []).map(op => op.name);
        operationNamesOrdered.forEach(operationName => {
          if (stepsByOperation.has(operationName)) {
            grouped[phaseName][operationName] = stepsByOperation.get(operationName)!;
          }
        });
      }
    });
    
    return grouped;
  }, [organizedNavigation, allSteps, workflowPhases]);
  
  // Fix My Projects navigation - mobile is handled by Index component
  if (resetToListing) {
    
    // For mobile, the flow is handled entirely by Index component
    // No need to render anything here
    if (isMobile) {
      return null;
    }
    
  return (
    <div className="min-h-screen bg-background text-foreground">
      {/* Achievement tracking component - pass current phase and steps */}
      <ProjectCompletionHandler 
        projectRunId={currentProjectRun?.id} 
        status={currentProjectRun?.status}
        currentPhaseId={currentProjectRun?.currentPhaseId}
        completedSteps={completedSteps}
      />
      
      {(
          <ProjectListing 
            onProjectSelect={project => {
              if (project === null) {
                setViewMode('listing');
                return;
              }
              // Legacy support for 'workflow' string - now handled by useEffect above
              if (project === 'workflow') {
                setViewMode('workflow');
                onProjectSelected?.();
                return;
              }
              setViewMode('workflow');
              onProjectSelected?.();
            }}
          />
        )}
      </div>
    );
  }
  // New run from catalog: refetch may not have merged into context yet, or fetch-by-id is in flight.
  // Never treat "not in projectRuns yet" as invalid (same rule as the load effect above).
  if (projectRunId && !currentProjectRun) {
    return (
      <div className="container mx-auto px-6 py-8">
        <div className="flex items-center justify-center min-h-96">
          <div className="text-center">
            <div className="w-8 h-8 border-4 border-primary border-t-transparent rounded-full animate-spin mx-auto mb-4"></div>
            <p>Loading your project...</p>
          </div>
        </div>
      </div>
    );
  }
  
  // THIRD: If no projects at all or explicitly in listing mode, show project listing
  // Include forceListingMode: after clearing currentProjectRun, viewMode can still be 'workflow' for a frame;
  // without this, users with projectRuns.length > 0 skip listing and see a blank workflow shell.
  // forceListingMode alone is enough — stale projectRunId must not block the dashboard.
  if (
    viewMode === 'listing' ||
    forceListingMode ||
    (!currentProject && !currentProjectRun && !projectRunId && safeProjectRuns.length === 0)
  ) {
    
    // MOBILE FIX: Never show ProjectListing on mobile - Index handles all mobile project listing
    if (isMobile) {
      return null;
    }
    return <ProjectListing 
      onProjectSelect={project => {
        if (project === null) {
          setViewMode('listing');
          return;
        }
        if (project === 'workflow') {
          setViewMode('workflow');
          onProjectSelected?.();
          return;
        }
        setViewMode('workflow');
        onProjectSelected?.();
      }}
    />;
  }
  
  // FOURTH: If project run exists and kickoff is not complete, show kickoff workflow
  // CRITICAL FIX: Don't show kickoff for cancelled projects
  // CRITICAL: Don't show kickoff if Planning Studio is open (prevents kickoff from reappearing)
  // forceShowKickoff: Discover from Planning Studio reopens kickoff after steps are already complete
  if (
    currentProjectRun &&
    currentProjectRun.status !== 'cancelled' &&
    (!isKickoffComplete || forceShowKickoff) &&
    viewMode === 'workflow' &&
    !projectPlanningWizardOpen
  ) {
    // Fix missing kickoff steps if user has progressed past them
    const kickoffStepIds = ['kickoff-step-1', 'kickoff-step-2', 'kickoff-step-3', 'kickoff-step-4'];
    const currentCompletedSteps = currentProjectRun.completedSteps || [];
    
    const hasStep4 = currentCompletedSteps.includes('kickoff-step-4');
    const missingEarlierSteps = kickoffStepIds.slice(0, 3).filter(id => !currentCompletedSteps.includes(id));
    
    if (hasStep4 && missingEarlierSteps.length > 0) {
      const updatedSteps = [...currentCompletedSteps];
      missingEarlierSteps.forEach(stepId => {
        if (!updatedSteps.includes(stepId)) {
          updatedSteps.push(stepId);
        }
      });

      // Backfill earlier kickoff steps, then open Planning Studio (same as normal step-4 complete).
      markPlanningStudioPending(currentProjectRun.id);
      setForceShowKickoff(false);
      setProjectPlanningWizardOpen(true);
      updateProjectRun({
        ...currentProjectRun,
        completedSteps: updatedSteps,
        status: 'in-progress',
        updatedAt: new Date()
      }).then(() => {
      });
      
      // Kickoff block requires !projectPlanningWizardOpen — next render shows Planning Studio.
      return null;
    }
    
    return (
      <div className="flex h-[100dvh] min-h-0 flex-1 flex-col overflow-hidden md:h-[calc(100dvh-4rem)]">
      {forceShowKickoff && kickoffReviewRunId === currentProjectRun.id && (
        <div className="flex shrink-0 justify-end border-b px-3 py-2">
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => {
              setKickoffReviewRunId(null);
              setForceShowKickoff(false);
            }}
          >
            Back to workflow
          </Button>
        </div>
      )}
      <KickoffWorkflow 
        onBeforeFinalKickoffPersistence={() => {
          // Open Planning Studio before kickoff persistence so kickoff never reappears
          // while the wizard is still closed (continue-planning path only).
          markPlanningStudioPending(currentProjectRun?.id);
          setForceShowKickoff(false);
          setProjectPlanningWizardOpen(true);
        }}
        onReturnToPlanningStudio={
          forceShowKickoff
            ? () => {
                markPlanningStudioPending(currentProjectRun?.id);
                setForceShowKickoff(false);
                setProjectPlanningWizardOpen(true);
              }
            : undefined
        }
        onKickoffComplete={async (payload: KickoffCompletePayload) => {
            const persist = payload.persist;
            if (currentProjectRun && updateProjectRun) {
             // Ensure ALL kickoff steps are marked complete (prevent duplicates)
             const existingSteps = currentProjectRun.completedSteps || [];
             
             // UI kickoff step IDs
             const kickoffStepIds = ['kickoff-step-1', 'kickoff-step-2', 'kickoff-step-3', 'kickoff-step-4'];
             
             // Find all actual Kickoff phase operation steps to mark complete
             const kickoffPhase = Array.isArray(currentProjectRun.phases)
               ? currentProjectRun.phases.find(p => p.name === 'Kickoff')
               : undefined;
             
             // CRITICAL: Collect ALL step IDs from ALL operations in the Kickoff phase
             const allKickoffStepIds: string[] = [];
             if (kickoffPhase) {
               (kickoffPhase.operations ?? []).forEach(operation => {
                 if (operation.steps && Array.isArray(operation.steps)) {
                   operation.steps.forEach(step => {
                     if (step.id) {
                       allKickoffStepIds.push(step.id);
                     }
                   });
                 }
               });
             }
             
             // Combine kickoff UI step IDs and actual workflow step IDs
             const uniqueSteps = [...new Set([...existingSteps, ...kickoffStepIds, ...allKickoffStepIds])];
            setCheckedOutputs(prev => {
              const newOutputs = { ...prev };
              
              // Mark outputs for each kickoff step
              newOutputs['kickoff-step-1'] = new Set(['overview-output']);
              newOutputs['kickoff-step-2'] = new Set(['diy-profile-output']);
              newOutputs['kickoff-step-3'] = new Set(['project-profile-output']);
              newOutputs['kickoff-step-4'] = new Set(['tools-output']);
              return newOutputs;
            });
            
             // Mark individual completed steps for the main workflow tracking
             setCompletedSteps(prev => {
               const newCompletedSteps = new Set(prev);
               // Mark UI kickoff steps
               kickoffStepIds.forEach(stepId => {
                 newCompletedSteps.add(stepId);
               });
               // Mark actual workflow kickoff steps
               allKickoffStepIds.forEach(stepId => {
                 newCompletedSteps.add(stepId);
               });
               return newCompletedSteps;
             });
            if (kickoffPhase) {
              // CRITICAL FIX: Store completed phase for popup
              setCompletedPhase(kickoffPhase);
              setCurrentCompletedPhaseName(kickoffPhase.name);
              
              // Add phase rating for kickoff phase
              const kickoffRating = {
                phaseId: kickoffPhase.id,
                phaseName: kickoffPhase.name,
                rating: 5, // Auto-rate kickoff as excellent since user completed setup
                timestamp: new Date().toISOString()
              };
              
              const updatedPhaseRatings = [
                ...(currentProjectRun.phase_ratings || []),
                kickoffRating
              ];
              
              // CRITICAL: Fetch initial_budget, initial_timeline, initial_sizing, initial_quality_goal from database
              // These values were saved in ProjectProfileStep and must not be lost
              // Fetch from database to ensure we have the latest saved values
              let preservedBudget: string | null = null;
              let preservedTimeline: string | null = null;
              let preservedSizing: string | null = null;
              let preservedQualityGoal: string | null = null;
              
              if (currentProjectRun?.id) {
                try {
                  const { data: budgetData, error: budgetError } = await supabase
                    .from('project_runs')
                    .select('initial_budget, initial_timeline, initial_sizing, initial_quality_goal')
                    .eq('id', currentProjectRun.id)
                    .single();
                  
                  if (!budgetError && budgetData) {
                    preservedBudget = budgetData.initial_budget || null;
                    preservedTimeline = budgetData.initial_timeline || null;
                    preservedSizing = (budgetData.initial_sizing as any) || null;
                    preservedQualityGoal = budgetData.initial_quality_goal || null;
                  } else {
                    // Fallback to context if database fetch fails
                    preservedBudget = (currentProjectRun as any)?.initial_budget ?? (currentProjectRun as any)?.initialBudget ?? null;
                    preservedTimeline = (currentProjectRun as any)?.initial_timeline ?? (currentProjectRun as any)?.initialTimeline ?? null;
                    preservedSizing = (currentProjectRun as any)?.initial_sizing ?? (currentProjectRun as any)?.initialSizing ?? null;
                    preservedQualityGoal = (currentProjectRun as any)?.initial_quality_goal ?? null;
                  }
                } catch (error) {
                  console.error('Error fetching budget fields from database:', error);
                  // Fallback to context if database fetch fails
                  preservedBudget = (currentProjectRun as any)?.initial_budget ?? (currentProjectRun as any)?.initialBudget ?? null;
                  preservedTimeline = (currentProjectRun as any)?.initial_timeline ?? (currentProjectRun as any)?.initialTimeline ?? null;
                  preservedSizing = (currentProjectRun as any)?.initial_sizing ?? (currentProjectRun as any)?.initialSizing ?? null;
                  preservedQualityGoal = (currentProjectRun as any)?.initial_quality_goal ?? null;
                }
              }
              
              // Update project status to in-progress with all steps and phase rating
              const phasesForProgress = Array.isArray(currentProjectRun.phases) ? currentProjectRun.phases : [];
              const planningPhase = phasesForProgress.find((p) => p?.name === 'Planning');
              let totalWorkflowSteps = 0;
              for (const phase of phasesForProgress) {
                for (const operation of phase?.operations ?? []) {
                  totalWorkflowSteps += (operation?.steps ?? []).length;
                }
              }
              const progressAfterKickoff =
                totalWorkflowSteps > 0
                  ? Math.round((uniqueSteps.length / totalWorkflowSteps) * 100)
                  : currentProjectRun.progress;
              const updatedRun = {
                ...currentProjectRun,
                completedSteps: uniqueSteps,
                status: 'in-progress',
                phase_ratings: updatedPhaseRatings,
                // Mark Kickoff phase complete by advancing current_phase_id to Planning.
                currentPhaseId: planningPhase?.id ?? currentProjectRun.currentPhaseId,
                // KickoffWorkflow passes fresh decisions from step 4; closure currentProjectRun is often stale here.
                ...(persist?.customization_decisions !== undefined
                  ? { customization_decisions: persist.customization_decisions }
                  : {}),
                // CRITICAL: Explicitly preserve initial_budget, initial_timeline, initial_sizing, initial_quality_goal
                ...(preservedBudget !== null && { initial_budget: preservedBudget }),
                ...(preservedTimeline !== null && { initial_timeline: preservedTimeline }),
                ...(preservedSizing !== null && { initial_sizing: preservedSizing }),
                ...(preservedQualityGoal !== null && { initial_quality_goal: preservedQualityGoal }),
                progress: progressAfterKickoff,
                updatedAt: new Date()
              };
              
              // CRITICAL: Wait for database update to complete (kickoff completion is marked as immediate save)
              await updateProjectRun(updatedRun as any);
              
              // CRITICAL: Small delay to ensure database write completes before refreshing
              await new Promise(resolve => setTimeout(resolve, 100));
              if (currentProjectRun?.id) {
                const { data: refreshedRun, error: refreshError } = await supabase
                  .from('project_runs')
                  .select('*')
                  .eq('id', currentProjectRun.id)
                  .single();
                
                if (refreshError) {
                  console.error('❌ Error refreshing project run:', refreshError);
                } else if (refreshedRun) {
                  const transformedRun = projectRunFromSupabaseRow(
                    refreshedRun as unknown as Record<string, unknown>
                  );
                  if (!transformedRun) {
                    console.error('❌ Kickoff refresh: could not map project run row', refreshedRun?.id);
                  } else {
                    setCurrentProjectRun(transformedRun);
                  }
                }
              }
              setCompletedSteps(new Set(uniqueSteps));

              // Both continue and skip open Planning Studio. Skip persists Scope-only tools;
              // workflow stays blocked until Scope is completed (see restore effect / onOpenChange).
              markPlanningStudioPending(currentProjectRun.id);
              setForceShowKickoff(false);
              setProjectPlanningWizardOpen(true);
            } else {
              // Update project run if kickoff phase not found
              const phasesForProgressElse = Array.isArray(currentProjectRun.phases) ? currentProjectRun.phases : [];
              let totalWorkflowStepsElse = 0;
              for (const phase of phasesForProgressElse) {
                for (const operation of phase?.operations ?? []) {
                  totalWorkflowStepsElse += (operation?.steps ?? []).length;
                }
              }
              const progressAfterKickoffElse =
                totalWorkflowStepsElse > 0
                  ? Math.round((uniqueSteps.length / totalWorkflowStepsElse) * 100)
                  : currentProjectRun.progress;
              const updatedRun = {
                ...currentProjectRun,
                completedSteps: uniqueSteps,
                status: 'in-progress',
                ...(persist?.customization_decisions !== undefined
                  ? { customization_decisions: persist.customization_decisions }
                  : {}),
                progress: progressAfterKickoffElse,
                updatedAt: new Date()
              };
              
              // CRITICAL: Wait for database update to complete (kickoff completion is marked as immediate save)
              await updateProjectRun(updatedRun as any);
              
              // CRITICAL: Small delay to ensure database write completes before refreshing
              await new Promise(resolve => setTimeout(resolve, 100));
              if (currentProjectRun?.id) {
                const { data: refreshedRun, error: refreshError } = await supabase
                  .from('project_runs')
                  .select('*')
                  .eq('id', currentProjectRun.id)
                  .single();
                
                if (refreshError) {
                  console.error('❌ Error refreshing project run:', refreshError);
                } else if (refreshedRun) {
                  const transformedRun = projectRunFromSupabaseRow(
                    refreshedRun as unknown as Record<string, unknown>
                  );
                  if (!transformedRun) {
                    console.error('❌ Kickoff refresh: could not map project run row', refreshedRun?.id);
                  } else {
                    setCurrentProjectRun(transformedRun);
                  }
                }
              }
              setCompletedSteps(new Set(uniqueSteps));
              markPlanningStudioPending(currentProjectRun.id);
              setForceShowKickoff(false);
              setProjectPlanningWizardOpen(true);
            }
            
            // Show post-kickoff notification if user hasn't disabled it
            if (!dontShowPostKickoffNotification) {
              setShowPostKickoffNotification(true);
            }
          }
        }}
        onExit={async () => {
          // Leave kickoff after Not a fit — keep the run on the dashboard for restart.
          setCurrentProjectRun(null);
          setViewMode('listing');

          if (projectCatalogEnabled) {
            navigate('/projects', { replace: true, state: {} });
            window.history.replaceState({}, document.title, '/projects');
          } else {
            navigate('/', { replace: true, state: { view: 'user' } });
            window.history.replaceState({ view: 'user' }, document.title, '/');
          }

          (onProjectSelected as any)?.('listing');
          window.dispatchEvent(new CustomEvent('clear-reset-flags'));
        }}
      />
      </div>
    );
  }
  
  // Only show "under construction" if there are literally no phases at all
  // Check multiple sources to ensure we catch all cases:
  // 1. activeProject.phases (direct from project/project run)
  // 2. workflowPhases (parsed + ordered snapshot from the project run)
  // 3. template project phases (fallback while snapshot is still hydrating)
  // Count phases for debugging
  let activeProjectPhasesCount = 0;
  if (activeProject?.phases) {
    if (Array.isArray(activeProject.phases)) {
      activeProjectPhasesCount = activeProject.phases.length;
    } else if (typeof activeProject.phases === 'string') {
      try {
        const parsed = JSON.parse(activeProject.phases);
        activeProjectPhasesCount = Array.isArray(parsed) ? parsed.length : 0;
      } catch (e) {
        console.error('Error parsing activeProject.phases:', e);
      }
    }
  }
  
  // Count template phases for debugging
  let templatePhasesCount = 0;
  if (currentProjectRun?.projectId) {
    const templateProject = currentProject || projects?.find(p => p.id === currentProjectRun.projectId);
    if (templateProject?.phases) {
      templatePhasesCount = Array.isArray(templateProject.phases) ? templateProject.phases.length : 0;
    }
  }
  
  // UserView ONLY displays project runs (immutable snapshots)
  // Check if the project run has phases in its snapshot
  const hasPhases = activeProjectPhasesCount > 0 ||
                   workflowPhases.length > 0 ||
                   templatePhasesCount > 0;
  
  // CRITICAL: If we have a projectRunId but no currentProjectRun yet, we're still loading
  // Don't show "under construction" while loading - show loading state instead
  // Also check if projectRunId matches currentProjectRun to ensure we're loading the right project
  const isStillLoading = (projectRunId && !currentProjectRun) || 
                         (projectRunId && currentProjectRun && currentProjectRun.id !== projectRunId);
  
  // Check if currentProjectRun has phases data that needs to be processed
  const hasPhasesData = currentProjectRun && (
    (currentProjectRun.phases && Array.isArray(currentProjectRun.phases) && currentProjectRun.phases.length > 0) ||
    (typeof currentProjectRun.phases === 'string' && (currentProjectRun.phases as any).trim() !== '' && currentProjectRun.phases !== '[]')
  );
  
  // Also check if we're waiting for phases to be processed
  // Only consider it processing if we have phases data but they haven't been parsed yet
  const isProcessingPhases = Boolean(currentProjectRun && hasPhasesData && workflowPhases.length === 0);
  
  // If there are no phases in the project run snapshot, show "under construction"
  // BUT: Don't show it if we're still loading the project run or processing phases
  // Also don't show it if we have phases data that just needs to be parsed
  // Never block Planning Studio — kickoff completion opens it before workflow phases matter.
  const shouldShowUnderConstruction =
    !projectPlanningWizardOpen &&
    !hasPhases &&
    !isStillLoading &&
    !isProcessingPhases &&
    !hasPhasesData;
  
  if (shouldShowUnderConstruction) {
    return <div className="container mx-auto px-6 py-8">
        <Card>
          <CardContent className="text-center py-8">
            <p className="text-muted-foreground">
              This project is under construction - check back soon!
            </p>
          </CardContent>
        </Card>
      </div>;
  }
  return (
    <>
      {/* Planning Studio should render immediately after kickoff on all devices */}
      {projectPlanningWizardOpen && currentProjectRun ? (
        <div className="flex h-full min-h-0 flex-1 flex-col overflow-hidden md:h-auto md:min-h-0 md:flex-none md:overflow-visible">
          <ProjectPlanningWizard
            open={projectPlanningWizardOpen}
            layout={isMobile ? 'dialog' : 'fullscreen'}
            onOpenChange={(open) => {
              if (!open) {
                const scopeDone = isScopeReadyForWorkflow(currentProjectRun);
                if (!scopeDone && !currentProjectRun.planningCompletedAt) {
                  markPlanningStudioPending(currentProjectRun.id);
                  setProjectPlanningWizardOpen(true);
                  toast.message('Complete Scope to continue to your project');
                  return;
                }
                clearPlanningStudioPending(currentProjectRun.id);
              }
              setProjectPlanningWizardOpen(open);
            }}
            onWorkflowFullyComplete={handleWorkflowFullyComplete}
            onContinueProject={() => {
              clearPlanningStudioPending(currentProjectRun.id);
              setProjectPlanningWizardOpen(false);
              setViewMode('workflow');
              openWorkflowAtFirstIncompleteStep(currentProjectRun.completedSteps);
            }}
            onGoToWorkflow={() => {
              const scopeDone = isScopeReadyForWorkflow(currentProjectRun);
              if (!scopeDone && !currentProjectRun.planningCompletedAt) {
                toast.message('Complete Scope to continue to your project');
                return;
              }
              clearPlanningStudioPending(currentProjectRun.id);
              setProjectPlanningWizardOpen(false);
            }}
            onReturnToKickoff={() => {
              setKickoffReviewRunId(null);
              clearPlanningStudioPending(currentProjectRun.id);
              setProjectPlanningWizardOpen(false);
              setForceShowKickoff(true);
            }}
            onOpenBudgeting={(options) => {
              if (options?.fromPlanningWizard) {
                registerPlanningWizardToolCloseCallback('budget', options.onComplete);
              }
              setProjectBudgetingOpen(true);
            }}
            onOpenRiskManagement={(options) => {
              if (options?.fromPlanningWizard) {
                registerPlanningWizardToolCloseCallback('risk', options.onComplete);
              }
              setRiskManagementPlanningPresentation(Boolean(options?.fromPlanningWizard));
              setRiskManagementOpen(true);
            }}
            onOpenQualityControl={(options) => {
              if (options?.fromPlanningWizard) {
                registerPlanningWizardToolCloseCallback('quality', options.onComplete);
              }
              setQualityCheckExpandSettingsAccordion(true);
              setQualityCheckOpen(true);
            }}
            onOpenToolRentals={
              isToolRentalsVisible
                ? (options) => {
                    if (options?.fromPlanningWizard) {
                      registerPlanningWizardToolCloseCallback('toolRentals', options.onComplete);
                    }
                    setToolRentalsOpen(true);
                  }
                : undefined
            }
            onOpenExpertSupport={
              isExpertSupportVisible
                ? (options) => {
                    if (options?.fromPlanningWizard) {
                      registerPlanningWizardToolCloseCallback('expertSupport', options.onComplete);
                    }
                    setExpertHelpOpen(true);
                  }
                : undefined
            }
            onOpenCommunicationPlan={(options) => {
              if (options?.fromPlanningWizard) {
                registerPlanningWizardToolCloseCallback('communicationPlan', options.onComplete);
              }
              setCommunicationPlanFromPlanningWizard(Boolean(options?.fromPlanningWizard));
              setCommunicationPlanOpen(true);
            }}
            onOpenWasteRemoval={
              showWasteRemoval
                ? (options) => {
                    if (options?.fromPlanningWizard) {
                      registerPlanningWizardToolCloseCallback('wasteRemoval', options.onComplete);
                    }
                    setWasteRemovalOpen(true);
                  }
                : undefined
            }
            onOpenAssumptions={(options) => {
              if (options?.fromPlanningWizard) {
                registerPlanningWizardToolCloseCallback('assumptions', options.onComplete);
              }
              setAssumptionsFromPlanningWizard(Boolean(options?.fromPlanningWizard));
              setAssumptionsOpen(true);
            }}
          />
        </div>
      ) : isMobile ? (
        <MobileWorkflowView
          projectName={activeProject?.name || 'Project'}
          projectRunId={currentProjectRun?.id}
          currentStepRisk={currentStepRisk}
          currentStep={currentStep}
          currentStepIndex={currentStepIndex}
          totalSteps={allSteps.length}
          progress={progress}
          completedSteps={completedSteps}
          onBack={() => {
            window.dispatchEvent(new CustomEvent('navigate-to-projects'));
          }}
          onNext={handleNext}
          onPrevious={handlePrevious}
          onStepComplete={handleStepComplete}
          onNavigateToStep={(stepIndex) => {
            if (stepIndex >= 0 && isKickoffComplete) {
              setCurrentStepIndex(stepIndex);
            }
          }}
          allSteps={allSteps}
          checkedMaterials={checkedMaterials}
          checkedTools={checkedTools}
          onToggleMaterial={toggleMaterialCheck}
          onToggleTool={toggleToolCheck}
          onToolInstructions={(id, name) => setToolInstructions({ id, name })}
          instructionLevel={instructionLevel}
          onInstructionLevelChange={handleInstructionLevelChange}
          microDecisions={{
            loading: microRuntime.loading,
            shouldApply: microRuntime.shouldApply,
            choices: microRuntime.choices,
            catalog: microRuntime.catalog,
          }}
          onShowVideosClick={
            isKickoffComplete && hasWorkflowVideos ? openWorkflowVideosGallery : undefined
          }
          onSomethingWrong={() => setIssueReportOpen(true)}
          onAskAi={
            aiProjectHelpChatEnabled
              ? () => {
                  setHelpChatInitialMessage(
                    currentStep?.step
                      ? `I'm stuck on step "${currentStep.step}". Please help me figure out what to do next.`
                      : `I'm stuck on this step. Please help me figure out what to do next.`
                  );
                  setProjectHelpChatOpen(true);
                }
              : undefined
          }
          onPhotosClick={() => setPhotoGalleryOpen(true)}
          checkedOutputs={checkedOutputs}
          onToggleOutput={toggleOutputCheck}
          requireAllOutputs={
            mergeQualityControlSettings(currentProjectRun?.quality_control_settings)
              .require_all_outputs
          }
          requirePhotosPerStep={stepRequiresPhotoForQc({
            requirePhotosPerStep: mergeQualityControlSettings(
              currentProjectRun?.quality_control_settings
            ).require_photos_per_step,
            requirePhotosOnStandardPhases,
            phaseIsStandard: getCurrentPhase()?.isStandard === true,
          })}
          stepPhotoCount={stepPhotoCountForCompletion ?? 0}
          onUploadPhoto={() => setMobilePhotoUploadOpen(true)}
          canCompleteStep={areAllOutputsCompleted(currentStep)}
          gateBypassed={currentStep ? bypassedGateStepIds.has(currentStep.id) : false}
          onSkipGate={guaranteeCovered ? () => setGateBypassConfirmOpen(true) : undefined}
          onKeysToSuccessClick={() => setKeyCharacteristicsOpen(true)}
          onUnplannedWorkClick={() => {
            setDecisionRollupMode('unplanned-work');
            setDecisionRollupOpen(true);
          }}
          onNotesClick={() => {
            setNotesGalleryInitialStepId('');
            setNotesGalleryOpen(true);
          }}
          onProgressViewsClick={() => setProgressViewsOpen(true)}
          onProjectNameClick={handleProjectNameClick}
          onExpertHelpClick={
            isExpertSupportVisible ? () => setExpertHelpOpen(true) : undefined
          }
          estimatedFinishDate={estimatedFinishDate}
          estimatedFinishDateLoading={estimatedFinishDateLoading}
          isKickoffComplete={isKickoffComplete}
          projectRun={currentProjectRun}
          stageProgressLabel={(() => {
            const stage = stageProgressForStep(
              (Array.isArray(currentProjectRun?.phases)
                ? currentProjectRun.phases
                : []) as Phase[],
              currentStep,
              completedSteps,
            );
            if (!stage) return null;
            return `${stage.phaseName}: ${stage.phaseCompleted}/${stage.phaseTotal} · ${stage.operationName}: ${stage.operationCompleted}/${stage.operationTotal}`;
          })()}
        />
      ) : (
        /* Desktop Workflow View - height-capped below fixed Navigation so main scrolls, not the document */
        <SidebarProvider
          defaultOpen
          className="mt-16 h-[calc(100dvh-4rem)] min-h-0 overflow-hidden"
        >
          <div className="flex h-full min-h-0 w-full overflow-hidden">
          <WorkflowSidebar
            allSteps={allSteps}
            currentStep={currentStep}
            currentStepIndex={currentStepIndex}
            completedSteps={completedSteps}
            progress={progress}
            groupedSteps={groupedSteps}
            isKickoffComplete={isKickoffComplete}
            instructionLevel={instructionLevel}
            projectName={currentProjectRun?.customProjectName || currentProjectRun?.name || 'Project'}
            projectRunId={currentProjectRun?.id}
            projectRun={currentProjectRun}
            estimatedFinishDate={estimatedFinishDate}
            estimatedFinishDateLoading={estimatedFinishDateLoading}
            onInstructionLevelChange={handleInstructionLevelChange}
            onStepClick={(stepIndex, step) => {
              
              if (stepIndex >= 0 && isKickoffComplete) {
                setWorkflowMainView('steps');
                setCurrentStepIndex(stepIndex);
                scrollWorkflowMainToTop();
              }
            }}
            onHelpClick={
              isExpertSupportVisible ? () => setExpertHelpOpen(true) : undefined
            }
            onUnplannedWorkClick={() => {
              setDecisionRollupMode('unplanned-work');
              setDecisionRollupOpen(true);
            }}
            onKeysToSuccessClick={() => setKeyCharacteristicsOpen(true)}
            onPhotosClick={() => setPhotoGalleryOpen(true)}
            onShowVideosClick={
              isKickoffComplete && hasWorkflowVideos ? openWorkflowVideosGallery : undefined
            }
            onNotesClick={() => {
              setNotesGalleryInitialStepId('');
              setNotesGalleryOpen(true);
            }}
            onViewScheduleClick={() => {
              setProjectSchedulerOpen(true);
              // Dispatch event to show calendar view automatically
              window.dispatchEvent(new CustomEvent('show-schedule-calendar'));
            }}
            onProgressViewsClick={() => setProgressViewsOpen(true)}
            onToolRentalsClick={
              isToolRentalsVisible ? () => setToolRentalsOpen(true) : undefined
            }
            onProjectNameClick={handleProjectNameClick}
            onProjectVisualizerClick={() => setProjectVisualizerOpen(true)}
            projectPlanningWizardOpen={projectPlanningWizardOpen}
          />

          <main ref={workflowMainScrollRef} className="min-h-0 flex-1 overflow-auto">
            <WorkflowNavCollapseToggle visibleWhen="collapsed" />
            <div className="w-full px-6 py-8">
              {workflowMainView === 'overview' ? (
                <ProjectWorkflowOverviewPage
                  isKickoffStep1Completed={completedSteps.has('kickoff-step-1')}
                  currentIncompleteStepName={firstIncompleteWorkflowStep?.step ?? null}
                  onOpenCurrentStep={() =>
                    openWorkflowAtFirstIncompleteStep(Array.from(completedSteps))
                  }
                />
              ) : (
                <div className="space-y-6">
              {/* Header - sticky so step content scrolls beneath */}
              <Card className="sticky top-0 z-10 border-0 bg-card shadow-card">
            <CardHeader>
              <div className="flex items-center justify-between">
                <div>
                  <div className="flex flex-wrap items-center gap-3">
                    <CardTitle className="text-xl" data-tutorial="step-name">{currentStep?.step}</CardTitle>
                    <StepRiskPriorityBadge summary={currentStepRisk} />
                  </div>
                  {currentStep?.description && <CardDescription className="text-sm">
                    {currentStep.description}
                  </CardDescription>}
                  <StepMustGetRightCallout summary={currentStepRisk} />
                  {(() => {
                    const stage = stageProgressForStep(
                      (Array.isArray(currentProjectRun?.phases)
                        ? currentProjectRun.phases
                        : []) as Phase[],
                      currentStep,
                      completedSteps,
                    );
                    if (!stage) return null;
                    return (
                      <p className="mt-1 text-xs text-muted-foreground">
                        {stage.phaseName}: {stage.phaseCompleted}/{stage.phaseTotal}
                        {' · '}
                        {stage.operationName}: {stage.operationCompleted}/{stage.operationTotal}
                      </p>
                    );
                  })()}
                </div>

              </div>
            </CardHeader>
          </Card>

              {currentStep && currentStepIndex !== allSteps.length - 1 ? (
                <StepQualityCheckpointBanner
                  step={currentStep}
                  projectRunId={currentProjectRun?.id}
                  runGoalRaw={currentProjectRun?.initial_quality_goal}
                  spaceId={(currentStep as { spaceId?: string }).spaceId}
                />
              ) : null}

              {/* Tools & Materials Section - Show for all steps except ordering; show even when empty */}
              {currentStep &&
                !(currentStep.step === 'Tool & Material Ordering' ||
                  currentStep.phaseName === 'Ordering' ||
                  currentStep.id === 'ordering-step-1') && (
                <ToolsMaterialsSection
                  currentStep={currentStep}
                  checkedMaterials={checkedMaterials[currentStep.id] || new Set()}
                  checkedTools={checkedTools[currentStep.id] || new Set()}
                  onToggleMaterial={(materialId) => toggleMaterialCheck(currentStep.id, materialId)}
                  onToggleTool={(toolId) => toggleToolCheck(currentStep.id, toolId)}
                  onToolInstructions={(id, name) => setToolInstructions({ id, name })}
                />
              )}

          {/* Content */}
          <Card 
            key={instructionLevel}
            className="border-0 bg-card shadow-card"
            data-tutorial="step-instructions"
          >
            <CardContent className="p-8">
              {instructionLoading ? (
                <div className="flex items-center justify-center py-8">
                  <div className="text-muted-foreground">Loading {instructionLevel === 'beginner' ? 'Beginner' : instructionLevel === 'intermediate' ? 'Intermediate' : 'Advanced'} content...</div>
                </div>
              ) : (
                renderContent(currentStep)
              )}
            </CardContent>
          </Card>

          {/* Photo Gallery - Show in celebration step */}
          {currentStep && currentStepIndex === allSteps.length - 1 && currentProjectRun && (
            <Card className="bg-gradient-to-br from-info/10 to-info/15 border-info/40 shadow-card">
              <CardHeader>
                <CardTitle className="flex items-center gap-2">
                  <Camera className="w-5 h-5 text-info" />
                  Before and after
                </CardTitle>
              </CardHeader>
              <CardContent className="space-y-4">
                <ProjectCloseComparison projectRun={currentProjectRun} />
                <Button 
                  onClick={() => setPhotoGalleryOpen(true)}
                  variant="outline"
                  className="w-full"
                >
                  <Camera className="w-4 h-4 mr-2" />
                  View Project Photos
                </Button>
              </CardContent>
            </Card>
          )}

          {/* Apps Section - Positioned prominently after content */}
          {(() => {
            // Ensure apps is always an array, even if it comes as a string or other type
            let apps = currentStep?.apps || [];
            if (typeof apps === 'string') {
              try {
                apps = JSON.parse(apps);
              } catch (e) {
                console.error('Failed to parse apps JSON for current step:', currentStep?.id, e);
                apps = [];
              }
            }
            if (!Array.isArray(apps)) {
              apps = [];
            }
            
            // Filter out any invalid app objects
            apps = apps.filter(app => app && app.id && app.appName);
            
            // Enrich apps with icon data from registry and overrides if missing
            apps = apps.map(app => {
              // Extract actionKey for lookup
              const actionKey = app.actionKey || app.id?.replace('app-', '');
              
              // Check for app override first (custom names/icons from database)
              const override = actionKey ? appOverrides.get(actionKey) : null;
              
              // Get base app from registry
              const nativeApp = actionKey ? getNativeAppById(actionKey) : null;
              
              // Build enriched app with priority: override > existing app data > native app > fallback
              return {
                ...app,
                icon: app.icon || override?.icon || nativeApp?.icon || 'Sparkles',
                appName: app.appName || override?.app_name || nativeApp?.appName || app.appName,
                description: app.description || override?.description || nativeApp?.description || app.description
              };
            });
            
            if (apps.length === 0) return null;
            
            return (
              <Card className="bg-gradient-to-br from-primary/5 to-primary/10 border-primary/20 shadow-card">
                <CardHeader className="pb-2">
                  <CardTitle className="flex items-center gap-2 text-xs font-medium">
                    <Sparkles className="w-3 h-3" />
                    Apps for This Step
                  </CardTitle>
                </CardHeader>
                <CardContent className="pt-2">
                  <CompactAppsSection
                    apps={apps}
                    onAppsChange={() => {}}
                    onAddApp={() => {}}
                    onLaunchApp={handleLaunchApp}
                    editMode={false}
                  />
                </CardContent>
              </Card>
            );
          })()}

          {/* Step Checklist */}
          {currentStep && currentStep.outputs?.length > 0 && (
            <Card className="border-0 bg-card shadow-card" data-tutorial="step-checklist">
              <CardContent className="p-6">
                <Accordion type="multiple" defaultValue={["step-checklist"]} className="w-full">
                  {(() => {
                    const qc = mergeQualityControlSettings(currentProjectRun?.quality_control_settings);
                    const stepOutputs = checkedOutputs[currentStep.id] || new Set();
                    const allOut = currentStep.outputs || [];
                    const required = allOut.filter((o) => isOutputInQualityScope(o, qc.require_all_outputs));
                    const optional = allOut.filter((o) => !isOutputInQualityScope(o, qc.require_all_outputs));
                    const requiredDone = required.filter((o) => stepOutputs.has(o.id)).length;
                    const isAllCompleted =
                      required.length === 0 ? true : requiredDone === required.length;
                    const badgeText =
                      optional.length === 0
                        ? `${requiredDone}/${required.length || allOut.length}`
                        : required.length === 0
                          ? `${optional.length} optional`
                          : `${requiredDone}/${required.length} req · ${optional.length} opt`;

                    const renderRow = (output: (typeof allOut)[0], optionalTag: boolean) => (
                      <div key={output.id} className="p-2.5 bg-background/50 rounded-lg">
                        <div className="flex items-start gap-2.5">
                          <Checkbox
                            id={`output-${output.id}`}
                            checked={stepOutputs.has(output.id)}
                            onCheckedChange={() => toggleOutputCheck(currentStep.id, output.id)}
                            className="mt-0.5"
                          />
                          <div className="flex-1">
                            <div className="flex flex-wrap items-center gap-2">
                              <div className="text-sm font-medium">{output.name}</div>
                              {optionalTag && (
                                <Badge variant="secondary" className="text-[10px]">
                                  Optional
                                </Badge>
                              )}
                              {output.type !== 'none' &&
                                ['major-aesthetics', 'performance-durability', 'safety'].includes(output.type) && (
                                  <Badge variant="outline" className="text-xs capitalize">
                                    {output.type.replace('-', ' ')}
                                  </Badge>
                                )}
                              <button
                                type="button"
                                onClick={() => {
                                  setSelectedOutput(output);
                                  setOutputPopupOpen(true);
                                }}
                                className="p-1 rounded-full hover:bg-muted transition-colors"
                                title="View output details"
                              >
                                <Info className="w-3 h-3 text-muted-foreground hover:text-primary" />
                              </button>
                            </div>
                            <div className="text-xs text-muted-foreground mt-1">{output.description}</div>
                          </div>
                        </div>
                      </div>
                    );

                    return (
                      <AccordionItem value="step-checklist">
                        <AccordionTrigger className="text-base font-semibold">
                          <div className="flex items-center gap-2">
                            <span>Step Checklist</span>
                            <Badge
                              variant={isAllCompleted ? 'default' : 'outline'}
                              className={isAllCompleted ? 'bg-success text-success-foreground text-xs' : 'text-xs'}
                            >
                              {badgeText}
                            </Badge>
                            {isAllCompleted && <CheckCircle className="w-4 h-4 text-success" />}
                          </div>
                        </AccordionTrigger>
                        <AccordionContent>
                          <div className="space-y-2.5 pt-2">
                            {required.map((output) => renderRow(output, false))}
                            {optional.length > 0 && (
                              <>
                                <p className="text-xs text-muted-foreground pt-1 font-medium">
                                  Optional outputs (not required to complete this step)
                                </p>
                                {optional.map((output) => renderRow(output, true))}
                              </>
                            )}
                            {stepRequiresPhotoForQc({
                              requirePhotosPerStep: qc.require_photos_per_step,
                              requirePhotosOnStandardPhases,
                              phaseIsStandard: getCurrentPhase()?.isStandard === true,
                            }) && (
                              <p className="text-xs text-warning-soft bg-warning-soft/10 border border-warning-soft/40 rounded-md px-2 py-1.5 mt-2">
                                Quality Control: add at least one photo tagged to this step before marking it
                                complete.
                              </p>
                            )}
                          </div>
                        </AccordionContent>
                      </AccordionItem>
                    );
                  })()}
                </Accordion>
              </CardContent>
            </Card>
          )}

          {/* Navigation */}
          <Card className="border-0 bg-card shadow-card">
            <CardContent className="p-6">
              <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap sm:items-center sm:justify-between" data-tutorial="navigation-buttons">
                <div className="flex flex-wrap items-center gap-2">
                  <Button 
                    onClick={handlePrevious} 
                    disabled={currentStepIndex === 0}
                    variant="outline"
                    size="sm"
                  >
                    <ChevronLeft className="w-4 h-4" />
                    Previous
                  </Button>
                  
                  <Button 
                    onClick={handleNext} 
                    disabled={currentStepIndex === allSteps.length - 1}
                    variant="outline"
                    size="sm"
                  >
                    Next
                    <ChevronRight className="w-4 h-4" />
                  </Button>
                </div>

                <div className="flex flex-wrap items-center gap-2" data-tutorial="photos-notes">
                  {/* Photo Upload and Note Upload Buttons - Always visible for current step */}
                  {currentStep && currentProjectRun && (
                    <>
                      <PhotoUpload
                        projectRunId={currentProjectRun.id}
                        projectId={currentProjectRun.projectId || null}
                        stepId={currentStep.id}
                        stepName={currentStep.step}
                        phaseId={currentStep.phaseId}
                        phaseName={currentStep.phaseName}
                        operationId={currentStep.operationId}
                        operationName={currentStep.operationName}
                        onPhotoUploaded={() => setStepPhotosRefreshNonce((n) => n + 1)}
                      />
                      <NoteUpload
                        projectRunId={currentProjectRun.id}
                        projectId={currentProjectRun.projectId || null}
                        stepId={currentStep.id}
                        stepName={currentStep.step}
                        phaseId={currentStep.phaseId}
                        phaseName={currentStep.phaseName}
                        operationId={currentStep.operationId}
                        operationName={currentStep.operationName}
                        onNoteAdded={() => {
                        }}
                      />
                    </>
                  )}

                  {currentStep && !isStepCompleted(completedSteps, currentStep.id, (currentStep as any).spaceId) && (
                    areAllOutputsCompleted(currentStep) ? (
                      currentStep.stepType === 'scaled' ? (
                        <Button 
                          onClick={() => {
                            setCurrentScaledStep({
                              id: currentStep.id,
                              title: currentStep.step
                            });
                            setScaledProgressDialogOpen(true);
                          }}
                          size="sm"
                          className="gradient-primary text-primary-foreground shadow-elegant hover:shadow-lg transition-smooth text-xs"
                        >
                          <CheckCircle className="w-4 h-4 mr-2" />
                          <span className="text-xs">Report Progress</span>
                        </Button>
                      ) : (
                        <Button 
                          onClick={handleStepComplete} 
                          size="sm"
                          className="gradient-primary text-primary-foreground shadow-elegant hover:shadow-lg transition-smooth text-xs"
                          data-tutorial="mark-complete"
                        >
                          <CheckCircle className="w-4 h-4 mr-2" />
                          <span className="text-xs">Mark Complete</span>
                        </Button>
                      )
                    ) : (
                      <>
                        <Button 
                          disabled 
                          variant="outline"
                          className="opacity-50 cursor-not-allowed text-xs text-muted-foreground" 
                          size="sm"
                          title={isMobile ? "Complete Step Checklist First" : undefined}
                        >
                          <CheckCircle className="w-4 h-4" />
                          {!isMobile && <span className="ml-2 text-xs text-muted-foreground">Complete Step Checklist First</span>}
                        </Button>
                        {guaranteeCovered && (
                          <Button
                            variant="outline"
                            size="sm"
                            className="text-xs text-warning-soft border-warning-soft/50"
                            onClick={() => setGateBypassConfirmOpen(true)}
                          >
                            Skip gate
                          </Button>
                        )}
                      </>
                    )
                  )}
                  
                  {/* Something Wrong? — rework triage */}
                  <Button 
                    variant="outline"
                    data-tutorial="report-issue" 
                    size="sm"
                    className="gap-2 text-xs"
                    title={isMobile ? "Something wrong?" : undefined}
                    onClick={() => setIssueReportOpen(true)}
                  >
                    <AlertTriangle className="w-4 h-4" />
                    {!isMobile && <span className="ml-2 text-xs">Something Wrong?</span>}
                  </Button>
                  {aiProjectHelpChatEnabled && (
                    <Button
                      variant="outline"
                      size="sm"
                      className="gap-2 text-xs"
                      title={isMobile ? "Ask AI" : undefined}
                      onClick={() => {
                        setHelpChatInitialMessage(null);
                        setProjectHelpChatOpen(true);
                      }}
                    >
                      <Sparkles className="w-4 h-4" />
                      {!isMobile && <span className="ml-2 text-xs">Ask AI</span>}
                    </Button>
                  )}
                </div>
              </div>
            </CardContent>
          </Card>

              </div>
            )}
            </div>
          </main>
        </div>
        </SidebarProvider>
      )}

      {/* Popups and Dialogs - Outside of sidebar/mobile view */}
      {/* Output Detail Popup */}
      {selectedOutput && (
        <OutputDetailPopup
          output={selectedOutput}
          isOpen={outputPopupOpen}
          qualityGoal={
            parseQualityGoalColumn(currentProjectRun?.initial_quality_goal) ??
            DEFAULT_QUALITY_GOAL
          }
          onClose={() => {
            setOutputPopupOpen(false);
            setSelectedOutput(null);
          }}
        />
      )}

      {/* Accountability Partner Message Popup */}
      <AccountabilityMessagePopup
        isOpen={accountabilityPopupOpen}
        onClose={() => setAccountabilityPopupOpen(false)}
        messageType={messageType}
        progress={progress}
        projectName={activeProject?.name}
      />
      {/* Phase Completion Popup - FIXED: Use stored completedPhase instead of getCurrentPhase() */}
      <PhaseCompletionPopup
        open={phaseCompletionOpen}
        onOpenChange={(open) => {
          setPhaseCompletionOpen(open);
        }}
        phase={completedPhase}
        checkedOutputs={checkedOutputs}
        onOutputToggle={toggleOutputCheck}
        onPhaseComplete={() => {
          setPhaseCompletionOpen(false);
          setCompletedPhase(null); // Clear stored phase
          setPhaseRatingOpen(true);
        }}
      />

      {/* Phase Rating Popup */}
      <PhaseRatingPopup
        open={phaseRatingOpen}
        onOpenChange={setPhaseRatingOpen}
        phaseName={currentCompletedPhaseName}
        onRatingSubmit={handlePhaseRatingSubmit}
        onReportIssue={handleReportIssueFromRating}
      />
      
      {/* Materials Selection Window (for regular shopping flow) */}
      <MaterialsSelectionWindow
        open={materialsSelectionOpen && !currentProjectRun}
        onOpenChange={setMaterialsSelectionOpen}
        project={currentProject}
        projectRun={currentProjectRun}
        completedSteps={completedSteps}
        onSelectionComplete={(selectedItems) => {
          setSelectedMaterialsForShopping(selectedItems);
          setMaterialsSelectionOpen(false);
          
          // Set "all items shopped for" output to not complete status
          if (currentProjectRun) {
            const updatedProjectRun = { ...currentProjectRun };
            
            // Find and update any "all items shopped for" outputs
            const processedPhases = updatedProjectRun.phases || [];
            processedPhases.forEach((phase, phaseIndex) => {
              if (phase.operations) {
                phase.operations.forEach((operation, opIndex) => {
                  if (operation.steps) {
                    operation.steps.forEach((step, stepIndex) => {
                      if (step.outputs) {
                        step.outputs.forEach((output, outputIndex) => {
                          if (output.name && output.name.toLowerCase().includes('all items shopped for')) {
                            const outputKey = `${phaseIndex}-${opIndex}-${stepIndex}-${outputIndex}`;
                            if (updatedProjectRun.completedSteps?.includes(outputKey)) {
                              updatedProjectRun.completedSteps = updatedProjectRun.completedSteps.filter(id => id !== outputKey);
                            }
                          }
                        });
                      }
                    });
                  }
                });
              }
            });
            
            updateProjectRun(updatedProjectRun);
          }
          
          // Open ordering window with selected items
          setOrderingWindowOpen(true);
        }}
      />

      {/* Materials Selection Dialog (for Course Correct -> new materials needed flow) */}
      <MaterialsSelectionDialog
        open={materialsSelectionOpen && !!currentProjectRun}
        onOpenChange={setMaterialsSelectionOpen}
        projectRun={currentProjectRun}
        onConfirm={(selectedMaterials, customMaterials) => {
          
          // Transform selected materials to match OrderingWindow format
          const materials = selectedMaterials.map(m => ({
            id: m.id,
            name: m.name,
            quantity: m.quantity,
            unit: m.unit,
            checked: true
          }));
          
          // Add custom materials
          customMaterials.forEach(m => {
            materials.push({
              id: m.id,
              name: m.name,
              quantity: m.quantity,
              unit: m.unit,
              checked: true
            });
          });
          
          setSelectedMaterialsForShopping({
            materials,
            tools: []
          });
          
          setMaterialsSelectionOpen(false);
          setOrderingWindowOpen(true);
        }}
      />
      
      {/* Ordering Window */}
      <OrderingWindow
        open={orderingWindowOpen}
        onOpenChange={(open) => {
          if (!open) {
            setShoppingChecklistExpandSettingsAccordion(false);
            setShoppingChecklistCollapseAllOnOpen(false);
          }
          setOrderingWindowOpen(open);
          if (!open) completePlanningWizardToolCloseCallback('shopping');
        }}
        expandSettingsAccordionWhenOpen={shoppingChecklistExpandSettingsAccordion}
        collapseAllAccordionSectionsOnOpen={shoppingChecklistCollapseAllOnOpen}
        project={currentProject}
        projectRun={currentProjectRun}
        userOwnedTools={userOwnedTools}
        completedSteps={completedSteps}
        selectedMaterials={selectedMaterialsForShopping}
        onOrderingComplete={() => {
          if (currentProjectRun) {
            const existing = currentProjectRun.shopping_checklist_data;
            void updateProjectRun({
              ...currentProjectRun,
              shopping_checklist_data: existing
                ? {
                    ...existing,
                    orderedItems: Array.isArray(existing.orderedItems) ? existing.orderedItems : [],
                    materialRiskLevel: existing.materialRiskLevel,
                    qualityTierPreference: existing.qualityTierPreference,
                    selectedAlternatives: existing.selectedAlternatives
                      ? existing.selectedAlternatives
                      : {},
                    unitPrices: existing.unitPrices ? existing.unitPrices : {},
                  }
                : shoppingPlanSeed(),
            });
          }
          // Mark the ordering step as complete
          if (currentStep && (currentStep.id === 'ordering-step-1' || currentStep.step === 'Tool & Material Ordering' || currentStep.phaseName === 'Ordering')) {
            setCompletedSteps(prev => new Set([...prev, currentStep.id]));
            
            // Check if this completes the ordering phase
            const currentPhase = getCurrentPhase();
            if (currentPhase && currentPhase.name === 'Ordering') {
              const phaseSteps = getAllStepsInPhase(currentPhase);
              const newCompletedSteps = new Set([...completedSteps, currentStep.id]);
              const isPhaseComplete = phaseSteps.every(step => newCompletedSteps.has(step.id));
              
              if (isPhaseComplete) {
                
                // CRITICAL FIX: Store completed phase BEFORE any navigation
                setCompletedPhase(currentPhase);
                setCurrentCompletedPhaseName(currentPhase.name);
                setPhaseCompletionOpen(true);
              }
            }
            
            // Move to next step if not at the end
            if (currentStepIndex < allSteps.length - 1) {
              handleNext();
            }
          }
          setShoppingChecklistExpandSettingsAccordion(false);
          setShoppingChecklistCollapseAllOnOpen(false);
          setOrderingWindowOpen(false);
          completePlanningWizardToolCloseCallback('shopping');
        }}
      />
      
      {/* Expert Help Window */}
      <ExpertHelpWindow
        isOpen={expertHelpOpen}
        onClose={() => {
          setExpertHelpOpen(false);
          setExpertEscalateContext(null);
          completePlanningWizardToolCloseCallback('expertSupport');
        }}
        onRequestUpgrade={() => {
          setExpertHelpOpen(false);
          setUpgradePromptFeature('Expert Support');
          setShowUpgradePrompt(true);
        }}
        escalateContext={expertEscalateContext}
      />

      {aiProjectHelpChatEnabled && (
        <ProjectHelpChatWindow
          isOpen={projectHelpChatOpen}
          onClose={() => {
            setProjectHelpChatOpen(false);
            setHelpChatInitialMessage(null);
          }}
          projectRunId={currentProjectRun?.id}
          templateProjectId={currentProjectRun?.projectId || workflowTemplateProject?.id}
          templateName={workflowTemplateProject?.name || currentProjectRun?.name}
          templateCategories={workflowTemplateProject?.category || currentProjectRun?.category}
          stepId={currentStep?.id}
          stepTitle={currentStep?.step}
          phaseId={getCurrentPhase()?.id}
          phaseName={getCurrentPhase()?.name}
          instructionLevel={currentProjectRun?.instruction_level_preference}
          initialMessage={helpChatInitialMessage}
          onEscalateToPro={
            isExpertSupportVisible
              ? (ctx) => {
                  setProjectHelpChatOpen(false);
                  setExpertEscalateContext(ctx);
                  setExpertHelpOpen(true);
                }
              : undefined
          }
        />
      )}

      <SomethingWrongDialog
        open={issueReportOpen}
        onOpenChange={setIssueReportOpen}
        userId={user?.id}
        projectRun={currentProjectRun}
        templateName={workflowTemplateProject?.name || currentProjectRun?.name}
        templateCategories={workflowTemplateProject?.category || currentProjectRun?.category}
        phaseId={getCurrentPhase()?.id}
        phaseName={getCurrentPhase()?.name}
        stepId={currentStep?.id}
        stepTitle={currentStep?.step}
        reworkTriggerStepId={currentStep ? reworkTriggerStepId(currentStep) : undefined}
        spaceId={(currentStep as { spaceId?: string } | null)?.spaceId}
        completedSteps={[...completedSteps]}
        updateProjectRun={updateProjectRun}
        setCompletedSteps={setCompletedSteps}
        guaranteeCovered={guaranteeCovered}
        onGuaranteeChanged={guarantee.refresh}
        onOpenUnplannedWork={() => setUnplannedWorkOpen(true)}
        onOpenShopping={() => setOrderingWindowOpen(true)}
        onOpenToolRentals={
          isToolRentalsVisible ? () => setToolRentalsOpen(true) : undefined
        }
        onOpenExpertHelp={
          isExpertSupportVisible ? () => setExpertHelpOpen(true) : undefined
        }
        onScheduleSlip={async () => {
          if (!currentProjectRun || !workflowTemplateProject) {
            toast.message('Schedule slip noted', {
              description: 'Open Schedule and set a timeline to see finish-date updates.',
            });
            return;
          }
          const previousLabel = estimatedFinishDate
            ? formatEstimatedFinishDate(estimatedFinishDate)
            : 'N/A';
          const delta = await applyScheduleSlip({
            projectRun: currentProjectRun,
            project: workflowTemplateProject,
            workflowPhases: workflowPhases || [],
            completedSteps,
            updateProjectRun,
            bufferDays: 2,
          });
          await refreshEstimatedFinishDate(true);
          if (delta) {
            toast.success('Schedule updated', {
              description: `${previousLabel} → ${delta.nextLabel}${
                delta.daysDelta != null
                  ? ` (${delta.daysDelta >= 0 ? '+' : ''}${delta.daysDelta}d)`
                  : ''
              }`,
            });
          }
        }}
        onAskAi={
          aiProjectHelpChatEnabled
            ? () => {
                setHelpChatInitialMessage(
                  currentStep?.step
                    ? `I'm stuck on step "${currentStep.step}". Please help me figure out what to do next.`
                    : `I'm stuck on this step. Please help me figure out what to do next.`
                );
                setProjectHelpChatOpen(true);
              }
            : undefined
        }
      />

      {toolInstructions && (
        <ToolInstructionsPopup
          open={!!toolInstructions}
          onOpenChange={(open) => !open && setToolInstructions(null)}
          toolId={toolInstructions.id}
          toolName={toolInstructions.name}
        />
      )}

      <ProjectVisualizerDialog
        open={projectVisualizerOpen}
        onOpenChange={setProjectVisualizerOpen}
        projectId={currentProjectRun?.projectId ?? null}
        projectName={currentProjectRun?.customProjectName ?? currentProjectRun?.name ?? ''}
        phases={workflowPhases}
        typicalProjectSize={(() => {
          const raw = currentProjectRun?.initial_sizing;
          if (raw == null || String(raw).trim() === '') return null;
          const size = Number(raw);
          return Number.isFinite(size) && size > 0 ? size : null;
        })()}
        scalingUnit={currentProjectRun?.scalingUnit ?? null}
        projectRunId={currentProjectRun?.id ?? null}
        runScoped
        planningWorkflowPresentation
      />

      {/* Unplanned Work Window */}
      <UnplannedWorkWindow
        isOpen={unplannedWorkOpen}
        onClose={() => setUnplannedWorkOpen(false)}
      />
      
      {/* Decision Rollup Window */}
      {activeProject && (
        <DecisionRollupWindow
          open={decisionRollupOpen}
          onOpenChange={setDecisionRollupOpen}
          phases={activeProject.phases || []}
          onPhasesUpdate={(updatedPhases) => {
            if (currentProjectRun) {
              updateProjectRun({
                ...currentProjectRun,
                phases: updatedPhases,
                updatedAt: new Date()
              });
            }
          }}
          mode={decisionRollupMode}
          title={
            decisionRollupMode === 'initial-plan' ? 'Initial Planning Decisions' :
            decisionRollupMode === 'final-plan' ? 'Final Planning Assessment' :
            'Unplanned Work Decisions'
          }
          onNavigateToStep={navigateToStep}
        />
      )}

      {/* Scope */}
      {projectCustomizerOpen && currentProjectRun && (
        <ProjectCustomizer
          open={projectCustomizerOpen}
          initialMeasurementTarget={scopeMeasurementTarget}
          onOpenChange={(open) => {
            setProjectCustomizerOpen(open);
            
            if (!open) {
              setScopeMeasurementTarget(null);
              setProjectCustomizerFromPlanningWizard(false);
              // Drop pending checkoff without completing (Cancel / dismiss).
              registerPlanningWizardToolCloseCallback('customizer');
            }
            
            // When customizer closes, check if shopping is needed
            if (!open && currentProjectRun) {
              // Store current tools/materials for shopping comparison
              const currentRequirements = extractProjectToolsAndMaterials(currentProjectRun);
              
              // Check if shopping is needed and mark ordering step incomplete if necessary
              markOrderingStepIncompleteIfNeeded(
                currentProjectRun,
                completedSteps,
                setCompletedSteps,
                previousToolsAndMaterials
              );
              
              // Update previous tools/materials for next comparison
              setPreviousToolsAndMaterials(currentRequirements);
            }
          }}
          currentProjectRun={currentProjectRun}
          mode={projectCustomizerMode}
          fromPlanningWizard={projectCustomizerFromPlanningWizard}
          onPlanningWizardComplete={() => {
            completePlanningWizardToolCloseCallback('customizer');
          }}
        />
      )}

      {/* Progress views (Gantt / Kanban) */}
      <ProgressViewsWindow
        open={progressViewsOpen}
        onOpenChange={setProgressViewsOpen}
        allSteps={allSteps}
        completedSteps={completedSteps}
        currentStepId={currentStep?.id}
        workflowPhases={workflowPhases}
        onStepClick={(stepIndex) => {
          if (stepIndex >= 0 && isKickoffComplete) {
            setCurrentStepIndex(stepIndex);
            setProgressViewsOpen(false);
          }
        }}
      />

      {/* Schedule */}
      {projectSchedulerOpen && currentProjectRun && (
        <ProjectScheduler
          open={projectSchedulerOpen}
          onOpenChange={(open) => {
            setProjectSchedulerOpen(open);
            if (!open) {
              completePlanningWizardToolCloseCallback('scheduler');
            }
          }}
          project={activeProject as Project}
          projectRun={currentProjectRun}
          onOpenScopeMeasurement={(target) => {
            setProjectSchedulerOpen(false);
            setScopeMeasurementTarget(target);
            setProjectCustomizerMode('initial-plan');
            setProjectCustomizerOpen(true);
          }}
        />
      )}

      {changeManagementOpen && (
        <ChangeManagementWindow
          open={changeManagementOpen}
          onOpenChange={setChangeManagementOpen}
          projectRun={currentProjectRun}
        />
      )}

      {/* Project Completion Popup */}
      {currentProjectRun && (
        <ProjectCompletionPopup
          isOpen={projectCompletionOpen}
          onClose={() => setProjectCompletionOpen(false)}
          projectName={currentProjectRun.name}
          onReturnToWorkshop={() => {
            setProjectCompletionOpen(false);
            setCurrentProjectRun(null);
            setViewMode('listing');
          }}
        />
      )}
      
      {/* Project Survey */}
      {currentProjectRun && (
        <ProjectSurvey
          isOpen={projectSurveyOpen}
          onClose={() => setProjectSurveyOpen(false)}
          projectName={currentProjectRun.name}
          onComplete={() => {
          }}
        />
      )}

      {/* Priorities window */}
      {activeProject && (
        <KeyCharacteristicsWindow
          open={keyCharacteristicsOpen}
          onOpenChange={setKeyCharacteristicsOpen}
          operations={activeProject.phases?.filter(phase => phase.name !== 'Kickoff').flatMap(phase => phase.operations) || []}
          currentStepId={currentStep?.id}
          stepRiskByStepId={stepRiskByStepId}
        />
      )}

      {/* Profile Manager */}
      <ProfileManager 
        open={showProfileManager}
        onOpenChange={setShowProfileManager}
      />

      {/* Tool Rentals Window */}
      <ToolRentalsWindow
        isOpen={toolRentalsOpen}
        onClose={() => {
          setToolRentalsOpen(false);
          completePlanningWizardToolCloseCallback('toolRentals');
        }}
      />

      <WasteRemovalWindow
        open={wasteRemovalOpen}
        onOpenChange={(open) => {
          setWasteRemovalOpen(open);
          if (!open) completePlanningWizardToolCloseCallback('wasteRemoval');
        }}
      />

      {/* Home Manager */}
      <HomeManager
        open={homeManagerOpen}
        onOpenChange={setHomeManagerOpen}
      />

      {/* Budget Window */}
      <ProjectBudgetingWindow
        open={projectBudgetingOpen}
        onOpenChange={(open) => {
          setProjectBudgetingOpen(open);
          if (!open) {
            completePlanningWizardToolCloseCallback('budget');
          }
        }}
      />

      <AfterActionReviewWindow
        open={afterActionReviewOpen}
        onOpenChange={(next) => {
          setAfterActionReviewOpen(next);
          if (!next) setAarProjectRun(null);
        }}
        projectRun={aarProjectRun}
      />

      {/* Project Performance Window */}
      <ProjectPerformanceWindow
        open={projectPerformanceOpen}
        onOpenChange={setProjectPerformanceOpen}
      />

      <CommunicationPlanWindow
        open={communicationPlanOpen}
        fromPlanningWizard={communicationPlanFromPlanningWizard}
        onOpenChange={(open) => {
          setCommunicationPlanOpen(open);
          if (!open) {
            setCommunicationPlanFromPlanningWizard(false);
            completePlanningWizardToolCloseCallback('communicationPlan');
          }
        }}
      />

      {/* Risk Management Window */}
      {currentProjectRun && (
        <RiskManagementWindow
          open={riskManagementOpen}
          onOpenChange={(open) => {
            setRiskManagementOpen(open);
            if (!open) {
              setRiskManagementPlanningPresentation(false);
              completePlanningWizardToolCloseCallback('risk');
            }
          }}
          projectRunId={currentProjectRun.id}
          mode="run"
          variant="risk-focus"
          planningWizardToolPresentation={riskManagementPlanningPresentation}
        />
      )}

      {/* Risk Dashboard (app grid). Mounted only while open so it reads nothing until asked. */}
      {currentProjectRun && riskDashboardOpen && (
        <RiskDashboardWindow
          open={riskDashboardOpen}
          onOpenChange={setRiskDashboardOpen}
          projectRunId={currentProjectRun.id}
          projectDisplayName={
            currentProjectRun.customProjectName?.trim() || currentProjectRun.name?.trim() || null
          }
        />
      )}

      {/* Quality (native app quality-check) */}
      <QualityCheckWindow
        open={qualityCheckOpen}
        onOpenChange={(open) => {
          if (!open) {
            setQualityCheckExpandSettingsAccordion(false);
          }
          setQualityCheckOpen(open);
          if (!open) completePlanningWizardToolCloseCallback('quality');
        }}
        expandSettingsAccordionWhenOpen={qualityCheckExpandSettingsAccordion}
        appTitle={qualityControlAppTitle}
        projectRun={currentProjectRun ?? undefined}
        updateProjectRun={updateProjectRun}
        steps={allSteps as any[]}
        completedSteps={completedSteps}
        checkedOutputs={checkedOutputs}
        onJumpToStep={(stepId, spaceId) => navigateToStepInstance(stepId, spaceId)}
        onToggleOutputComplete={toggleOutputCheck}
        userDisplayName={qualityControlPdfUserLabel}
        guarantee={guarantee}
        onStartRecovery={() => {
          setQualityCheckOpen(false);
          setIssueReportOpen(true);
        }}
      />

      <AssumptionsWindow
        open={assumptionsOpen}
        fromPlanningWizard={assumptionsFromPlanningWizard}
        onOpenChange={(open) => {
          setAssumptionsOpen(open);
          if (!open) {
            setAssumptionsFromPlanningWizard(false);
            // Drop pending checkoff without completing (Cancel / dismiss).
            registerPlanningWizardToolCloseCallback('assumptions');
          }
        }}
        onPlanningWizardComplete={() => {
          completePlanningWizardToolCloseCallback('assumptions');
        }}
      />

      <AlertDialog open={gateBypassConfirmOpen} onOpenChange={setGateBypassConfirmOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Skip this gate?</AlertDialogTitle>
            <AlertDialogDescription>
              Completing the step without its required checks or photo ends success guarantee
              coverage for this run. Coverage cannot be restored.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={gateBypassSaving}>Keep the gate</AlertDialogCancel>
            <AlertDialogAction
              disabled={gateBypassSaving}
              onClick={(e) => {
                e.preventDefault();
                void handleConfirmGateBypass();
              }}
            >
              Skip gate
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {/* Upgrade prompt when launching a paid app without subscription */}
      <UpgradePrompt open={showUpgradePrompt} onOpenChange={setShowUpgradePrompt} feature={upgradePromptFeature} />

      {/* Photo Gallery */}
      {currentProjectRun && (
        <PhotoGallery
          open={photoGalleryOpen}
          onOpenChange={setPhotoGalleryOpen}
          projectRunId={currentProjectRun.id}
          projectId={currentProjectRun.projectId || undefined}
          mode="user"
          title="My Project Photos"
        />
      )}

      {currentProjectRun && currentStep && (
        <PhotoUpload
          projectRunId={currentProjectRun.id}
          projectId={currentProjectRun.projectId || null}
          stepId={currentStep.id}
          stepName={currentStep.step}
          phaseId={currentStep.phaseId}
          phaseName={currentStep.phaseName}
          operationId={currentStep.operationId}
          operationName={currentStep.operationName}
          showButton={false}
          open={mobilePhotoUploadOpen}
          onOpenChange={setMobilePhotoUploadOpen}
          onPhotoUploaded={() => setStepPhotosRefreshNonce((n) => n + 1)}
        />
      )}

      <WorkflowVideosDialog
        open={workflowVideosOpen}
        onOpenChange={setWorkflowVideosOpen}
        title={
          currentProjectRun?.customProjectName ||
          currentProjectRun?.name ||
          activeProject?.name ||
          'Project videos'
        }
        loading={workflowVideosLoading}
        items={workflowVideosItems}
      />

      {/* Notes Gallery */}
      {currentProjectRun && (
        <NotesGallery
          open={notesGalleryOpen}
          onOpenChange={setNotesGalleryOpen}
          projectRunId={currentProjectRun.id}
          projectId={currentProjectRun.projectId || undefined}
          mode="user"
          title="Project Notes"
          initialStepId={notesGalleryInitialStepId}
        />
      )}

      {/* Post-Kickoff Notification */}
      <PostKickoffNotification
        open={showPostKickoffNotification}
        onOpenChange={setShowPostKickoffNotification}
        onDontShowAgain={(dontShow) => {
          setDontShowPostKickoffNotification(dontShow);
        }}
      />

      {/* Scaled Step Progress Dialog */}
      {currentScaledStep && currentProjectRun && (
        <ScaledStepProgressDialog
          open={scaledProgressDialogOpen}
          onOpenChange={setScaledProgressDialogOpen}
          projectRunId={currentProjectRun.id}
          stepId={currentScaledStep.id}
          stepTitle={currentScaledStep.title}
          scalingUnit={currentProjectRun.scalingUnit}
          onProgressComplete={handleStepComplete}
        />
      )}
    </>
  );
}