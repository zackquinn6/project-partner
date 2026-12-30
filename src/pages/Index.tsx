import React, { useState, useEffect, useCallback, useRef } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { useAuth } from '@/contexts/AuthContext';
import { useGuest } from '@/contexts/GuestContext';
import { useMembership } from '@/contexts/MembershipContext';
import { useProject } from '@/contexts/ProjectContext';
import { useUserRole } from '@/hooks/useUserRole';
import { useProjectOwner } from '@/hooks/useProjectOwner';
import { useIsMobile } from '@/hooks/use-mobile';
import Navigation from "@/components/Navigation";
import Home from "@/components/Home";
import { AdminView } from "@/components/AdminView";
import { PreSignInNavigation } from '@/components/PreSignInNavigation';
import EditWorkflowView from "@/components/EditWorkflowView";
import UserView from "@/components/UserView";
import { ProjectNavigationErrorBoundary } from "@/components/ProjectNavigationErrorBoundary";
import ProjectCatalog from "@/components/ProjectCatalog";
import { Loader2 } from 'lucide-react';
import { toast } from 'sonner';
import { MobileOptimizedHome } from '@/components/MobileOptimizedHome';
import { MobileBottomNav } from '@/components/MobileBottomNav';
import { MobileProjectListing } from '@/components/MobileProjectListing';
import { ToolRentalsWindow } from '@/components/ToolRentalsWindow';
import { ContractorFinderWindow } from '@/components/ContractorFinderWindow';
import { CommunityPostsWindow } from '@/components/CommunityPostsWindow';
import { AIRepairWindow } from '@/components/AIRepairWindow';
import { HomeManager } from '@/components/HomeManager';
import { HomeMaintenanceWindow } from '@/components/HomeMaintenanceWindow';
import { ToolsMaterialsLibraryView } from '@/components/ToolsMaterialsLibraryView';
import ProfileManager from '@/components/ProfileManager';
import { ExpertHelpWindow } from '@/components/ExpertHelpWindow';
import { HomeTaskList } from '@/components/HomeTaskList';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { KeyCharacteristicsExplainer } from '@/components/KeyCharacteristicsExplainer';
import { Button } from '@/components/ui/button';
import { useLiabilityAcceptance } from '@/hooks/useLiabilityAcceptance';
import { useGlobalPublicSettings } from '@/hooks/useGlobalPublicSettings';
import { useAiFeatureSettings } from '@/hooks/useAiFeatureSettings';
import { usePartnerAppSettings } from '@/hooks/usePartnerAppSettings';
import { LiabilityAgreementDialog } from '@/components/LiabilityAgreementDialog';
import { RiskFocusLauncherDialog } from '@/components/RiskFocusLauncher';
import { RiskManagementWindow } from '@/components/RiskManagementWindow';
import { RiskDashboardWindow } from '@/components/RiskDashboardWindow';
import { isRiskDimension, type RiskDimension } from '@/utils/riskDimensions';
import type { ProjectRun } from '@/interfaces/ProjectRun';
import { isRiskFocusRun } from '@/utils/projectRunRiskFocus';
import { UpgradePrompt } from '@/components/UpgradePrompt';
import { ProjectPortfolioRemindersDialog } from '@/components/ProjectPortfolioRemindersDialog';
import { hasOpenToolioSyncIntent, markOpenToolioSync } from '@/utils/toolioDeepLinks';

// Force rebuild to clear cache

/** True when this page load was a full reload (F5 / refresh). Used to avoid restoring `history.state` (e.g. `view: 'user'` from UserView) so refresh lands on My Workshop. */
function isPageReload(): boolean {
  if (typeof window === 'undefined') return false;
  const nav = performance.getEntriesByType?.('navigation')?.[0] as PerformanceNavigationTiming | undefined;
  if (nav) return nav.type === 'reload';
  const legacy = (performance as unknown as { navigation?: { type: number } }).navigation;
  return legacy?.type === 1;
}

type IndexLocationState = {
  view?: string;
  mobileView?: string;
  projectRunId?: string;
  openRequests?: boolean;
};

function initialCurrentViewFromLocation(state: unknown): 'home' | 'admin' | 'user' | 'editWorkflow' {
  const v = (state as IndexLocationState)?.view;
  // Do not trust history.state for admin; only handleAdminAccess may enter that view.
  if (v === 'user' || v === 'editWorkflow') return v;
  return 'home';
}

function initialMobileViewFromLocation(
  state: unknown,
  isMobile: boolean
): 'home' | 'projects' | 'workflow' | 'catalog' | 'tasks' {
  const st = state as IndexLocationState;
  const mv = st?.mobileView;
  if (mv === 'projects' || mv === 'workflow' || mv === 'catalog' || mv === 'tasks') return mv;
  if (isMobile && typeof st?.projectRunId === 'string' && st.projectRunId.length > 0 && st?.view === 'user') {
    return 'workflow';
  }
  return 'home';
}

const PP_INITIAL_ENTRY_PATH_KEY = 'pp_initial_entry_path';

