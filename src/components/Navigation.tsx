import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip";
import { Home, FolderOpen, ChevronDown, Settings, LogOut, User, Users, TrendingUp, Shield, HelpCircle, BookOpen, MessageCircle, Headphones, FileText, UserPlus, Mail, UserCog, Palette } from "lucide-react";
import { Link } from "react-router-dom";
import { useProject } from '@/contexts/ProjectContext';
import { calculateProjectProgress } from '@/utils/progressCalculation';
import { parseQualityControlSettingsColumn } from '@/utils/qualityControlSettings';
import { useAuth } from '@/contexts/AuthContext';
import { useUserRole } from '@/hooks/useUserRole';
import { useProjectOwner } from '@/hooks/useProjectOwner';
import { useMembership } from '@/contexts/MembershipContext';
import { usePartnerAppSettings } from '@/hooks/usePartnerAppSettings';
import { FeedbackDialog } from './FeedbackDialog';
import { ContactUsWindow } from './ContactUsWindow';
import { UpgradePrompt } from './UpgradePrompt';
import { Account } from './Account';
import { AppearanceSettingsDialog } from './AppearanceSettingsDialog';
import { useState, useEffect } from "react";
import { useNavigate, useLocation } from "react-router-dom";
import { toast } from 'sonner';
import { FeatureRoadmapWindow } from './FeatureRoadmapWindow';
import { AppDocumentationWindow } from './AppDocumentationWindow';
import { PoliciesWindow } from './PoliciesWindow';
import { ToolsMaterialsWindow } from './ToolsMaterialsWindow';
import { ExpertHelpWindow } from './ExpertHelpWindow';
import { AchievementNotificationCenter } from './AchievementNotificationCenter';
import { NotificationDropdown } from './NotificationDropdown';
import { supabase } from '@/integrations/supabase/client';
import { ProjectRun } from '@/interfaces/ProjectRun';
import { ProjectPartnerBrandMark } from '@/components/ProjectPartnerBrandMark';
import { isRiskFocusRun } from '@/utils/projectRunRiskFocus';
import { parseProjectCategoryField } from '@/utils/catalogProjectFilters';
interface NavigationProps {
  currentView: 'home' | 'admin' | 'user' | 'editWorkflow';
  onViewChange: (view: 'home' | 'admin' | 'user' | 'editWorkflow') => void;
  onAdminAccess: () => void;
  onProjectsView?: () => void;
  onProjectSelected?: () => void;
}
export default function Navigation({
  currentView,
  onViewChange,
  onAdminAccess,
  onProjectsView,
  onProjectSelected
}: NavigationProps) {
  const [isAccountOpen, setIsAccountOpen] = useState(false);
  const [isAppearanceOpen, setIsAppearanceOpen] = useState(false);
  const [isRoadmapOpen, setIsRoadmapOpen] = useState(false);
  const [isDocumentationOpen, setIsDocumentationOpen] = useState(false);
  const [isPoliciesOpen, setIsPoliciesOpen] = useState(false);
  const [isToolsLibraryOpen, setIsToolsLibraryOpen] = useState(false);
  const [isExpertHelpOpen, setIsExpertHelpOpen] = useState(false);
  const [showFeedback, setShowFeedback] = useState(false);
  const [isContactOpen, setIsContactOpen] = useState(false);
  const [showUpgradePrompt, setShowUpgradePrompt] = useState(false);
  const [upgradePromptFeature, setUpgradePromptFeature] = useState('Projects membership');

  // Add error boundary for useProject hook
  let projectData;
  try {
    projectData = useProject();
  } catch (error) {
    console.error('Navigation: useProject hook failed:', error);
    // Fallback to empty state if context is not available
    projectData = {
      projectRuns: [],
      currentProjectRun: null,
      setCurrentProjectRun: () => {}
    };
  }
  const {
    projectRuns,
    currentProjectRun,
    setCurrentProjectRun,
    projects,
    setCurrentProject
  } = projectData;
  const { signOut, signingOut } = useAuth();
  const { isAdmin } = useUserRole();
  const { hasProjectOwnerRole } = useProjectOwner();
  const showAdminPanel = isAdmin || hasProjectOwnerRole;
  const { hasProjectsTier, hasRiskRadarTier, loading: membershipLoading, isBetaMode } = useMembership();
  const { isExpertSupportVisible } = usePartnerAppSettings();
  const navigate = useNavigate();
  const location = useLocation();

  /** Risk Radar runs: open full-screen register only — same as Project Dashboard listing (must not set location projectRunId / workflow). */
  const openRiskRadarRegisterForRun = (runId: string) => {
    const prev = (location.state ?? {}) as Record<string, unknown>;
    const next = { ...prev };
    delete next.projectRunId;
    navigate('.', { replace: true, state: next });
    window.dispatchEvent(
      new CustomEvent('open-risk-focus-register-for-run', {
        detail: { projectRunId: runId },
      })
    );
  };

  // Listen for user documentation request from admin guide
  useEffect(() => {
    const handleOpenUserDocs = () => {
      setIsDocumentationOpen(true);
    };
    window.addEventListener('open-user-documentation', handleOpenUserDocs);
    return () => window.removeEventListener('open-user-documentation', handleOpenUserDocs);
  }, []);

  // Listen for help menu actions from WorkflowSidebar (and elsewhere)
  useEffect(() => {
    const openPolicies = () => setIsPoliciesOpen(true);
    const openFeedback = () => setShowFeedback(true);
    const openRoadmap = () => setIsRoadmapOpen(true);
    const openDocumentation = () => setIsDocumentationOpen(true);
    const openExpertHelp = () => {
      if (!isExpertSupportVisible) return;
      setIsExpertHelpOpen(true);
    };
    window.addEventListener('open-policies-window', openPolicies);
    window.addEventListener('open-feedback-dialog', openFeedback);
    window.addEventListener('open-roadmap-window', openRoadmap);
    window.addEventListener('open-documentation-window', openDocumentation);
    window.addEventListener('open-expert-help', openExpertHelp);
    return () => {
      window.removeEventListener('open-policies-window', openPolicies);
      window.removeEventListener('open-feedback-dialog', openFeedback);
      window.removeEventListener('open-roadmap-window', openRoadmap);
      window.removeEventListener('open-documentation-window', openDocumentation);
      window.removeEventListener('open-expert-help', openExpertHelp);
    };
  }, [isExpertSupportVisible]);
  useEffect(() => {
    // Only handle Navigation-specific events
    const handleToolsLibraryEvent = (event: Event) => {
      event.stopPropagation();
      setIsToolsLibraryOpen(true);
    };
    const handleNavigateToProjectsEvent = (event: Event) => {
      event.stopPropagation();
      onViewChange('user');
      onProjectsView?.();
    };
    window.addEventListener('show-tools-materials', handleToolsLibraryEvent);
    window.addEventListener('navigate-to-projects', handleNavigateToProjectsEvent);
    return () => {
      window.removeEventListener('show-tools-materials', handleToolsLibraryEvent);
      window.removeEventListener('navigate-to-projects', handleNavigateToProjectsEvent);
    };
  }, [onViewChange, onProjectsView]);
  const activeProjectRuns = projectRuns.filter((run) => {
    if (run.status === 'complete' || run.status === 'cancelled') return false;
    try {
      return calculateProjectProgress(run) < 100;
    } catch {
      return (run.progress || 0) < 100;
    }
  });
  const handleSignOut = async () => {
    if (signingOut) return; // Prevent multiple clicks

    try {
      await signOut();
    } catch (error) {
      console.error('Error signing out:', error);
    }
  };
  const handleProjectSelect = async (projectRunId: string) => {
    
    // CRITICAL: Clear currentProject to prevent edit workflow from opening
    setCurrentProject(null);
    
    // Fetch fresh data from database to ensure we have latest completedSteps
    const { data: freshRun, error } = await supabase
      .from('project_runs')
      .select('*')
      .eq('id', projectRunId)
      .single();
    
    if (error) {
      console.error('❌ Error fetching fresh project run:', error);
      // Fallback to cached data
      const selectedRun = projectRuns.find(run => run.id === projectRunId);
      if (selectedRun) {
        if (!selectedRun.isManualEntry) {
          if (isRiskFocusRun(selectedRun)) {
            if (!membershipLoading && !hasRiskRadarTier) {
              setUpgradePromptFeature('Risk Radar');
              setShowUpgradePrompt(true);
              return;
            }
          } else if (!membershipLoading && !hasProjectsTier) {
            setUpgradePromptFeature('Projects membership');
            setShowUpgradePrompt(true);
            return;
          }
        }
        if (isRiskFocusRun(selectedRun)) {
          openRiskRadarRegisterForRun(selectedRun.id);
          return;
        }
        setCurrentProjectRun(selectedRun);
        onViewChange('user');
        navigate('/', {
          state: {
            view: 'user',
            projectRunId: selectedRun.id
          },
          replace: true
        });
        onProjectSelected?.();
      }
      return;
    }
    
    // Parse phases from database
    let parsedPhases;
    try {
      if (typeof freshRun.phases === 'string') {
        parsedPhases = freshRun.phases.trim() === '' || freshRun.phases === '[]' 
          ? [] 
          : JSON.parse(freshRun.phases);
      } else {
        parsedPhases = freshRun.phases || [];
      }
    } catch (parseError) {
      console.error('❌ Error parsing phases:', parseError);
      parsedPhases = [];
    }
    
    // CRITICAL: Project runs MUST have phases - if missing, this is a data integrity error
    if (!parsedPhases || !Array.isArray(parsedPhases) || parsedPhases.length === 0) {
      console.error('❌ CRITICAL ERROR: Project run has no phases:', {
        name: freshRun.name,
        id: projectRunId,
        phasesRaw: freshRun.phases,
        phasesType: typeof freshRun.phases,
        parsedPhases
      });
      
      // Try to fetch template and rebuild phases
      if (freshRun.project_id) {
        const template = projects.find(p => p.id === freshRun.project_id);
        if (template?.phases && Array.isArray(template.phases) && template.phases.length > 0) {
          parsedPhases = template.phases;
        } else {
          const errorMsg = `Project run "${freshRun.name}" has no phases and template is unavailable. Please recreate this project.`;
          console.error('❌ FINAL ERROR:', errorMsg);
          toast.error(errorMsg);
          return; // Don't throw, just return to prevent navigation
        }
      } else {
        const errorMsg = `Project run "${freshRun.name}" has no phases and no template. Please recreate this project.`;
        console.error('❌ FINAL ERROR:', errorMsg);
        toast.error(errorMsg);
        return; // Don't throw, just return to prevent navigation
      }
    }
    
    // Transform database data to ProjectRun format
    const projectRun: ProjectRun = {
      id: freshRun.id,
      projectId: freshRun.project_id ?? '',
      name: freshRun.name,
      description: (freshRun.description as any) || '',
      projectChallenges: freshRun.project_challenges,
      isManualEntry: freshRun.is_manual_entry || false,
      createdAt: new Date(freshRun.created_at),
      updatedAt: new Date(freshRun.updated_at),
      startDate: new Date(freshRun.start_date),
      planEndDate: new Date(freshRun.plan_end_date),
      endDate: freshRun.end_date ? new Date(freshRun.end_date) : undefined,
      status: freshRun.status as 'not-started' | 'in-progress' | 'complete',
      projectLeader: freshRun.project_leader,
      accountabilityPartner: freshRun.accountability_partner,
      customProjectName: freshRun.custom_project_name,
      currentPhaseId: freshRun.current_phase_id,
      currentOperationId: freshRun.current_operation_id,
      currentStepId: freshRun.current_step_id,
      completedSteps: typeof freshRun.completed_steps === 'string' 
        ? JSON.parse(freshRun.completed_steps) 
        : (freshRun.completed_steps || []),
      progress: freshRun.progress,
      phases: parsedPhases,
      category: parseProjectCategoryField(freshRun.category),
      effortLevel: freshRun.effort_level as 'Low' | 'Medium' | 'High',
      skillLevel: freshRun.skill_level as 'Beginner' | 'Intermediate' | 'Advanced',
      estimatedTime: freshRun.estimated_time,
      customization_decisions: freshRun.customization_decisions 
        ? (typeof freshRun.customization_decisions === 'string' 
          ? JSON.parse(freshRun.customization_decisions) 
          : freshRun.customization_decisions)
        : undefined,
      instruction_level_preference: (freshRun.instruction_level_preference as 'beginner' | 'intermediate' | 'advanced') || 'intermediate',
      // Initial project goals from kickoff step 3
      initial_budget: freshRun.initial_budget,
      initial_timeline: freshRun.initial_timeline,
      initial_sizing: freshRun.initial_sizing as any,
      initial_quality_goal: freshRun.initial_quality_goal as any,
      progress_reporting_style: freshRun.progress_reporting_style
        ? (freshRun.progress_reporting_style as 'linear' | 'exponential' | 'time-based')
        : undefined,
      quality_control_settings: parseQualityControlSettingsColumn(freshRun.quality_control_settings)
    };

    if (!projectRun.isManualEntry) {
      if (isRiskFocusRun(projectRun)) {
        if (!membershipLoading && !hasRiskRadarTier) {
          setUpgradePromptFeature('Risk Radar');
          setShowUpgradePrompt(true);
          return;
        }
      } else if (!membershipLoading && !hasProjectsTier) {
        setUpgradePromptFeature('Projects membership');
        setShowUpgradePrompt(true);
        return;
      }
    }

    if (isRiskFocusRun(projectRun)) {
      openRiskRadarRegisterForRun(projectRun.id);
      return;
    }
    
    // CRITICAL: Clear reset flags immediately BEFORE setting project run
    // This prevents UserView useEffect from forcing listing mode
    window.dispatchEvent(new CustomEvent('clear-reset-flags'));
    
    // CRITICAL: Set project run in context FIRST, before navigation
    // This ensures it's available when UserView checks for currentProjectRun
    setCurrentProjectRun(projectRun);
    
    // CRITICAL: Change view FIRST to ensure UserView is rendered
    onViewChange('user');
    
    // Update URL state with projectRunId in the same turn (no setTimeout).
    // Delaying navigate left a frame where UserView had a run but no projectRunId,
    // and the old load effect cleared the run → open thrash / max update depth.
    navigate('/', {
      state: {
        view: 'user',
        projectRunId: projectRun.id
      },
      replace: true
    });
    
    // Call onProjectSelected to clear forceListingMode in Index.tsx
    onProjectSelected?.();
  };
  return <>
      {/* Fixed above app overlays (dialogs use z-50–z-[220]; nested editors ≤z-[210]) so chrome stays visible */}
      <nav className="fixed top-0 left-0 right-0 z-[250] w-full border-b border-border/40 bg-background/95 backdrop-blur supports-[backdrop-filter]:bg-background/60">
        <div className="flex h-16 items-center px-4 relative">
          {/* Beta release label - centered, visually appealing */}
          {isBetaMode && (
            <div className="pointer-events-none absolute left-1/2 top-1/2 hidden -translate-x-1/2 -translate-y-1/2 xl:block">
              <TooltipProvider delayDuration={150}>
                <Tooltip>
                  <TooltipTrigger asChild>
                    <span className="inline-flex cursor-help items-center gap-1.5 whitespace-nowrap rounded-full bg-gradient-to-r from-warning-soft to-warning-soft px-3 py-1.5 text-xs font-semibold text-primary-foreground shadow-md ring-1 ring-primary-foreground/20 pointer-events-auto">
                      Beta Release
                    </span>
                  </TooltipTrigger>
                  <TooltipContent className="z-[260] max-w-xs text-xs text-left">
                    <p>
                      This project is designed to make DIY home improvement more successful. We&apos;d gladly appreciate feedback — use
                      <span className="font-semibold"> Send Feedback</span> from the <span className="font-semibold">?</span> dropdown menu in the upper right corner.
                    </p>
                  </TooltipContent>
                </Tooltip>
              </TooltipProvider>
            </div>
          )}
          
          <div className="flex items-center space-x-4 flex-1">
            <div className="flex items-center space-x-2">
              <ProjectPartnerBrandMark logoClassName="h-8" />
            </div>
            
            <div className="flex items-center space-x-1">
              <Button variant={currentView === 'home' ? 'default' : 'ghost'} size="sm" onClick={() => onViewChange('home')} className="text-xs">
                <Home className="h-4 w-4 mr-2" />
                Home
              </Button>
              
              {/* Project Dashboard (primary) + chevron opens project picker — avoids Radix trigger swallowing the main click */}
              <div className="flex items-stretch">
                <Button
                  variant={currentView === 'user' ? 'default' : 'ghost'}
                  size="sm"
                  className="text-xs rounded-r-none border-r-0 pr-2"
                  onClick={() => {
                    // Clear context + force listing via event so UserView does not
                    // re-open the last project from a stale location.state.projectRunId.
                    setCurrentProjectRun(null);
                    setCurrentProject(null);
                    window.dispatchEvent(new CustomEvent('force-project-dashboard-listing'));
                    onViewChange('user');
                    onProjectsView?.();
                  }}
                >
                  <FolderOpen className="h-4 w-4 mr-2" />
                  Project Dashboard
                </Button>
                <DropdownMenu>
                  <DropdownMenuTrigger asChild>
                    <Button
                      variant={currentView === 'user' ? 'default' : 'ghost'}
                      size="sm"
                      className="text-xs rounded-l-none px-2"
                      aria-label="Open project list"
                    >
                      <ChevronDown className="h-4 w-4" />
                    </Button>
                  </DropdownMenuTrigger>
                <DropdownMenuContent align="start" className="w-80 z-[260] bg-background border shadow-lg" sideOffset={8}>
                  {/* My Projects Link at top */}
                  <DropdownMenuItem onClick={() => {
                  setCurrentProjectRun(null);
                  setCurrentProject(null);
                  window.dispatchEvent(new CustomEvent('force-project-dashboard-listing'));
                  onViewChange('user');
                  onProjectsView?.();
                }} className="font-semibold text-primary hover:text-primary hover:bg-primary/10 py-3">
                    <FolderOpen className="h-4 w-4 mr-2" />
                    My Projects
                  </DropdownMenuItem>
                  
                  {/* Divider */}
                  <div className="h-px bg-border my-1" />
                  
                  {/* Active Projects List */}
                  {activeProjectRuns.length > 0 ? activeProjectRuns.map(run => {
                        let progress = 0;
                        try {
                          progress = calculateProjectProgress(run);
                        } catch (error) {
                          console.error('Failed to calculate project progress:', error);
                        }
                        
                        return (
                          <DropdownMenuItem
                            key={run.id}
                            onClick={() => handleProjectSelect(run.id)}
                            className="flex flex-col items-start py-3"
                          >
                            <div className="font-medium text-sm">{run.name}</div>
                            <div className="text-xs text-muted-foreground">
                              {progress}% complete
                            </div>
                          </DropdownMenuItem>
                        );
                      }) : <DropdownMenuItem disabled className="text-muted-foreground italic">
                      No active projects
                    </DropdownMenuItem>}
                </DropdownMenuContent>
                </DropdownMenu>
              </div>
            </div>
          </div>

          <div className="flex items-center space-x-2">
            {/* Get Expert Help Button - Always visible */}
            
            
            {/* Achievement Notification Center */}
            <AchievementNotificationCenter />

            {/* Notifications (project owner alerts) */}
            <NotificationDropdown />
            
            {/* Settings Dropdown - Always visible */}
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button variant="ghost" size="sm" className="h-9 w-9 p-0 shrink-0">
                  <Settings className="h-5 w-5" />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="z-[9999] bg-popover text-popover-foreground border border-border shadow-2xl min-w-[200px] !opacity-100" sideOffset={5}>
                <DropdownMenuItem onClick={() => window.dispatchEvent(new CustomEvent('open-profile-manager'))}>
                  <User className="h-4 w-4 mr-2" />
                  Profile
                </DropdownMenuItem>
                <DropdownMenuItem onClick={() => setIsAccountOpen(true)}>
                  <UserCog className="h-4 w-4 mr-2" />
                  Account
                </DropdownMenuItem>
                <DropdownMenuItem onClick={() => setIsAppearanceOpen(true)}>
                  <Palette className="h-4 w-4 mr-2" />
                  Appearance
                </DropdownMenuItem>
                {showAdminPanel && (
                  <DropdownMenuItem onClick={onAdminAccess}>
                    <Shield className="h-4 w-4 mr-2" />
                    Admin Panel
                  </DropdownMenuItem>
                )}
                <DropdownMenuItem onClick={handleSignOut} disabled={signingOut}>
                  <LogOut className="h-4 w-4 mr-2" />
                  {signingOut ? 'Signing Out...' : 'Sign Out'}
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
            
            {/* Help Dropdown (upper right): Send Feedback, App Roadmap, Documentation, Policies */}
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button variant="ghost" size="sm" className="h-9 w-9 p-0 shrink-0" aria-label="Help menu">
                  <HelpCircle className="h-5 w-5" />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="z-[9999] bg-popover text-popover-foreground border border-border shadow-2xl min-w-[200px] !opacity-100 overflow-visible" sideOffset={5}>
                <DropdownMenuItem onClick={() => setShowFeedback(true)}>
                  <MessageCircle className="h-4 w-4 mr-2" />
                  Send Feedback
                </DropdownMenuItem>
                <DropdownMenuItem onClick={() => setIsContactOpen(true)}>
                  <Mail className="h-4 w-4 mr-2" />
                  Contact Us
                </DropdownMenuItem>
                <DropdownMenuItem onClick={() => setIsRoadmapOpen(true)}>
                  <TrendingUp className="h-4 w-4 mr-2" />
                  App Roadmap
                </DropdownMenuItem>
                <DropdownMenuItem onClick={() => setIsDocumentationOpen(true)}>
                  <BookOpen className="h-4 w-4 mr-2" />
                  Documentation
                </DropdownMenuItem>
                <DropdownMenuItem onClick={() => setIsPoliciesOpen(true)}>
                  <FileText className="h-4 w-4 mr-2" />
                  Policies
                </DropdownMenuItem>
                <DropdownMenuItem asChild>
                  <Link to="/apply-project-owner" className="flex items-center cursor-pointer">
                    <UserPlus className="h-4 w-4 mr-2" />
                    Apply to be a Project Owner
                  </Link>
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
        </div>
      </nav>
      {/* Reserve flow space — nav is fixed so it no longer takes layout height */}
      <div className="h-16 shrink-0" aria-hidden="true" />

      {/* Desktop-only modals */}
      <FeedbackDialog open={showFeedback} onOpenChange={setShowFeedback} />
      <ContactUsWindow open={isContactOpen} onOpenChange={setIsContactOpen} />
      
      <Account open={isAccountOpen} onOpenChange={setIsAccountOpen} />

      <AppearanceSettingsDialog open={isAppearanceOpen} onOpenChange={setIsAppearanceOpen} />
      
       <FeatureRoadmapWindow open={isRoadmapOpen} onOpenChange={setIsRoadmapOpen} />
       
       <AppDocumentationWindow open={isDocumentationOpen} onOpenChange={setIsDocumentationOpen} />
      
        <PoliciesWindow open={isPoliciesOpen} onOpenChange={setIsPoliciesOpen} />
      
        <ToolsMaterialsWindow open={isToolsLibraryOpen} onOpenChange={setIsToolsLibraryOpen} />
        
        <ExpertHelpWindow isOpen={isExpertHelpOpen} onClose={() => setIsExpertHelpOpen(false)} />
        
         <UpgradePrompt open={showUpgradePrompt} onOpenChange={setShowUpgradePrompt} feature={upgradePromptFeature} />
    </>;
}