/** One-time workshop reset per JS document (survives Index unmount when leaving for `/projects`). */
let indexWorkshopReloadResetApplied = false;

const Index = () => {
  // ALL HOOKS MUST BE CALLED FIRST - BEFORE ANY CONDITIONAL RETURNS
  const { user } = useAuth();
  const { isGuest } = useGuest();
  const { hasProjectsTier, hasRiskRadarTier, loading: membershipLoading } = useMembership();
  const { projectCatalogEnabled, guestModeEnabled } = useGlobalPublicSettings();
  const { aiRepairEnabled } = useAiFeatureSettings();
  const { isExpertSupportVisible, isToolRentalsVisible } = usePartnerAppSettings();
  const {
    accepted: liabilityAccepted,
    error: liabilityError,
    loading: liabilityLoading,
    refetch: refetchLiability,
  } = useLiabilityAcceptance();
  const { isAdmin, loading: roleLoading } = useUserRole();
  const { hasProjectOwnerRole, loading: ownerLoading } = useProjectOwner();
  const showAdminPanel = isAdmin || hasProjectOwnerRole;
  const adminAccessLoading = roleLoading || ownerLoading;
  const { setCurrentProject, setCurrentProjectRun, currentProject, currentProjectRun, projects, projectRuns, updateProjectRun } = useProject();
  const navigate = useNavigate();
  const location = useLocation();
  const isMobile = useIsMobile();
  const [currentView, setCurrentView] = useState<'home' | 'admin' | 'user' | 'editWorkflow'>(() =>
    initialCurrentViewFromLocation(location.state)
  );
  const [mobileView, setMobileView] = useState<'home' | 'projects' | 'workflow' | 'catalog' | 'tasks'>(() =>
    initialMobileViewFromLocation(location.state, isMobile)
  );
  const [resetUserView, setResetUserView] = useState(false);
  const [forceListingMode, setForceListingMode] = useState(false);
  const [mobileActiveTab, setMobileActiveTab] = useState<'home' | 'projects' | 'tasks' | 'profile' | 'help' | 'expert'>('home');
  const [mobileUpgradeOpen, setMobileUpgradeOpen] = useState(false);
  const [mobileUpgradeFeature, setMobileUpgradeFeature] = useState('Projects membership');

  // Modal states - moved from Navigation to work on both mobile and desktop
  const [showKCExplainer, setShowKCExplainer] = useState(false);
  const [isHomeManagerOpen, setIsHomeManagerOpen] = useState(false);
  const [isHomeMaintenanceOpen, setIsHomeMaintenanceOpen] = useState(false);
  const [isCommunityPostsOpen, setIsCommunityPostsOpen] = useState(false);
  const [isToolRentalsOpen, setIsToolRentalsOpen] = useState(false);
  const [isAIRepairOpen, setIsAIRepairOpen] = useState(false);
  const [isContractorFinderOpen, setIsContractorFinderOpen] = useState(false);
  const [isExpertHelpOpen, setIsExpertHelpOpen] = useState(false);
  const [isProfileOpen, setIsProfileOpen] = useState(false);
  const [isToolsLibraryGridOpen, setIsToolsLibraryGridOpen] = useState(false);
  const [isHomeTaskListOpen, setIsHomeTaskListOpen] = useState(false);
  const [isRiskFocusLauncherOpen, setIsRiskFocusLauncherOpen] = useState(false);
  /** Risk Radar: full-screen register only (no workflow); set after Start from launcher. */
  const [riskFocusRegisterRunId, setRiskFocusRegisterRunId] = useState<string | null>(null);
  /** Risk Dashboard: the run whose component lights were clicked, and which component. */
  const [riskDashboardRunId, setRiskDashboardRunId] = useState<string | null>(null);
  const [riskDashboardDimension, setRiskDashboardDimension] = useState<RiskDimension | null>(null);
  const [portfolioRemindersOpen, setPortfolioRemindersOpen] = useState(false);
  /** Deep-link from Toolio "Approve in Project Partner" → open Toolio Sync, not only Admin. */
  const [openToolioSync, setOpenToolioSync] = useState(false);

  // CRITICAL: All hooks must be at the top - before any conditional logic
  const handleMobileProjectSelect = useCallback(
    (project: any) => {

      if ('progress' in project) {
        const run = project as ProjectRun;
        if (!run.isManualEntry) {
          if (isRiskFocusRun(run)) {
            if (!membershipLoading && !hasRiskRadarTier) {
              setMobileUpgradeFeature('Risk Radar');
              setMobileUpgradeOpen(true);
              return;
            }
          } else if (!membershipLoading && !hasProjectsTier) {
            setMobileUpgradeFeature('Projects membership');
            setMobileUpgradeOpen(true);
            return;
          }
        }
        if (isRiskFocusRun(run)) {
          setRiskFocusRegisterRunId(run.id);
          return;
        }
        const runToOpen: ProjectRun =
          run.status === 'not-a-fit'
            ? { ...run, status: 'not-started', updatedAt: new Date() }
            : run;
        if (run.status === 'not-a-fit') {
          void updateProjectRun(runToOpen);
        }
        setCurrentProjectRun(runToOpen);
        setMobileView('workflow');
        setCurrentView('user');
        setResetUserView(false);
        setForceListingMode(false);
      } else {
        if (!membershipLoading && !hasProjectsTier) {
          setMobileUpgradeFeature('Projects membership');
          setMobileUpgradeOpen(true);
          return;
        }
        setCurrentProject(project);
        setMobileView('workflow');
        setCurrentView('user');
      }
    },
    [
      setCurrentProjectRun,
      setCurrentProject,
      updateProjectRun,
      hasProjectsTier,
      hasRiskRadarTier,
      membershipLoading,
    ]
  );

  useEffect(() => {
    if (!projectCatalogEnabled && mobileView === 'catalog') {
      setMobileView('projects');
    }
  }, [projectCatalogEnabled, mobileView]);

  useEffect(() => {
    const openPortfolioReminders = () => setPortfolioRemindersOpen(true);
    window.addEventListener('open-portfolio-reminders', openPortfolioReminders);
    return () =>
      window.removeEventListener('open-portfolio-reminders', openPortfolioReminders);
  }, []);

  // Removed debug logging - no longer tracking duplicate modals

  // Handle navigation state changes (including view parameter).
  // projectRuns is intentionally omitted from this effect's deps: it changes on every refetch and would
  // re-apply stale location.state.view. Deferred run binding uses a separate effect below.
  useEffect(() => {
    // Full reload (F5) on My Workshop `/` only: clear stale history state once. If the user reloaded on `/projects`
    // or is returning from the catalog with `navigate('/', { state })`, do NOT return early — apply location.state.
    if (isPageReload()) {
      let initialEntryPath = '';
      try {
        initialEntryPath =
          typeof sessionStorage !== 'undefined'
            ? sessionStorage.getItem(PP_INITIAL_ENTRY_PATH_KEY) ?? ''
            : '';
      } catch {
        initialEntryPath = '';
      }
      const reloadLandedOnWorkshop = initialEntryPath === '/' || initialEntryPath === '';

      if (reloadLandedOnWorkshop && !indexWorkshopReloadResetApplied) {
        indexWorkshopReloadResetApplied = true;
        setCurrentView('home');
        setForceListingMode(false);
        setResetUserView(false);
        setCurrentProjectRun(null);
        setCurrentProject(null);
        navigate('/', { replace: true, state: {} });
        const openFromStorage =
          typeof sessionStorage !== 'undefined' && sessionStorage.getItem('openTaskList') === '1';
        if (openFromStorage) {
          if (isMobile) {
            setMobileView('tasks');
            setMobileActiveTab('tasks');
          } else {
            setIsHomeTaskListOpen(true);
          }
          sessionStorage.removeItem('openTaskList');
        } else {
          setMobileView('home');
          setMobileActiveTab('home');
        }
        return;
      }
    }

    const openFromState = location.state?.openTaskList === true;
    const openFromStorage = typeof sessionStorage !== 'undefined' && sessionStorage.getItem('openTaskList') === '1';
    if (openFromState || openFromStorage) {
      if (isMobile) {
        setMobileView('tasks');
        setMobileActiveTab('tasks');
      } else {
        setIsHomeTaskListOpen(true);
      }
      if (openFromStorage) sessionStorage.removeItem('openTaskList');
      if (openFromState) {
        navigate(location.pathname, { state: { ...location.state, openTaskList: undefined }, replace: true });
      }
    }
    if (location.state?.view) {
      const nextView = location.state.view as 'home' | 'admin' | 'user' | 'editWorkflow';
      if (nextView === 'admin' && adminAccessLoading) {
        // Wait for roles before deciding admin access; avoid false denials after Toolio handoff.
      } else if (nextView === 'admin' && !showAdminPanel) {
        setCurrentView('home');
      } else if (nextView === 'admin' || nextView === 'user' || nextView === 'editWorkflow' || nextView === 'home') {
        setCurrentView(nextView);
      }

      // Opening a specific project (e.g. from catalog) → go to kickoff, not dashboard
      if (location.state.projectRunId) {
        setForceListingMode(false);
        setResetUserView(false);
        const run = projectRuns.find((r) => r.id === location.state.projectRunId);
        if (run) {
          setCurrentProjectRun(run);
        }
      }

      // Mobile: open workflow (kickoff) immediately when coming from catalog
      if (location.state.projectRunId && isMobile) {
        // Always open workflow when projectRunId is in state; UserView will fetch run by ID if needed
        setMobileView('workflow');
      }
      
      if (location.state.resetToListing) {
        setResetUserView(true);
        setForceListingMode(true);
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [location.state, location.pathname, isMobile, setCurrentProjectRun, setCurrentProject, navigate, showAdminPanel, adminAccessLoading]);

  // When project runs arrive after navigation (or refetch), sync current run from history without re-driving view from stale state.
  useEffect(() => {
    if (forceListingMode) return;
    const st = location.state as IndexLocationState | undefined;
    if (st?.view !== 'user' || typeof st.projectRunId !== 'string' || st.projectRunId.length === 0) return;
    const run = projectRuns.find((r) => r.id === st.projectRunId);
    if (run) setCurrentProjectRun(run);
  }, [forceListingMode, location.state, projectRuns, setCurrentProjectRun]);

  // Prevent constant re-renders by memoizing navigation handlers
  const [hasHandledInitialState, setHasHandledInitialState] = useState(false);

  // Listen for edit workflow navigation event
  useEffect(() => {
    if (isPageReload()) return;
    // Only handle state changes once per location change
    if (location.state?.view && !hasHandledInitialState) {
      const nextView = location.state.view as 'home' | 'admin' | 'user' | 'editWorkflow';
      if (nextView === 'admin' && adminAccessLoading) {
        return;
      }
      if (nextView === 'admin' && !showAdminPanel) {
        setCurrentView('home');
      } else if (nextView === 'admin' || nextView === 'user' || nextView === 'editWorkflow' || nextView === 'home') {
        setCurrentView(nextView);
      }
      
      // Handle mobile view state
      if (location.state.mobileView && isMobile) {
        setMobileView(location.state.mobileView);
      }
      
      if (location.state.resetToListing) {
        setResetUserView(true);
        setForceListingMode(true);
      }
      setHasHandledInitialState(true);
    }
  }, [location.state, hasHandledInitialState, isMobile, showAdminPanel, adminAccessLoading]);

  // Reset handled state when location changes
  useEffect(() => {
    setHasHandledInitialState(false);
  }, [location.pathname]);

  // Add event listeners for modal windows (works on both mobile and desktop)
  useEffect(() => {
    const handleHomeManagerEvent = (event: Event) => {
      event.stopPropagation();
      setIsHomeManagerOpen(true);
    };

    const handleHomeMaintenanceEvent = (event: Event) => {
      event.stopPropagation();
      setIsHomeMaintenanceOpen(true);
    };

    const handleProfileManagerEvent = (event: Event) => {
      event.stopPropagation();
      setIsProfileOpen(true);
    };

    const handleCommunityPostsEvent = (event: Event) => {
      event.stopPropagation();
      setIsCommunityPostsOpen(true);
    };

    const handleToolRentalsEvent = (event: Event) => {
      event.stopPropagation();
      if (!isToolRentalsVisible) return;
      setIsToolRentalsOpen(true);
    };


    const handleAIRepairEvent = (event: Event) => {
      event.stopPropagation();
      if (!aiRepairEnabled) return;
      setIsAIRepairOpen(true);
    };

    const handleContractorFinderEvent = (event: Event) => {
      event.stopPropagation();
      setIsContractorFinderOpen(true);
    };

    const handleExpertHelpEvent = (event: Event) => {
      event.stopPropagation();
      if (!isExpertSupportVisible) return;
      setIsExpertHelpOpen(true);
    };

    const handleToolsLibraryGridEvent = (event: Event) => {
      event.stopPropagation();
      setIsToolsLibraryGridOpen(true);
    };

    const handleHomeTaskListEvent = (event: Event) => {
      event.stopPropagation();
      if (isMobile) {
        setMobileView('tasks');
        setMobileActiveTab('tasks');
      } else {
        setIsHomeTaskListOpen(true);
      }
    };

    // Add event listeners
    window.addEventListener('show-home-manager', handleHomeManagerEvent);
    window.addEventListener('show-home-maintenance', handleHomeMaintenanceEvent);
    window.addEventListener('open-profile-manager', handleProfileManagerEvent);
    window.addEventListener('show-community-posts', handleCommunityPostsEvent);
    window.addEventListener('show-tool-rentals', handleToolRentalsEvent);
    window.addEventListener('show-user-tools-materials', handleToolsLibraryGridEvent);
    window.addEventListener('show-tools-materials-editor', handleToolsLibraryGridEvent);
    window.addEventListener('show-ai-repair', handleAIRepairEvent);
    window.addEventListener('show-contractor-finder', handleContractorFinderEvent);
    window.addEventListener('show-expert-help', handleExpertHelpEvent);
    window.addEventListener('show-tools-library-grid', handleToolsLibraryGridEvent);
    window.addEventListener('show-home-task-list', handleHomeTaskListEvent);

    const handleOpenRiskFocusLauncher = (event: Event) => {
      event.stopPropagation();
      setIsRiskFocusLauncherOpen(true);
    };
    window.addEventListener('open-risk-focus-launcher', handleOpenRiskFocusLauncher);

    const handleOpenRiskFocusRegisterForRun = (event: Event) => {
      const ce = event as CustomEvent<{ projectRunId?: string }>;
      const id = ce.detail?.projectRunId;
      if (id) setRiskFocusRegisterRunId(id);
    };
    window.addEventListener('open-risk-focus-register-for-run', handleOpenRiskFocusRegisterForRun);

    const handleOpenRiskDashboard = (event: Event) => {
      const detail = (event as CustomEvent).detail as
        | { projectRunId?: string; dimension?: unknown }
        | undefined;
      if (!detail?.projectRunId) return;
      setRiskDashboardDimension(isRiskDimension(detail.dimension) ? detail.dimension : null);
      setRiskDashboardRunId(detail.projectRunId);
    };
    window.addEventListener('open-risk-dashboard', handleOpenRiskDashboard);

    return () => {
      window.removeEventListener('show-home-manager', handleHomeManagerEvent);
      window.removeEventListener('show-home-maintenance', handleHomeMaintenanceEvent);
      window.removeEventListener('open-profile-manager', handleProfileManagerEvent);
      window.removeEventListener('show-community-posts', handleCommunityPostsEvent);
      window.removeEventListener('show-tool-rentals', handleToolRentalsEvent);
      window.removeEventListener('show-user-tools-materials', handleToolsLibraryGridEvent);
      window.removeEventListener('show-tools-materials-editor', handleToolsLibraryGridEvent);
      window.removeEventListener('show-ai-repair', handleAIRepairEvent);
      window.removeEventListener('show-contractor-finder', handleContractorFinderEvent);
      window.removeEventListener('show-expert-help', handleExpertHelpEvent);
      window.removeEventListener('show-tools-library-grid', handleToolsLibraryGridEvent);
      window.removeEventListener('show-home-task-list', handleHomeTaskListEvent);
      window.removeEventListener('open-risk-focus-launcher', handleOpenRiskFocusLauncher);
      window.removeEventListener('open-risk-focus-register-for-run', handleOpenRiskFocusRegisterForRun);
      window.removeEventListener('open-risk-dashboard', handleOpenRiskDashboard);
    };
  }, [isMobile, aiRepairEnabled, isToolRentalsVisible, isExpertSupportVisible]);

  // Listen for force-project-dashboard-listing event - CRITICAL for Project Dashboard button
  useEffect(() => {
    const handleForceProgressBoardListing = () => {
      setCurrentProjectRun(null);
      setCurrentProject(null);
      setResetUserView(true);
      setForceListingMode(true);
      setCurrentView('user');
      // Align with handleProjectsView: clear projectRunId from history so UserView opens listing, not a stale run
      navigate('/', { replace: true, state: { view: 'user' } });
    };

    window.addEventListener('force-project-dashboard-listing', handleForceProgressBoardListing);
    return () => window.removeEventListener('force-project-dashboard-listing', handleForceProgressBoardListing);
  }, [setCurrentProjectRun, setCurrentProject, navigate]);

  // Leaving the project workspace clears listing-only flags so we do not auto-reopen the dashboard on next visit
  useEffect(() => {
    if (currentView !== 'user') {
      setForceListingMode(false);
      setResetUserView(false);
    }
  }, [currentView]);

  // Listen for clear reset flags event and sync with Index
  useEffect(() => {
    const handleClearResetFlags = () => {
      setResetUserView(false);
      setForceListingMode(false);
      
      // Broadcast to MobileProjectListing
      window.dispatchEvent(new CustomEvent('update-reset-flags', {
        detail: { resetUserView: false, forceListingMode: false }
      }));
    };

    window.addEventListener('clear-reset-flags', handleClearResetFlags);
    return () => window.removeEventListener('clear-reset-flags', handleClearResetFlags);
  }, []);

  // Listen for edit workflow navigation event
  useEffect(() => {
    const handleEditWorkflowNavigation = () => {
      // Only switch to edit workflow view if we're in admin mode
      // This prevents accidental triggering when opening project runs
      if (currentView === 'admin' || isAdmin) {
        setCurrentView('editWorkflow');
        navigate('/', { replace: true, state: { view: 'editWorkflow' } });
      } else {
        console.warn('⚠️ Index: Ignoring edit workflow navigation (not in admin mode)');
      }
    };

    const handleKickoffNavigation = (event: CustomEvent) => {
      const { projectRunId } = event.detail;
      navigate('/', {
        state: {
          view: 'user',
          projectRunId: projectRunId
        }
      });
    };

    // Only keep mobile-specific handlers that Navigation.tsx doesn't handle
    const handleShowKCExplainer = () => {
      setShowKCExplainer(true);
    };

    // Mobile-specific projects navigation (Navigation.tsx only handles desktop)
    const handleProjectsNavigationMobile = () => {
      if (!isMobile) return;
      handleProjectsView();
    };

    const handleProfileNavigation = () => {
      // Let Navigation.tsx handle this
      window.dispatchEvent(new CustomEvent('open-profile-manager'));
    };

    const handleToolLibraryNavigation = (event: Event) => {
      event.stopPropagation();
      // Set the view to user to ensure the Navigation component can handle it
      setCurrentView('user');
    };

    const handleAdminPanelNavigation = () => {
      handleAdminAccess();
    };

    window.addEventListener('navigate-to-edit-workflow', handleEditWorkflowNavigation);
    window.addEventListener('navigate-to-kickoff', handleKickoffNavigation as EventListener);
    // Mobile-specific projects navigation (Navigation.tsx handles desktop)
    if (isMobile) {
      window.addEventListener('navigate-to-projects', handleProjectsNavigationMobile);
    }
    window.addEventListener('show-profile', handleProfileNavigation);
    window.addEventListener('show-tools-materials', handleToolLibraryNavigation);
    window.addEventListener('show-admin-panel', handleAdminPanelNavigation);
    
    // Only add mobile-specific event listeners that Navigation.tsx doesn't handle
    window.addEventListener('show-kc-explainer', handleShowKCExplainer);
    
    return () => {
      window.removeEventListener('navigate-to-edit-workflow', handleEditWorkflowNavigation);
      window.removeEventListener('navigate-to-kickoff', handleKickoffNavigation as EventListener);
      // Clean up mobile projects listener
      if (isMobile) {
        window.removeEventListener('navigate-to-projects', handleProjectsNavigationMobile);
      }
      window.removeEventListener('show-profile', handleProfileNavigation);
      window.removeEventListener('show-tools-materials', handleToolLibraryNavigation);
      window.removeEventListener('show-admin-panel', handleAdminPanelNavigation);
      
      // Clean up mobile-specific listeners
      window.removeEventListener('show-kc-explainer', handleShowKCExplainer);
    };
  }, [isMobile, navigate, currentProjectRun, currentView, isAdmin]);

  // Define functions BEFORE they are used in useEffect
  const handleProjectsView = () => {
    setCurrentProjectRun(null);
    setCurrentProject(null);
    setResetUserView(true);
    setForceListingMode(true);
    setCurrentView('user');
    
    // Set mobile view for mobile devices
    if (isMobile) {
      setMobileView('projects');
    }
    
    // Clear projectRunId so UserView cannot restore the last open project
    navigate('/', { replace: true, state: { view: 'user' } });
  };

  const handleAdminAccess = () => {
    if (showAdminPanel) {
      setCurrentView('admin');
      navigate('/', { replace: true, state: { view: 'admin' } });
    } else {
      toast.error('Access denied. Admin or Project Owner role required.');
    }
  };

  // Never leave currentView on admin when the user lacks the role (e.g. forged history.state).
  useEffect(() => {
    if (adminAccessLoading) return;
    if (currentView === 'admin' && !showAdminPanel) {
      setCurrentView('home');
      navigate('/', { replace: true, state: { view: 'home' } });
    }
  }, [currentView, showAdminPanel, adminAccessLoading, navigate]);

  // Toolio "Approve in Project Partner" → /auth?return=admin-requests or /?requests=1
  useEffect(() => {
    const st = location.state as IndexLocationState | undefined;
    const openRequests =
      st?.openRequests === true ||
      new URLSearchParams(location.search).get('requests') === '1' ||
      hasOpenToolioSyncIntent();
    if (!openRequests) return;
    // Role hooks start as false; wait until loaded or admins get a false denial after Toolio sign-in.
    if (adminAccessLoading) return;
    if (!isAdmin) {
      toast.error('Access denied. Admin role required to open Toolio Sync.');
      navigate('/', { replace: true, state: { view: 'home' } });
      return;
    }
    markOpenToolioSync();
    setOpenToolioSync(true);
    setCurrentView('admin');
  }, [location.state, location.search, adminAccessLoading, isAdmin, navigate]);

  useEffect(() => {
    if (!user) {
      document.title = 'Project Partner';
    }
  }, [user]);

  useEffect(() => {
    const params = new URLSearchParams(location.search);
    if (!params.has('code') || !user) return;
    params.delete('code');
    params.delete('state');
    const next = params.toString();
    navigate(`${location.pathname}${next ? `?${next}` : ''}`, { replace: true });
  }, [user, location.pathname, location.search, navigate]);

  useEffect(() => {
    const onMobileAdmin = () => {
      if (showAdminPanel) {
        setCurrentView('admin');
        navigate('/', { replace: true, state: { view: 'admin' } });
      } else {
        toast.error('Access denied. Admin or Project Owner role required.');
      }
    };
    window.addEventListener('open-admin-panel-mobile', onMobileAdmin);
    return () => window.removeEventListener('open-admin-panel-mobile', onMobileAdmin);
  }, [showAdminPanel, navigate]);

  // CONDITIONAL LOGIC AFTER ALL HOOKS
  // Show Home component as landing page for non-authenticated users
  if (!user) {
    return <Home onViewChange={() => {}} />;
  }

  // Block app until usage agreement is accepted (after redirect post-signup)
  if (liabilityLoading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-background">
        <Loader2 className="h-10 w-10 animate-spin text-muted-foreground" />
      </div>
    );
  }
  if (liabilityError) {
    return (
      <div className="min-h-screen flex flex-col items-center justify-center gap-3 bg-background p-4 text-center">
        <p role="alert" className="text-sm text-destructive">
          Your usage agreement could not be checked: {liabilityError}
        </p>
        <Button type="button" onClick={() => void refetchLiability()}>
          Try again
        </Button>
      </div>
    );
  }
  if (!liabilityAccepted) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-background p-4">
        <LiabilityAgreementDialog open onAccepted={refetchLiability} />
      </div>
    );
  }

  const handleProjectSelected = () => {
    setForceListingMode(false);
    setResetUserView(false);
  };

  const mobileNavCurrentView =
    mobileView === 'tasks'
      ? 'tasks'
      : mobileView === 'projects'
        ? 'projects'
        : mobileView === 'workflow'
          ? 'projects'
          : mobileActiveTab;

  // Mobile navigation handlers
  const handleMobileNavigation = (tab: 'home' | 'projects' | 'tasks' | 'profile' | 'help' | 'expert') => {
    setMobileActiveTab(tab);
    switch (tab) {
      case 'home':
        setMobileView('home');
        break;
      case 'projects':
        setMobileView('projects');
        break;
      case 'tasks':
        setMobileView('tasks');
        break;
      case 'profile':
        // Don't set showProfileManager here, Navigation handles this
        break;
      case 'help':
        if (isExpertSupportVisible) {
          window.dispatchEvent(new CustomEvent('show-expert-help'));
        }
        break;
      case 'expert':
        if (isExpertSupportVisible) {
          setIsExpertHelpOpen(true);
        }
        break;
    }
  };

  const handleMobileQuickAction = () => {
    if (currentProjectRun) {
      setMobileView('workflow');
    } else {
      setMobileView('projects');
    }
  };

  // This useEffect is now at the top with other hooks

  const renderView = () => {
    
    // Mobile-specific rendering
    if (isMobile && user) {
      // Handle admin access on mobile by switching to desktop view
      if (currentView === 'admin') {
        return (
          <AdminView
            openToolioSync={openToolioSync}
            onToolioSyncOpenHandled={() => setOpenToolioSync(false)}
          />
        );
      }
      
      switch (mobileView) {
        case 'catalog':
          if (!membershipLoading && !hasProjectsTier) {
            return (
              <div className="flex h-screen flex-col items-center justify-center gap-4 p-6">
                <p className="max-w-sm text-center text-muted-foreground">
                  A Projects membership is required to use the project catalog and start new catalog projects.
                </p>
                <Button
                  onClick={() => {
                    setMobileUpgradeFeature('Projects membership');
                    setMobileUpgradeOpen(true);
                  }}
                >
                  View plans
                </Button>
                <Button variant="outline" onClick={() => setMobileView('projects')}>
                  Back to dashboard
                </Button>
              </div>
            );
          }
          return (
            <div className="h-screen flex flex-col">
              <ProjectCatalog onClose={() => {
                setMobileView('projects');
              }} />
            </div>
          );
        case 'tasks':
          return (
            <div className="h-screen flex flex-col min-h-0">
              <div className="flex-1 min-h-0 flex flex-col overflow-hidden pb-20">
                <HomeTaskList
                  embedded
                  open
                  onOpenChange={(isOpen) => {
                    if (!isOpen) {
                      setMobileView('home');
                      setMobileActiveTab('home');
                    }
                  }}
                />
              </div>
              <MobileBottomNav
                currentView={mobileNavCurrentView}
                onViewChange={handleMobileNavigation}
                onQuickAction={handleMobileQuickAction}
              />
            </div>
          );
        case 'projects':
          return (
            <div className="flex h-screen min-h-0 flex-col">
              <div className="min-h-0 flex-1 overflow-hidden pb-20">
                <MobileProjectListing
                  onProjectSelect={handleMobileProjectSelect}
                  onNewProject={
                    projectCatalogEnabled
                      ? () => {
                          if (!membershipLoading && !hasProjectsTier) {
                            setMobileUpgradeFeature('Projects membership');
                            setMobileUpgradeOpen(true);
                            return;
                          }
                          setMobileView('catalog');
                        }
                      : undefined
                  }
                  catalogNewProjectEnabled={projectCatalogEnabled}
                  onClose={() => setMobileView('home')}
                />
              </div>
              <MobileBottomNav
                currentView={mobileNavCurrentView}
                onViewChange={handleMobileNavigation}
                onQuickAction={handleMobileQuickAction}
              />
            </div>
          );
        case 'workflow':
          // No MobileBottomNav during workflow/kickoff — workflow has its own header + Prev/Next chrome.
          return (
            <div className="flex h-[100dvh] min-h-0 flex-col">
              <div className="flex min-h-0 flex-1 flex-col overflow-hidden">
                <ProjectNavigationErrorBoundary fallbackMessage="Failed to load project view. Please refresh the page.">
                  <UserView
                    resetToListing={resetUserView && !currentProjectRun}
                    forceListingMode={forceListingMode}
                    onProjectSelected={() => {
                      setForceListingMode(false);
                      setResetUserView(false);
                      setMobileView('workflow');
                    }}
                    projectRunId={location.state?.projectRunId}
                    showProfile={location.state?.showProfile}
                  />
                </ProjectNavigationErrorBoundary>
              </div>
            </div>
          );
        case 'home':
        default:
          return (
            <div className="h-screen flex flex-col">
              <MobileOptimizedHome />
              <MobileBottomNav
                currentView={mobileNavCurrentView}
                onViewChange={handleMobileNavigation}
                onQuickAction={handleMobileQuickAction}
              />
            </div>
          );
      }
    }
    
    // Desktop rendering
    switch (currentView) {
      case 'admin':
        return (
          <AdminView
            openToolioSync={openToolioSync}
            onToolioSyncOpenHandled={() => setOpenToolioSync(false)}
          />
        );
      case 'user':
        return (
          <ProjectNavigationErrorBoundary fallbackMessage="Failed to load project view. Please refresh the page.">
            <UserView 
              resetToListing={resetUserView && !currentProjectRun} 
              forceListingMode={forceListingMode}
              onProjectSelected={() => {
                setForceListingMode(false);
                setResetUserView(false);
                setCurrentView('user');
              }} 
              projectRunId={location.state?.projectRunId}
              showProfile={location.state?.showProfile}
            />
          </ProjectNavigationErrorBoundary>
        );
      case 'editWorkflow':
        return (
          <EditWorkflowView
            onBackToAdmin={() => {
              setCurrentView('admin');
              navigate('/', { replace: true, state: { view: 'admin' } });
            }}
          />
        );
      case 'home':
      default:
        return <Home onViewChange={setCurrentView} />;
    }
  };

  return (
    <div className="min-h-screen">
      {/* Keep Navigation outside the z-10 stacking context so z-[250] beats portaled dialog overlays */}
      {user && !isMobile && (
        <Navigation
          currentView={currentView}
          onViewChange={setCurrentView}
          onAdminAccess={handleAdminAccess}
          onProjectsView={handleProjectsView}
          onProjectSelected={handleProjectSelected}
        />
      )}
      <div className="relative z-10 w-full h-full">
        {renderView()}
        
        {/* Modal windows that work on both mobile and desktop */}
        <HomeManager 
          open={isHomeManagerOpen}
          onOpenChange={setIsHomeManagerOpen}
        />
        
        <HomeMaintenanceWindow
          open={isHomeMaintenanceOpen}
          onOpenChange={setIsHomeMaintenanceOpen}
        />
        
        <CommunityPostsWindow 
          open={isCommunityPostsOpen}
          onOpenChange={setIsCommunityPostsOpen}
        />

        <ToolRentalsWindow 
          isOpen={isToolRentalsOpen}
          onClose={() => setIsToolRentalsOpen(false)}
        />
        
        {aiRepairEnabled && (
          <AIRepairWindow 
            open={isAIRepairOpen}
            onOpenChange={setIsAIRepairOpen}
          />
        )}
        
        <ContractorFinderWindow 
          open={isContractorFinderOpen}
          onOpenChange={setIsContractorFinderOpen}
        />
        
        <ExpertHelpWindow 
          isOpen={isExpertHelpOpen}
          onClose={() => setIsExpertHelpOpen(false)}
        />

        <ProfileManager 
          open={isProfileOpen}
          onOpenChange={setIsProfileOpen}
        />

        {/* Mobile-specific modals */}
        <KeyCharacteristicsExplainer
          open={showKCExplainer}
          onOpenChange={setShowKCExplainer}
        />

        <ToolsMaterialsLibraryView 
          open={isToolsLibraryGridOpen}
          onOpenChange={setIsToolsLibraryGridOpen}
        />

        {!isMobile && (
          <HomeTaskList
            open={isHomeTaskListOpen}
            onOpenChange={setIsHomeTaskListOpen}
          />
        )}

        <RiskFocusLauncherDialog
          open={isRiskFocusLauncherOpen}
          onOpenChange={setIsRiskFocusLauncherOpen}
          onRiskFocusRunStarted={(runId) => setRiskFocusRegisterRunId(runId)}
        />

        <UpgradePrompt
          open={mobileUpgradeOpen}
          onOpenChange={setMobileUpgradeOpen}
          feature={mobileUpgradeFeature}
        />

        {user && riskFocusRegisterRunId ? (
          <RiskManagementWindow
            open
            onOpenChange={(open) => {
              if (!open) setRiskFocusRegisterRunId(null);
            }}
            projectRunId={riskFocusRegisterRunId}
            mode="run"
            variant="risk-focus"
          />
        ) : null}

        {user && riskDashboardRunId ? (
          <RiskDashboardWindow
            open
            onOpenChange={(open) => {
              if (!open) {
                setRiskDashboardRunId(null);
                setRiskDashboardDimension(null);
              }
            }}
            projectRunId={riskDashboardRunId}
            initialDimension={riskDashboardDimension}
          />
        ) : null}

        <ProjectPortfolioRemindersDialog
          open={portfolioRemindersOpen}
          onOpenChange={setPortfolioRemindersOpen}
        />
      </div>
    </div>
  );
};

export default Index;
