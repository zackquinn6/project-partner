import React, { useState, useMemo, useEffect, useCallback } from 'react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { SchedulerWizard } from './Scheduler/SchedulerWizard';
import { SchedulePreset } from './Scheduler/QuickSchedulePresets';
import { Badge } from '@/components/ui/badge';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Label } from '@/components/ui/label';
import { Input } from '@/components/ui/input';
import { Checkbox } from '@/components/ui/checkbox';
import { Separator } from '@/components/ui/separator';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { ScrollArea } from '@/components/ui/scroll-area';
import { Calendar as CalendarComponent } from '@/components/ui/calendar';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { Calendar as CalendarIcon, Clock, Plus, Users, Settings2, Zap, Trash2, Save, X, Target, AlertTriangle, TrendingUp, Brain, Info, Layers, ChevronDown, ChevronRight } from 'lucide-react';
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from '@/components/ui/tooltip';
import { format, addDays, differenceInCalendarDays, parseISO } from 'date-fns';
import { Project } from '@/interfaces/Project';
import { ProjectRun } from '@/interfaces/ProjectRun';
import { useProject } from '@/contexts/ProjectContext';
import { useToast } from '@/hooks/use-toast';
import { useResponsive } from '@/hooks/useResponsive';
import {
  getScheduledFinishDate,
  schedulingEngine,
} from '@/utils/schedulingEngine';
import {
  filterPrerequisitesForDeclinedIfNecessary,
  parsePrerequisites,
} from '@/utils/schedulingPrerequisiteDeps';
import { buildSchedulingTasks, scheduleEventsFromResult } from '@/utils/buildSchedulingTasks';
import { parseCalendarDate } from '@/utils/calendarDate';
import {
  SchedulingInputs,
  SchedulingResult,
  PlanningMode,
  ScheduleTempo,
  RemediationSuggestion,
} from '@/interfaces/Scheduling';
import { ScheduleResultsAccordion } from '@/components/Scheduler/ScheduleResultsAccordion';
import { PlannedHoursTable, ScheduleEventsTable } from '@/components/Scheduler/ScheduleTables';
import type { EditableRowEdit } from '@/components/EditableTable';
import { TableViewSwitch } from '@/components/TableViewSwitch';
import { useTableView } from '@/hooks/useTableView';
import type { ProjectSchedulingTask } from '@/utils/buildSchedulingTasks';
import { appendSinglePlanningChangeEvent } from '@/utils/planningChangeTracking';
import { getStepCompletionKey } from '@/utils/projectUtils';
import {
  editScheduleEvent,
  isEditableScheduleEvent,
  type EditableScheduleEvent,
  type ScheduleEvent,
  type ScheduleEventChange,
} from '@/utils/scheduleEventEdits';
import { mergeRowOverrides } from '@/utils/shoppingRollup';
import { supabase } from '@/integrations/supabase/client';
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from '@/components/ui/collapsible';
import { PhaseAssignment } from '@/components/PhaseAssignment';
import { ProjectTeamAvailability } from '@/components/ProjectTeamAvailability';
import { ProjectContractors } from '@/components/ProjectContractors';
import { useAuth } from '@/contexts/AuthContext';
import { reportUserFacingError } from '@/utils/errorReporting';
import { useAiFeatureSettings } from '@/hooks/useAiFeatureSettings';
import { registerRiskLevelOrHigh } from '@/utils/riskSeverityStyles';
import { ScheduleCalendarView } from '@/components/ScheduleCalendarView';
import { RiskManagementWindow } from '@/components/RiskManagementWindow';
import { ScheduleSensitivity } from './Scheduler/ScheduleSensitivity';
import { ScheduleViewDialog } from '@/components/ScheduleViewDialog';
import { autoRegenerateSchedule, loadPaceMultiplier } from '@/utils/autoScheduleRegeneration';
import {
  finishDateFromScheduleEvents,
  finishDateFromScheduleEventsBlob,
} from '@/utils/estimatedFinishDate';
import { recordProjectScheduleRevision } from '@/utils/recordProjectScheduleRevision';
import { collectMemberBlackoutDates, toEngineWorker } from '@/utils/buildWorkerAvailability';
import { usHolidaysInRange } from '@/utils/usHolidays';
import { PlanningToolWindowHeaderActions } from '@/components/PlanningWizardSteps/PlanningToolWindowHeaderActions';
import { PlanningToolContextBanner } from '@/components/PlanningWizardSteps/PlanningToolContextBanner';
import { PlanningToolKeyTakeawayBanner } from '@/components/PlanningWizardSteps/PlanningToolKeyTakeawayBanner';
import { getPlanningToolById } from '@/components/KickoffSteps/ProjectToolsStep';
import { isExecutionLearningEnabled } from '@/utils/executionLearningScope';
import {
  loadStepDurationStats,
  recordScheduleEstimateSnapshot,
  type StepEstimateSnapshot,
} from '@/utils/executionLearning';
import type { EmpiricalDurationStats } from '@/utils/durationStatistics';
import {
  PLANNING_TOOL_WINDOW_CONTENT_PADDING_CLASSNAME,
  PLANNING_TOOL_WINDOW_HEADER_CLASSNAME,
  PLANNING_TOOL_WINDOW_SUBTITLE_CLASSNAME,
  PLANNING_TOOL_WINDOW_TITLE_CLASSNAME,
} from '@/components/PlanningWizardSteps/planningToolWindowChrome';
import { AvailabilityAiSheet } from './Scheduler/AvailabilityAiSheet';
import {
  loadContractorAvailabilityRoster,
  persistContractorAvailabilityPatches,
} from '@/utils/persistContractorAvailability';
import type { ContractorAvailabilityShape } from '@/utils/applyAvailabilityPatches';
import { cn } from '@/lib/utils';
import { MissingScopeMeasurements } from './Scheduler/MissingScopeMeasurements';
import type { ScopeMeasurementTarget } from '@/utils/scopeMeasurements';
import { instructionLevelFromProfileSkill } from '@/utils/instructionLevelFromProfile';

/** New/mid skill → Extended; high skill → Steady. */
function defaultScheduleTempoForProfileSkill(
  skillLevel: string | null | undefined
): ScheduleTempo {
  return instructionLevelFromProfileSkill(skillLevel) === 'advanced'
    ? 'steady'
    : 'extended';
}

function isScheduleTempo(value: unknown): value is ScheduleTempo {
  return value === 'extended' || value === 'steady' || value === 'fast_track';
}

interface ProjectSchedulerProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  project: Project;
  projectRun: ProjectRun;
  onOpenScopeMeasurement: (target: ScopeMeasurementTarget) => void;
  /** Save and Close from Planning Studio. Cancel leaves the planning step open. */
  onPlanningToolSaved?: () => void;
}
interface TeamMember {
  id: string;
  name: string;
  type: 'owner' | 'helper';
  skillLevel: 'Beginner' | 'Intermediate' | 'Advanced' | 'Professional'; // Project skill levels
  effortLevel: 'Low' | 'Medium' | 'High'; // Effort level
  maxTotalHours: number;
  weekendsOnly: boolean;
  weekdaysAfterFivePm: boolean;
  availabilityPreset?: string;
  workingHours: {
    start: string;
    end: string;
  };
  availability: {
    [date: string]: {
      start: string;
      end: string;
      available: boolean;
    }[];
  };
  /** YYYY-MM-DD dates this member cannot work (vacation, holidays, etc.) */
  blackoutDates?: string[];
  costPerHour?: number;
  email?: string;
  phone?: string;
  notificationPreferences?: {
    email: boolean;
    sms: boolean;
  };
  // Database fields
  dbId?: string; // ID from user_team_members table
}
interface GlobalSettings {
  quietHours: {
    start: string;
    end: string;
  };
}

/** Calendar date (YYYY-MM-DD) from DB date/timestamptz without UTC day-shift. */
function toDateInputValue(value: string | Date | null | undefined): string | null {
  if (value == null) return null;
  if (value instanceof Date) {
    if (Number.isNaN(value.getTime())) return null;
    const year = value.getFullYear();
    const month = String(value.getMonth() + 1).padStart(2, '0');
    const day = String(value.getDate()).padStart(2, '0');
    return `${year}-${month}-${day}`;
  }
  const dateStr = String(value).trim();
  if (!dateStr) return null;
  const prefix = dateStr.match(/^(\d{4}-\d{2}-\d{2})/);
  if (prefix) return prefix[1];
  const parsed = new Date(dateStr);
  if (Number.isNaN(parsed.getTime())) return null;
  return toDateInputValue(parsed);
}

/** Add n calendar days to a YYYY-MM-DD string. */
function addCalendarDays(dateStr: string, n: number): string {
  const d = new Date(`${dateStr}T12:00:00`);
  d.setDate(d.getDate() + n);
  return toDateInputValue(d) as string;
}

export const ProjectScheduler: React.FC<ProjectSchedulerProps> = ({
  open,
  onOpenChange,
  project,
  projectRun,
  onOpenScopeMeasurement,
  onPlanningToolSaved,
}) => {
  const {
    updateProjectRun
  } = useProject();
  const {
    toast
  } = useToast();
  const {
    isMobile
  } = useResponsive();
  const { user } = useAuth();
  const { aiSchedulerAvailabilityEnabled } = useAiFeatureSettings();

  const [view, setView] = useTableView(open);

  // Assign work dialog state
  const [showPhaseAssignment, setShowPhaseAssignment] = useState(false);
  // Risk manager dialog state
  const [showRiskManager, setShowRiskManager] = useState(false);
  // Contractors dialog state
  const [showContractors, setShowContractors] = useState(false);
  const [availabilityAiOpen, setAvailabilityAiOpen] = useState(false);
  const [availabilityAiFocusMemberId, setAvailabilityAiFocusMemberId] = useState<string | null>(null);
  const [aiContractorRoster, setAiContractorRoster] = useState<
    (ContractorAvailabilityShape & { dbId?: string })[]
  >([]);
  /** Phase / operation / step prerequisite map from projects.scheduling_prerequisites (template project). */
  const [schedulingPrerequisites, setSchedulingPrerequisites] = useState<Record<string, string[]>>({});

  useEffect(() => {
    if (!open || !projectRun?.projectId) {
      setSchedulingPrerequisites({});
      return;
    }
    let cancelled = false;
    void (async () => {
      const { data, error } = await supabase
        .from('projects')
        .select('scheduling_prerequisites')
        .eq('id', projectRun.projectId)
        .maybeSingle();
      if (cancelled) return;
      if (error) {
        console.warn('ProjectScheduler: scheduling_prerequisites load failed', error);
        setSchedulingPrerequisites({});
        return;
      }
      setSchedulingPrerequisites(parsePrerequisites(data?.scheduling_prerequisites));
    })();
    return () => {
      cancelled = true;
    };
  }, [open, projectRun?.projectId]);

  const effectiveSchedulingPrerequisites = useMemo(
    () =>
      filterPrerequisitesForDeclinedIfNecessary(
        schedulingPrerequisites,
        project,
        projectRun?.customization_decisions
      ),
    [schedulingPrerequisites, project, projectRun?.customization_decisions]
  );

  // Schedule sensitivity dialog state
  const [showSensitivity, setShowSensitivity] = useState(false);

  /** Tile flywheel empirical stats keyed by template step id (empty for non-Tile). */
  const [tileStepStats, setTileStepStats] = useState<Map<string, EmpiricalDurationStats>>(new Map());
  const [paceMultiplier, setPaceMultiplier] = useState(1);
  const executionLearningOn = isExecutionLearningEnabled(projectRun, project);

  useEffect(() => {
    if (!open || !executionLearningOn) {
      setTileStepStats(new Map());
      return;
    }
    const templateId = projectRun?.projectId || project?.id;
    if (!templateId) return;
    let cancelled = false;
    void Promise.all([loadStepDurationStats(templateId), loadPaceMultiplier(projectRun.id)])
      .then(([stats, pace]) => {
        if (cancelled) return;
        setTileStepStats(stats);
        setPaceMultiplier(pace);
      })
      .catch((error) =>
        reportUserFacingError({
          source: 'project_schedule',
          operation: 'load_schedule_learning',
          projectRunId: projectRun.id,
          error,
          userMessage: 'Past step times could not be loaded, so estimates use the standard times.',
          notificationTitle: 'Past step times not loaded',
        })
      );
    return () => {
      cancelled = true;
    };
  }, [open, executionLearningOn, projectRun?.projectId, projectRun.id, project?.id]);

  // Space priority state with sizing values
  const [spaces, setSpaces] = useState<Array<{ 
    id: string; 
    space_name: string; // Changed from 'name' to 'space_name' for clarity and consistency with database
    priority: number | null;
    scaleValue?: number | null;
    scaleUnit?: string | null;
    sizingValues?: Record<string, number>;
  }>>([]);
  
  // Schedule optimization method state
  const [scheduleOptimizationMethod, setScheduleOptimizationMethod] = useState<'single-piece-flow' | 'batch-flow'>(
    projectRun?.schedule_optimization_method || 'single-piece-flow'
  );

  // Enhanced scheduling state
  const [planningMode, setPlanningMode] = useState<PlanningMode>('standard');
  const [scheduleTempo, setScheduleTempo] = useState<ScheduleTempo>('extended');
  const [schedulingResult, setSchedulingResult] = useState<SchedulingResult | null>(null);
  const [schedulerAccordionCollapseSignal, setSchedulerAccordionCollapseSignal] = useState(0);
  /** True after kickoff dates have been loaded for this open - keeps Target dates accordion open. */
  const [schedulerWizardReady, setSchedulerWizardReady] = useState(false);
  const [scheduleAccordionOpen, setScheduleAccordionOpen] = useState(true);
  const [schedulingSettingsOpen, setSchedulingSettingsOpen] = useState(true);
  const [isComputing, setIsComputing] = useState(false);
  const [showCalendarView, setShowCalendarView] = useState(false);
  const [showScheduleView, setShowScheduleView] = useState(false);
  
  // Risk management state
  const [riskTolerance, setRiskTolerance] = useState<'low' | 'medium' | 'high'>('medium');
  const [projectRisks, setProjectRisks] = useState<any[]>([]);
  const [riskAdjustedDate, setRiskAdjustedDate] = useState<Date | null>(null);
  
  // Quiet hours and lunch duration state
  const [quietHours, setQuietHours] = useState<{ start: string; end: string; }>({ 
    start: '21:00', // 9:00 PM
    end: '07:00'    // 7:00 AM
  });
  const [lunchDuration, setLunchDuration] = useState<number>(30); // 30 minutes default
  const [scheduledCompletionDate, setScheduledCompletionDate] = useState<Date | null>(null);
  const [noWorkOnHolidays, setNoWorkOnHolidays] = useState(false);
  const [allowNightWork, setAllowNightWork] = useState(false);
  const [lastRiskContingencyDays, setLastRiskContingencyDays] = useState(0);
  
  // Local state for last scheduled date to ensure badge updates
  const [lastScheduledDate, setLastScheduledDate] = useState<string | null>(null);
  
  // Target ← kickoff initial_timeline; latest ← persisted latest_acceptable_date (seeded once as target+30)
  const [targetDate, setTargetDate] = useState<string>('');
  const [dropDeadDate, setDropDeadDate] = useState<string>('');

  const persistLatestAcceptableDate = useCallback(
    async (latest: string) => {
      if (!projectRun?.id || !latest) return;
      const { error } = await supabase
        .from('project_runs')
        .update({
          latest_acceptable_date: latest,
          updated_at: new Date().toISOString(),
        })
        .eq('id', projectRun.id);
      if (error) {
        await reportUserFacingError({
          source: 'project_schedule',
          operation: 'save_latest_acceptable_date',
          projectRunId: projectRun.id,
          error,
          userMessage: 'The latest acceptable date was not saved.',
          notificationTitle: 'Latest date not saved',
        });
        return;
      }
      await updateProjectRun((current) => ({ ...current, latest_acceptable_date: latest }));
    },
    [projectRun?.id, updateProjectRun]
  );

  const handleTargetDateChange = useCallback(
    (next: string) => {
      setTargetDate(next);
      setDropDeadDate((prev) => {
        if (!next || !prev) return prev;
        if (prev < next) {
          void persistLatestAcceptableDate(next);
          return next;
        }
        return prev;
      });
    },
    [persistLatestAcceptableDate]
  );

  const handleDropDeadDateChange = useCallback(
    (next: string) => {
      const clamped =
        next && targetDate && next < targetDate ? targetDate : next;
      setDropDeadDate(clamped);
      if (clamped) {
        void persistLatestAcceptableDate(clamped);
      }
    },
    [targetDate, persistLatestAcceptableDate]
  );

  // Load kickoff timeline → target; seed latest = target+30 once; keep lastScheduledAt
  useEffect(() => {
    if (!open) {
      setSchedulerWizardReady(false);
      return;
    }

    const fetchAndSetDates = async () => {
      if (!projectRun?.id) {
        setSchedulerWizardReady(true);
        return;
      }

      setSchedulerWizardReady(false);

      const contextTarget = toDateInputValue(projectRun.initial_timeline);
      if (contextTarget) {
        setTargetDate(contextTarget);
      }

      try {
        const { data: freshData, error } = await supabase
          .from('project_runs')
          .select('initial_timeline, latest_acceptable_date, schedule_events')
          .eq('id', projectRun.id)
          .single();

        if (error) {
          console.error('ProjectScheduler: Error fetching date fields:', error);
          return;
        }

        if ((freshData?.schedule_events as any)?.lastScheduledAt) {
          setLastScheduledDate((freshData.schedule_events as any).lastScheduledAt);
        } else {
          setLastScheduledDate(null);
        }

        const target =
          toDateInputValue(freshData?.initial_timeline) ??
          toDateInputValue(projectRun.initial_timeline);
        setTargetDate(target ?? '');

        let latest = toDateInputValue(freshData?.latest_acceptable_date);

        if (!latest && target) {
          latest = addCalendarDays(target, 30);
          await persistLatestAcceptableDate(latest);
        } else if (latest && target && latest < target) {
          latest = target;
          await persistLatestAcceptableDate(latest);
        }

        setDropDeadDate(latest ?? '');
      } catch (e) {
        console.error('ProjectScheduler: Exception fetching/parsing date fields:', e);
      } finally {
        setSchedulerWizardReady(true);
      }
    };

    void fetchAndSetDates();
    // Only re-sync when the dialog opens or kickoff timeline changes, not on every projectRun identity change
    // eslint-disable-next-line react-hooks/exhaustive-deps -- deliberately omit full projectRun to avoid clobbering local edits
  }, [open, projectRun?.id, projectRun.initial_timeline]);

  // Default tempo from profile skill (new/mid → Extended, high → Steady); keep saved tempo if present
  useEffect(() => {
    if (!open || !user?.id) return;

    let cancelled = false;
    const savedTempo = (projectRun?.schedule_events as { scheduleTempo?: unknown } | null | undefined)
      ?.scheduleTempo;

    const applyDefault = async () => {
      if (isScheduleTempo(savedTempo)) {
        if (!cancelled) setScheduleTempo(savedTempo);
        return;
      }

      const { data, error } = await supabase
        .from('user_profiles')
        .select('skill_level')
        .eq('user_id', user.id)
        .maybeSingle();

      if (cancelled) return;
      if (error) {
        console.error('ProjectScheduler: failed to load skill_level for tempo default', error);
        setScheduleTempo('extended');
        return;
      }

      setScheduleTempo(defaultScheduleTempoForProfileSkill(data?.skill_level));
    };

    void applyDefault();
    return () => {
      cancelled = true;
    };
  }, [open, user?.id, projectRun?.schedule_events]);
  
  // Fetch project risks when dialog opens
  useEffect(() => {
    const fetchRisks = async () => {
      if (open && projectRun?.id) {
        try {
          const { data, error } = await supabase
            .from('project_run_risks')
            .select('*')
            .eq('project_run_id', projectRun.id)
            .in('status', ['open', 'monitoring'])
            .order('display_order', { ascending: true });
          
          if (error) {
            console.error('Error fetching risks:', error);
            return;
          }
          
          setProjectRisks(data || []);
        } catch (error) {
          console.error('Error loading risks:', error);
        }
      }
    };
    
    fetchRisks();
    
    // Listen for risk updates from Risk Manager
    const handleRiskUpdate = () => {
      fetchRisks();
    };
    
    window.addEventListener('risks-updated', handleRiskUpdate);
    return () => window.removeEventListener('risks-updated', handleRiskUpdate);
  }, [open, projectRun?.id]);
  
  // Recalculate risk-adjusted date when risks, tolerance, or target date changes
  useEffect(() => {
    if (targetDate && projectRisks.length > 0) {
      const baseDate = parseCalendarDate(targetDate);
      const analysis = calculateRiskAdjustedDate(baseDate, riskTolerance);
      setRiskAdjustedDate(analysis.adjustedDate);
    } else if (targetDate) {
      // No risks, use target date
      setRiskAdjustedDate(parseCalendarDate(targetDate));
    }
  }, [projectRisks, riskTolerance, targetDate]);

  // Team management
  const [teamMembers, setTeamMembers] = useState<TeamMember[]>([{
    id: '1',
    name: 'You',
    type: 'owner',
    skillLevel: 'Intermediate',
    effortLevel: 'Medium',
    maxTotalHours: 120,
    weekendsOnly: false,
    weekdaysAfterFivePm: false,
    workingHours: {
      start: '09:00',
      end: '17:00'
    },
    availability: {},
    blackoutDates: [],
    costPerHour: 0,
    email: '',
    phone: '',
    notificationPreferences: {
      email: false,
      sms: false
    }
  }]);

  // NOTE: globalSettings moved to individual state variables (quietHours, lunchDuration) for better control

  // Load saved schedule data from database on mount
  useEffect(() => {
    if (!open || !projectRun?.schedule_events) return;
    const savedData = projectRun.schedule_events;
    if (savedData.teamMembers && Array.isArray(savedData.teamMembers) && savedData.teamMembers.length > 0) {
      const mergedTeamMembers = savedData.teamMembers.map((member: any) => ({
        id: member.id || '1',
        name: member.name || 'You',
        type: (member.type || 'helper') as 'owner' | 'helper',
        skillLevel: (member.skillLevel || 'intermediate') as 'novice' | 'intermediate' | 'expert',
        maxTotalHours: member.maxTotalHours || 40,
        weekendsOnly: member.weekendsOnly || false,
        weekdaysAfterFivePm: member.weekdaysAfterFivePm || false,
        availabilityPreset: typeof member.availabilityPreset === 'string' ? member.availabilityPreset : undefined,
        workingHours: member.workingHours || {
          start: '09:00',
          end: '17:00'
        },
        availability: member.availability || {},
        blackoutDates: Array.isArray(member.blackoutDates) ? member.blackoutDates : [],
        costPerHour: member.costPerHour || 0,
        email: member.email || '',
        phone: member.phone || '',
        notificationPreferences: member.notificationPreferences || {
          email: false,
          sms: false
        }
      })) as unknown as TeamMember[];
      setTeamMembers(mergedTeamMembers);
    }
    if (savedData.globalSettings?.quietHours) {
      setQuietHours(savedData.globalSettings.quietHours);
    }
    if ((savedData as any).lunchDuration) {
      setLunchDuration((savedData as any).lunchDuration);
    }
    if (typeof (savedData.globalSettings as any)?.noWorkOnHolidays === 'boolean') {
      setNoWorkOnHolidays((savedData.globalSettings as any).noWorkOnHolidays);
    }
    if (typeof savedData.globalSettings?.allowNightWork === 'boolean') {
      setAllowNightWork(savedData.globalSettings.allowNightWork);
    }
    // Load schedule optimization method from project run
    if (projectRun?.schedule_optimization_method) {
      setScheduleOptimizationMethod(projectRun.schedule_optimization_method);
    }
  }, [open, projectRun]);

  // Listen for show calendar event from View Schedule button
  useEffect(() => {
    const handleShowCalendar = () => {
      if (schedulingResult) {
        setShowCalendarView(true);
      }
    };

    window.addEventListener('show-schedule-calendar', handleShowCalendar);
    return () => window.removeEventListener('show-schedule-calendar', handleShowCalendar);
  }, [schedulingResult]);

  // Calendar popup state
  const [calendarOpen, setCalendarOpen] = useState<string | null>(null);
  const [selectedDates, setSelectedDates] = useState<Date[]>([]);
  const [tempAvailability, setTempAvailability] = useState<{
    [date: string]: {
      start: string;
      end: string;
      available: boolean;
    }[];
  }>({});

  const [measurementSpacesLoaded, setMeasurementSpacesLoaded] = useState(false);

  // Load spaces with priority and sizing values when scheduler opens
  useEffect(() => {
    if (!open || !projectRun?.id) return;
    setMeasurementSpacesLoaded(false);

    const loadSpaces = async () => {
      try {
        // Load spaces with sizing_by_unit
        const { data: spacesData, error: spacesError } = await supabase
          .from('project_run_spaces')
          .select('id, space_name, priority, scale_value, scale_unit, sizing_by_unit')
          .eq('project_run_id', projectRun.id)
          .order('priority', { ascending: true, nullsFirst: false } as any);

        if (spacesError) throw spacesError;

        setSpaces((spacesData || []).map((space: any) => {
          const relationalSizing = (space.sizing_by_unit && typeof space.sizing_by_unit === 'object') ? space.sizing_by_unit as Record<string, number> : {};
          const sizing = Object.keys(relationalSizing).length > 0 ? relationalSizing : (space.scale_value != null && space.scale_unit ? { [space.scale_unit]: space.scale_value } : {});
          return {
            id: space.id,
            space_name: space.space_name,
            priority: space.priority,
            scaleValue: space.scale_value,
            scaleUnit: space.scale_unit,
            sizingValues: sizing
          };
        }));
        setMeasurementSpacesLoaded(true);
      } catch (error) {
        console.error('Error loading spaces for scheduler:', error);
        setSpaces([]);
      }
    };

    loadSpaces();
  }, [open, projectRun?.id]);

  useEffect(() => {
    if (!open || !user?.id) return;
    void supabase
      .from('user_profiles')
      .select('helper_count')
      .eq('user_id', user.id)
      .maybeSingle()
      .then(({ data }) => {
        const helperCount = data?.helper_count;
        if (typeof helperCount !== 'number' || helperCount <= 0) return;
        setTeamMembers((prev) => {
          const helpers = prev.filter((member) => member.type === 'helper');
          if (helpers.length >= helperCount) return prev;
          const owner = prev.find((member) => member.type === 'owner') ?? prev[0];
          if (!owner) return prev;
          const next = [...prev];
          for (let i = helpers.length; i < helperCount; i += 1) {
            next.push({
              ...owner,
              id: `helper-${i + 1}`,
              name: `Helper ${i + 1}`,
              type: 'helper',
            });
          }
          return next;
        });
      });
  }, [open, user?.id]);

  const schedulingTasks = useMemo(
    () =>
      buildSchedulingTasks({
        project,
        projectRun,
        completedSteps: new Set(projectRun.completedSteps),
        spaces,
        scheduleOptimizationMethod,
        scheduleTempo,
        prerequisites: effectiveSchedulingPrerequisites,
        executionLearningOn,
        stepStats: tileStepStats,
        paceMultiplier,
      }),
    [
      project,
      projectRun,
      spaces,
      scheduleOptimizationMethod,
      scheduleTempo,
      effectiveSchedulingPrerequisites,
      executionLearningOn,
      tileStepStats,
      paceMultiplier,
    ]
  );

  // Calculate available hours per week from team members
  const availableHoursPerWeek = useMemo(() => {
    if (teamMembers.length === 0) return 0;
    return teamMembers.reduce((total, member) => {
      const workingHours = member.workingHours || { start: '09:00', end: '17:00' };
      const startHour = parseInt(workingHours.start.split(':')[0]);
      const endHour = parseInt(workingHours.end.split(':')[0]);
      const dailyHours = endHour - startHour;
      const weeklyHours = dailyHours * 5; // Assume 5 days per week (can be adjusted)
      return total + weeklyHours;
    }, 0);
  }, [teamMembers]);

  // Update team member
  const updateTeamMember = (id: string, updates: Partial<TeamMember>) => {
    setTeamMembers(prev => prev.map(member => member.id === id ? {
      ...member,
      ...updates
    } : member));
  };

  // Remove team member
  const removeTeamMember = (id: string) => {
    setTeamMembers(prev => prev.filter(member => member.id !== id));
  };

  // Calculate risk-adjusted completion date based on risk tolerance
  const calculateRiskAdjustedDate = (baseDate: Date, tolerance: 'low' | 'medium' | 'high'): { adjustedDate: Date; totalDelay: number; includedRisks: any[] } => {
    let totalDelayDays = 0;
    const includedRisks: any[] = [];
    
    projectRisks.forEach(risk => {
      const likelihood = registerRiskLevelOrHigh(risk.likelihood);
      const scheduleImpact = risk.schedule_impact_days || 0;
      
      // Skip risks with no schedule impact
      if (scheduleImpact === 0) return;
      
      // Determine if risk should be included based on tolerance and likelihood
      let shouldInclude = false;
      let useFullImpact = false;
      
      // High-likelihood risks are ALWAYS included regardless of tolerance
      if (likelihood === 'high') {
        shouldInclude = true;
        useFullImpact = true; // Use full impact for high-likelihood risks
      } else {
        // Apply tolerance-based rules
        if (tolerance === 'low') {
          // Low tolerance: Always include all risks (certainty required)
          shouldInclude = true;
          useFullImpact = true;
        } else if (tolerance === 'medium') {
          if (likelihood === 'low') {
            // Include if impact is moderate/high (>= 3 days)
            shouldInclude = scheduleImpact >= 3;
            useFullImpact = false; // Use expected delay
          } else if (likelihood === 'medium') {
            shouldInclude = true;
            useFullImpact = false; // Use expected delay
          }
        } else if (tolerance === 'high') {
          if (likelihood === 'low') {
            // Exclude low-likelihood risks
            shouldInclude = false;
          } else if (likelihood === 'medium') {
            // Include only if impact is large (>= 7 days)
            shouldInclude = scheduleImpact >= 7;
            useFullImpact = false; // Use expected delay
          }
        }
      }
      
      if (shouldInclude) {
        // Calculate delay to add
        let delayToAdd: number;
        if (useFullImpact) {
          delayToAdd = scheduleImpact;
        } else {
          // Calculate expected delay: likelihood × impact
          const likelihoodMultiplier = likelihood === 'high' ? 0.8 : likelihood === 'medium' ? 0.5 : 0.2;
          delayToAdd = scheduleImpact * likelihoodMultiplier;
        }
        
        totalDelayDays += delayToAdd;
        includedRisks.push({
          ...risk,
          delayAdded: delayToAdd,
          useFullImpact
        });
      }
    });
    
    // Add delay to base date
    const adjustedDate = addDays(baseDate, Math.ceil(totalDelayDays));
    
    return {
      adjustedDate,
      totalDelay: totalDelayDays,
      includedRisks
    };
  };

  const memberHasAvailabilitySelection = (tm: TeamMember): boolean =>
    Object.keys(tm.availability || {}).length > 0 ||
    tm.weekendsOnly ||
    tm.weekdaysAfterFivePm ||
    Boolean(tm.availabilityPreset) ||
    (Array.isArray(tm.blackoutDates) && tm.blackoutDates.length > 0);

  const addHoursToTimeString = (time: string, extraHours: number): string => {
    const [hRaw, mRaw] = time.split(':').map(Number);
    const h = Number.isFinite(hRaw) ? hRaw : 17;
    const m = Number.isFinite(mRaw) ? mRaw : 0;
    const total = Math.min(22 * 60, Math.max(0, h * 60 + m + Math.round(extraHours * 60)));
    return `${String(Math.floor(total / 60)).padStart(2, '0')}:${String(total % 60).padStart(2, '0')}`;
  };

  // Generate schedule with advanced algorithm
  const computeAdvancedSchedule = async (overrides?: {
    teamMembers?: TeamMember[];
    targetDate?: string;
    dropDeadDate?: string;
    allowNightWork?: boolean;
  }) => {
    const effectiveTarget = overrides?.targetDate ?? targetDate;
    const effectiveDropDead = overrides?.dropDeadDate ?? dropDeadDate;
    const effectiveMembers = overrides?.teamMembers ?? teamMembers;
    const effectiveAllowNight = overrides?.allowNightWork ?? allowNightWork;

    if (!effectiveTarget || effectiveTarget.trim() === '') {
      toast({
        title: "Target date required",
        description: "Please set a target completion date before generating a schedule.",
        variant: "destructive"
      });
      return;
    }

    if (effectiveMembers.length === 0) {
      toast({
        title: "Team member required",
        description: "Please add at least one team member before generating a schedule.",
        variant: "destructive"
      });
      return;
    }

    const hasAvailability = effectiveMembers.some(memberHasAvailabilitySelection);

    if (!hasAvailability) {
      toast({
        title: "Availability required",
        description: "Please set team member availability using Quick Presets or the calendar before generating a schedule.",
        variant: "destructive"
      });
      return;
    }

    if (schedulingTasks.length === 0) {
      toast({
        title: "No tasks to schedule",
        description: "There are no tasks in your project to schedule.",
        variant: "destructive"
      });
      return;
    }

    if (!effectiveDropDead || effectiveDropDead.trim() === '') {
      toast({
        title: "Drop-dead date required",
        description: "Please set a drop-dead (latest acceptable) date.",
        variant: "destructive"
      });
      return;
    }

    if (effectiveDropDead < effectiveTarget) {
      toast({
        title: "Latest date too early",
        description: "Latest acceptable date must be on or after the target completion date.",
        variant: "destructive"
      });
      return;
    }

    setIsComputing(true);
    try {
      const goalDate = new Date(`${effectiveTarget}T12:00:00`);
      const riskAnalysis = calculateRiskAdjustedDate(goalDate, riskTolerance);
      setRiskAdjustedDate(riskAnalysis.adjustedDate);
      setLastRiskContingencyDays(riskAnalysis.totalDelay);

      const dropDeadDateObj = new Date(`${effectiveDropDead}T12:00:00`);
      if (riskAnalysis.adjustedDate > dropDeadDateObj) {
        const daysOver = Math.ceil(
          (riskAnalysis.adjustedDate.getTime() - dropDeadDateObj.getTime()) / (1000 * 60 * 60 * 24)
        );
        toast({
          title: "Schedule Risk Warning",
          description: `Risk contingency (${riskAnalysis.totalDelay}d) pushes past your latest acceptable date by ${daysOver} days. Constraint options below can recover the goal when possible.`,
          variant: "destructive",
          duration: 10000
        });
      }

      const rangeStart = new Date();
      rangeStart.setHours(0, 0, 0, 0);
      const rangeEnd = new Date(`${effectiveDropDead}T23:59:59`);

      const holidayBlackouts = noWorkOnHolidays
        ? usHolidaysInRange(rangeStart, rangeEnd).map((h) => h.date)
        : [];
      const memberBlackouts = collectMemberBlackoutDates(effectiveMembers);
      const allBlackoutYmd = [...new Set([...holidayBlackouts, ...memberBlackouts])].sort();
      const blackoutDates = allBlackoutYmd.map((ymd) => {
        const [y, m, d] = ymd.split('-').map(Number);
        return new Date(y, m - 1, d);
      });

      const schedulingInputs: SchedulingInputs = {
        targetCompletionDate: goalDate,
        dropDeadDate: dropDeadDateObj,
        timezone: Intl.DateTimeFormat().resolvedOptions().timeZone,
        tasks: schedulingTasks,
        workers: effectiveMembers.map((tm) =>
          toEngineWorker(tm, rangeStart, rangeEnd, holidayBlackouts)
        ),
        siteConstraints: {
          allowedWorkHours: {
            weekdays: {
              start: quietHours.end,
              end: quietHours.start
            },
            weekends: {
              start: quietHours.end,
              end: quietHours.start
            }
          },
          weekendsOnly: effectiveMembers.every((tm) => tm.weekendsOnly),
          allowNightWork: effectiveAllowNight,
          noiseCurfew: quietHours.start,
          lunchDuration: lunchDuration
        },
        blackoutDates,
        scheduleTempo,
        preferHelpers: effectiveMembers.some(tm => tm.type === 'helper'),
        mode: planningMode,
        scheduleOptimizationMethod: scheduleOptimizationMethod,
        riskContingencyDays: riskAnalysis.totalDelay,
      };

      const result = schedulingEngine.computeSchedule(schedulingInputs);
      setSchedulingResult(result);
      setSchedulerAccordionCollapseSignal((n) => n + 1);
      setScheduleAccordionOpen(true);
      setSchedulingSettingsOpen(false);

      requestAnimationFrame(() => {
        requestAnimationFrame(() => {
          document
            .getElementById('project-scheduler-schedule-output-anchor')
            ?.scrollIntoView({ behavior: 'smooth', block: 'start' });
        });
      });

      const finish = getScheduledFinishDate(result);
      setScheduledCompletionDate(finish);

      const persisted = await persistScheduleToProject(result, effectiveMembers, effectiveAllowNight);
      if (!persisted) {
        toast({
          title: "Schedule generated but not saved",
          description: "Your schedule is shown below, but saving to the project failed. Use Save & Commit to try again.",
          variant: "destructive",
          duration: 8000
        });
      }
    } catch (error) {
      await reportUserFacingError({
        source: 'project_schedule',
        operation: 'compute_schedule',
        userId: user?.id,
        projectId: projectRun?.projectId ?? null,
        projectRunId: projectRun?.id ?? null,
        error,
        userMessage: 'Your schedule could not be computed, so the dates on screen are unchanged.',
        notificationTitle: 'Schedule not computed',
        toastPresenter: 'ui-toast',
      });
    } finally {
      setIsComputing(false);
    }
  };

  // Add team member
  const addTeamMember = () => {
    const newMember: TeamMember = {
      id: Date.now().toString(),
      name: 'New Team Member',
      type: 'helper',
      skillLevel: 'Intermediate',
      effortLevel: 'Medium',
      maxTotalHours: 80,
      weekendsOnly: false,
      weekdaysAfterFivePm: false,
      workingHours: {
        start: '09:00',
        end: '17:00'
      },
      availability: {},
      blackoutDates: [],
      costPerHour: 25
    };
    setTeamMembers([...teamMembers, newMember]);
  };

  // Apply preset to every person on the schedule. Helpers copied from the profile
  // otherwise keep daytime hours, and the scheduler assigns the work to them.
  const applyPreset = (preset: SchedulePreset) => {
    if (teamMembers.length > 0) {
      setTeamMembers((prev) =>
        prev.map((member) => ({
          ...member,
          weekendsOnly: preset.settings.weekendsOnly,
          weekdaysAfterFivePm: preset.settings.weekdaysAfterFivePm,
          workingHours: preset.settings.workingHours,
          availabilityPreset: preset.id,
          availability: {},
        }))
      );
    } else {
      toast({
        title: "No team member",
        description: "Please add a team member first",
        variant: "destructive"
      });
    }
  };

  // Apply constraint remediation, then regenerate against the goal
  const applyRemediation = async (remediation: RemediationSuggestion) => {
    const payload = remediation.payload ?? {};
    let nextMembers = teamMembers.map((m) => ({
      ...m,
      workingHours: { ...m.workingHours },
      availability: { ...m.availability },
      blackoutDates: [...(m.blackoutDates ?? [])],
    }));
    let nextTarget = targetDate;
    let nextDropDead = dropDeadDate;
    let nextAllowNight = allowNightWork;

    if (
      remediation.type === 'increase_hours' ||
      (payload.extraHoursPerWeek && payload.weekdaysAfterFivePm)
    ) {
      if (payload.weekendsOnly === false || payload.weekdaysAfterFivePm) {
        nextAllowNight = payload.allowNightWork ?? true;
        nextMembers = nextMembers.map((member) => ({
          ...member,
          weekendsOnly: payload.weekendsOnly ?? false,
          weekdaysAfterFivePm: payload.weekdaysAfterFivePm ?? true,
          workingHours: payload.workingHours ?? member.workingHours,
        }));
      }
      const extra = payload.extraHoursPerWeek ?? 0;
      if (extra > 0) {
        nextMembers = nextMembers.map((member) => {
          const daysPerWeek = member.weekendsOnly ? 2 : member.weekdaysAfterFivePm ? 7 : 5;
          const extraPerDay = extra / Math.max(1, daysPerWeek);
          const nextEnd = addHoursToTimeString(member.workingHours?.end ?? '17:00', extraPerDay);
          const nextAvailability: TeamMember['availability'] = {};
          for (const [dateKey, slots] of Object.entries(member.availability || {})) {
            nextAvailability[dateKey] = slots.map((slot) => ({
              ...slot,
              end: addHoursToTimeString(slot.end || member.workingHours?.end || '17:00', extraPerDay),
            }));
          }
          return {
            ...member,
            workingHours: {
              start: member.workingHours?.start ?? '09:00',
              end: nextEnd,
            },
            maxTotalHours: (member.maxTotalHours || 40) + extra,
            availability: Object.keys(nextAvailability).length > 0 ? nextAvailability : member.availability,
          };
        });
      }
    } else if (remediation.type === 'add_evenings_weekends') {
      nextAllowNight = true;
      nextMembers = nextMembers.map((member) => ({
        ...member,
        weekendsOnly: false,
        weekdaysAfterFivePm: true,
        workingHours: payload.workingHours ?? { start: '17:00', end: '21:00' },
      }));
    } else if (remediation.type === 'allow_night_work') {
      nextAllowNight = true;
      const extraPerDay = 3;
      nextMembers = nextMembers.map((member) => ({
        ...member,
        weekdaysAfterFivePm: true,
        workingHours: {
          start: member.workingHours?.start ?? '09:00',
          end: addHoursToTimeString(member.workingHours?.end ?? '17:00', extraPerDay),
        },
      }));
    } else if (remediation.type === 'add_helper') {
      const primary = nextMembers[0];
      if (primary) {
        nextMembers = [
          ...nextMembers,
          {
            ...primary,
            id: `${Date.now()}`,
            name: `${primary.name || 'You'} (helper)`,
            type: 'helper',
            dbId: undefined,
          },
        ];
      }
    } else if (remediation.type === 'extend_date') {
      if (payload.newGoalDate) {
        nextTarget = payload.newGoalDate;
        if (!nextDropDead || nextDropDead < nextTarget) {
          nextDropDead = nextTarget;
        }
      }
    }

    setTeamMembers(nextMembers);
    setAllowNightWork(nextAllowNight);
    if (nextTarget !== targetDate) {
      setTargetDate(nextTarget);
    }
    if (nextDropDead !== dropDeadDate) {
      setDropDeadDate(nextDropDead);
      if (nextDropDead) {
        void persistLatestAcceptableDate(nextDropDead);
      }
    }

    await computeAdvancedSchedule({
      teamMembers: nextMembers,
      targetDate: nextTarget,
      dropDeadDate: nextDropDead,
      allowNightWork: nextAllowNight,
    });
  };

  // Open calendar for team member
  const openCalendar = (memberId: string) => {
    const member = teamMembers.find(m => m.id === memberId);
    if (member) {
      // Load existing availability dates
      const existingDates = Object.keys(member.availability).map(dateStr => new Date(dateStr));
      setSelectedDates(existingDates);
      setTempAvailability(member.availability);
      setCalendarOpen(memberId);
    }
  };

  // Handle date selection in calendar
  const handleDateSelect = (dates: Date[] | undefined) => {
    if (!dates) {
      setSelectedDates([]);
      setTempAvailability({});
      return;
    }
    setSelectedDates(dates);

    // Update temp availability for new dates
    const newTempAvailability = {
      ...tempAvailability
    };

    // Remove dates that are no longer selected
    Object.keys(tempAvailability).forEach(dateStr => {
      const dateExists = dates.some(d => format(d, 'yyyy-MM-dd') === dateStr);
      if (!dateExists) {
        delete newTempAvailability[dateStr];
      }
    });

    // Add new dates with default availability
    dates.forEach(date => {
      const dateStr = format(date, 'yyyy-MM-dd');
      if (!newTempAvailability[dateStr]) {
        newTempAvailability[dateStr] = [{
          start: '09:00',
          end: '17:00',
          available: true
        }];
      }
    });
    setTempAvailability(newTempAvailability);
  };

  // Save calendar changes
  const saveCalendarChanges = () => {
    if (!calendarOpen) return;
    updateTeamMember(calendarOpen, {
      availability: tempAvailability
    });
        setCalendarOpen(null);
    setSelectedDates([]);
    setTempAvailability({});
  };

  // Cancel calendar changes
  const cancelCalendarChanges = () => {
    setCalendarOpen(null);
    setSelectedDates([]);
    setTempAvailability({});
  };

  // Members and night work come from the caller: an applied suggestion changes both, and state
  // has not caught up by the time the result is saved.
  const persistScheduleToProject = async (
    result: SchedulingResult,
    members: TeamMember[],
    nightWork: boolean
  ): Promise<boolean> => {
    try {
      const confirmedTasks = result.scheduledTasks.filter((task) => task.status === 'confirmed');
      const scheduleEvents = {
        events: scheduleEventsFromResult(result, schedulingTasks),
        teamMembers: members,
        globalSettings: {
          quietHours: quietHours,
          noWorkOnHolidays,
          allowNightWork: nightWork,
        },
        lunchDuration: lunchDuration,
        scheduleTempo: scheduleTempo,
        planningMode: planningMode,
        lastGeneratedAt: new Date().toISOString(),
        lastScheduledAt: new Date().toISOString()
      };

      const finishAt = finishDateFromScheduleEventsBlob(scheduleEvents);
      const firstScheduleFinishAt = projectRun.planningCompletedAt
        ? (projectRun.firstScheduleFinishAt ?? finishAt ?? undefined)
        : (finishAt ?? projectRun.firstScheduleFinishAt ?? undefined);

      await updateProjectRun((current) => ({
        ...current,
        schedule_optimization_method: scheduleOptimizationMethod,
        schedule_events: scheduleEvents,
        firstScheduleFinishAt,
        ...(finishAt ? { planEndDate: finishAt } : {}),
        calendar_integration: {
          scheduledDays: confirmedTasks.reduce((acc, task) => {
            const dateKey = format(task.startTime, 'yyyy-MM-dd');
            if (!acc[dateKey]) {
              acc[dateKey] = {
                date: dateKey,
                timeSlots: []
              };
            }
            acc[dateKey].timeSlots.push({
              startTime: format(task.startTime, 'HH:mm'),
              endTime: format(task.endTime, 'HH:mm'),
              phaseId: schedulingTasks.find(t => t.id === task.taskId)?.phaseId,
              operationId: schedulingTasks.find(t => t.id === task.taskId)?.operationId
            });
            return acc;
          }, {} as Record<string, any>),
          preferences: {
            preferredStartTime: '09:00',
            maxHoursPerDay: 8,
            preferredDays: [1, 2, 3, 4, 5, 6, 0]
          }
        }
      }));

      if (executionLearningOn) {
        const estimates: StepEstimateSnapshot[] = schedulingTasks.flatMap((task) =>
          task.metadata.flywheelPlan
            ? [
                {
                  stepId: task.stepId!,
                  taskId: task.id,
                  theoretical: task.metadata.theoretical,
                  blended: task.metadata.flywheelPlan,
                  selectedHours: task.estimatedHours,
                  contingencyHours: task.percentileContingencyHours!,
                  tempo: scheduleTempo,
                },
              ]
            : []
        );
        void recordScheduleEstimateSnapshot({
          projectRun,
          project,
          tempo: scheduleTempo,
          estimates,
          source: 'manual',
        });
      }

      await recordProjectScheduleRevision({
        projectRunId: projectRun.id,
        scheduleEvents,
        source: 'manual',
        currentFirstScheduleFinishAt: projectRun.firstScheduleFinishAt,
        planningCompletedAt: projectRun.planningCompletedAt,
      });
      schedulingEngine.commitSchedule(result);
      setLastScheduledDate(new Date().toISOString());
      window.dispatchEvent(new CustomEvent('project-scheduler-updated', {
        detail: { projectRunId: projectRun.id }
      }));
      return true;
    } catch (error) {
      console.error('Error persisting schedule:', error);
      return false;
    }
  };

  const savePlannedHours = async (edits: EditableRowEdit<ProjectSchedulingTask>[]) => {
    const changes = Object.fromEntries(
      edits.map(({ row, values }) => [
        getStepCompletionKey(row.stepId!, row.metadata.spaceId),
        values.hours as number | null,
      ])
    );
    await updateProjectRun((current) => ({
      ...current,
      step_hours_overrides: mergeRowOverrides(current.step_hours_overrides ?? {}, changes),
    }));
    await appendSinglePlanningChangeEvent({
      projectRunId: projectRun.id,
      userId: user?.id,
      planningCompletedAt: projectRun.planningCompletedAt,
      event: {
        planning_tool: 'schedule',
        change_summary:
          edits.length === 1
            ? `Planned hours changed for "${edits[0].row.title}".`
            : `Planned hours changed for ${edits.length} steps.`,
        change_detail: { kind: 'planned_hours', hours: changes },
      },
    });
  };

  const saveScheduleEdits = async (edits: EditableRowEdit<ScheduleEvent>[]) => {
    const changed = new Map<string, EditableScheduleEvent>();
    let rejected = 0;
    let scheduleEvents: ProjectRun['schedule_events'];

    const applyEdits = (current: ProjectRun): ProjectRun => {
      changed.clear();
      rejected = 0;
      const saved = current.schedule_events!;
      const events = saved.events.map((event) => {
        const edit = edits.find(({ row }) => row.id === event.id);
        if (!edit || !isEditableScheduleEvent(event)) return event;
        const next = editScheduleEvent(event, edit.values as ScheduleEventChange);
        if (!next) {
          rejected += 1;
          return event;
        }
        changed.set(next.id, next);
        return next;
      });
      if (changed.size === 0) return current;
      scheduleEvents = { ...saved, events };
      const finishAt = finishDateFromScheduleEventsBlob(scheduleEvents)!;
      return {
        ...current,
        schedule_events: scheduleEvents,
        planEndDate: finishAt,
        firstScheduleFinishAt: current.planningCompletedAt
          ? (current.firstScheduleFinishAt ?? finishAt)
          : finishAt,
      };
    };

    await updateProjectRun(applyEdits);

    if (rejected > 0) {
      toast({
        title: rejected === 1 ? 'End time not changed' : `${rejected} end times not changed`,
        description: 'The end has to come after the last work session starts.',
        variant: 'destructive',
      });
    }
    if (!scheduleEvents) return;

    // The generated result on screen is what Save and Close stores, so it takes the same edits.
    setSchedulingResult((result) =>
      result
        ? {
            ...result,
            scheduledTasks: result.scheduledTasks.map((task) => {
              const event = changed.get(task.taskId);
              if (!event) return task;
              const endTime = new Date(event.endTime);
              return {
                ...task,
                workerId: event.assignedTo!,
                startTime: new Date(event.startTime),
                endTime,
                targetCompletionDate: endTime,
                isManualEdit: event.pinned === true,
                workBlocks: event.workBlocks.map((block) => ({
                  start: new Date(block.start),
                  end: new Date(block.end),
                })),
              };
            }),
          }
        : result
    );
    await recordProjectScheduleRevision({
      projectRunId: projectRun.id,
      scheduleEvents,
      source: 'manual',
      currentFirstScheduleFinishAt: projectRun.firstScheduleFinishAt,
      planningCompletedAt: projectRun.planningCompletedAt,
    });
    window.dispatchEvent(
      new CustomEvent('project-scheduler-updated', { detail: { projectRunId: projectRun.id } })
    );
  };

  const saveSchedule = async () => {
    if (!schedulingResult) return;
    const ok = await persistScheduleToProject(schedulingResult, teamMembers, allowNightWork);
    if (!ok) {
      toast({
        title: "Error saving schedule",
        description: "There was a problem saving your schedule. Please try again.",
        variant: "destructive"
      });
      return;
    }
    onPlanningToolSaved?.();
    onOpenChange(false);
  };

  // Apply optimization method (updates workflow navigation without generating schedule)
  const handleApplyOptimization = async (
    method: 'single-piece-flow' | 'batch-flow'
  ) => {
    if (!projectRun) return;
    if (method === scheduleOptimizationMethod &&
        projectRun.schedule_optimization_method === method) {
      return;
    }

    const methodLabel =
      method === 'single-piece-flow' ? 'Single-piece flow' : 'Batch flow';
    const methodImpact =
      method === 'single-piece-flow'
        ? 'Spaces will finish one after another, so you see a completed room sooner.'
        : 'Each phase runs across all spaces first, which is usually more efficient overall but delays the first finished room.';

    toast({
      title: 'Schedule architecture is changing',
      description:
        `Switching to ${methodLabel} redefines how your project schedule is built - the sequence of spaces and phases is restructured. ${methodImpact} Completed step progress is kept, but remaining dates and task order may shift.`,
      duration: 8000,
    });

    setScheduleOptimizationMethod(method);

    try {
      await updateProjectRun((current) => ({ ...current, schedule_optimization_method: method }));

      const refreshed = await autoRegenerateSchedule({
        projectRun: { ...projectRun, schedule_optimization_method: method },
        completedSteps: new Set(projectRun.completedSteps),
        updateProjectRun,
        source: 'auto_regen',
      });
      if (refreshed === 'does-not-fit') {
        toast({
          title: 'Saved schedule kept',
          description:
            'In this order the remaining work runs past your latest acceptable date. Move that date or add time, then generate again.',
          variant: 'destructive',
          duration: 10000,
        });
      }

      // Dispatch refresh event for workflow navigation + schedule dependent UI
      window.dispatchEvent(new CustomEvent('project-scheduler-updated', {
        detail: { projectRunId: projectRun.id }
      }));
      
          } catch (error) {
      toast({
        title: "Error applying optimization",
        description: "There was a problem updating the workflow navigation. Please try again.",
        variant: "destructive"
      });
      console.error('Error applying optimization:', error);
    }
  };

  // Print to PDF
  const printToPDF = async () => {
    if (!schedulingResult) return;
    try {
      const {
        default: html2canvas
      } = await import('html2canvas');
      const {
        default: jsPDF
      } = await import('jspdf');

      // Create a temporary container with the schedule content
      const printContent = document.createElement('div');
      printContent.style.padding = '20px';
      printContent.style.backgroundColor = 'white';
      printContent.style.position = 'absolute';
      printContent.style.left = '-9999px';
      const escapeHtml = (value: unknown) =>
        String(value ?? '')
          .replace(/&/g, '&amp;')
          .replace(/</g, '&lt;')
          .replace(/>/g, '&gt;')
          .replace(/"/g, '&quot;')
          .replace(/'/g, '&#039;');
      printContent.innerHTML = `
        <div style="font-family: Arial, sans-serif;">
          <h1 style="margin-bottom: 20px; color: #333;">${escapeHtml(project?.name || 'Project')} - Schedule</h1>
          <table style="width: 100%; border-collapse: collapse; font-size: 12px;">
            <thead>
              <tr style="background-color: #f3f4f6; border-bottom: 2px solid #e5e7eb;">
                <th style="text-align: left; padding: 8px; border: 1px solid #e5e7eb;">Task</th>
                <th style="text-align: left; padding: 8px; border: 1px solid #e5e7eb;">Worker</th>
                <th style="text-align: left; padding: 8px; border: 1px solid #e5e7eb;">Start</th>
                <th style="text-align: left; padding: 8px; border: 1px solid #e5e7eb; color: #15803d;">Target Complete</th>
                <th style="text-align: left; padding: 8px; border: 1px solid #e5e7eb; color: #b91c1c;">Latest Complete</th>
                <th style="text-align: left; padding: 8px; border: 1px solid #e5e7eb;">Status</th>
              </tr>
            </thead>
            <tbody>
              ${schedulingResult.scheduledTasks.filter(st => st.status === 'confirmed').sort((a, b) => new Date(a.startTime).getTime() - new Date(b.startTime).getTime()).map(scheduledTask => {
        const task = schedulingTasks.find(t => t.id === scheduledTask.taskId);
        const worker = teamMembers.find(w => w.id === scheduledTask.workerId);
        return `
                    <tr style="border-bottom: 1px solid #e5e7eb;">
                      <td style="padding: 8px; border: 1px solid #e5e7eb;">${escapeHtml(task?.title || 'Unknown')}</td>
                      <td style="padding: 8px; border: 1px solid #e5e7eb;">${escapeHtml(worker?.name || 'Unknown')}</td>
                      <td style="padding: 8px; border: 1px solid #e5e7eb;">${escapeHtml(format(scheduledTask.startTime, 'MMM dd, h:mm a'))}</td>
                      <td style="padding: 8px; border: 1px solid #e5e7eb; color: #15803d; font-weight: 500;">${escapeHtml(format(scheduledTask.targetCompletionDate, 'MMM dd, h:mm a'))}</td>
                      <td style="padding: 8px; border: 1px solid #e5e7eb; color: #b91c1c; font-weight: 500;">${escapeHtml(format(scheduledTask.latestCompletionDate, 'MMM dd, h:mm a'))}</td>
                      <td style="padding: 8px; border: 1px solid #e5e7eb;">${escapeHtml(scheduledTask.status)}</td>
                    </tr>
                  `;
      }).join('')}
            </tbody>
          </table>
        </div>
      `;
      document.body.appendChild(printContent);
      const canvas = await html2canvas(printContent, {
        scale: 2,
        backgroundColor: '#ffffff'
      });
      document.body.removeChild(printContent);
      const imgData = canvas.toDataURL('image/png');
      const pdf = new jsPDF('p', 'mm', 'a4');
      const pdfWidth = pdf.internal.pageSize.getWidth();
      const pdfHeight = canvas.height * pdfWidth / canvas.width;
      pdf.addImage(imgData, 'PNG', 0, 0, pdfWidth, pdfHeight);
      pdf.save(`${project?.name || 'project'}-schedule.pdf`);
          } catch (error) {
      console.error('PDF generation error:', error);
      toast({
        title: "PDF generation failed",
        description: "There was an error generating the PDF. Please try again.",
        variant: "destructive"
      });
    }
  };

  // Email schedule
  const emailSchedule = async () => {
    if (!schedulingResult) {
      toast({
        title: "No schedule",
        description: "Please generate a schedule first.",
        variant: "destructive"
      });
      return;
    }
    try {
      const {
        supabase
      } = await import('@/integrations/supabase/client');

      // Send notifications to team members who opted in
      for (const member of teamMembers) {
        if (!member.notificationPreferences?.email || !member.email) continue;

        // Get tasks assigned to this member
        const assignedTasks = schedulingResult.scheduledTasks.filter(st => st.workerId === member.id && st.status === 'confirmed').map(st => {
          const task = schedulingTasks.find(t => t.id === st.taskId);
          return {
            title: task?.title || 'Unknown Task',
            startTime: format(st.startTime, 'PPp'),
            endTime: format(st.endTime, 'PPp'),
            targetCompletion: format(st.targetCompletionDate, 'PPp'),
            latestCompletion: format(st.latestCompletionDate, 'PPp'),
            estimatedHours: task?.estimatedHours || 0
          };
        });
        if (assignedTasks.length === 0) continue;

        // Call edge function to send email
        // Convert to format expected by send-schedule-notification edge function
        const scheduleForEmail = assignedTasks.map((task) => ({
          taskTitle: project.name,
          subtaskTitle: task.title,
          personName: member.name,
          scheduledDate: new Date(task.startTime).toISOString(),
          scheduledHours: task.estimatedHours
        }));

        await supabase.functions.invoke('send-schedule-notification', {
          body: {
            schedule: scheduleForEmail,
            startDate: new Date(targetDate).toISOString(),
            userEmail: member.email,
            people: [{ name: member.name, id: member.id }]
          }
        });
      }
          } catch (error) {
      console.error('Error sending notifications:', error);
      toast({
        title: "Error sending notifications",
        description: "Failed to send schedule notifications. Please try again.",
        variant: "destructive"
      });
    }
  };
  const formatTime = (hours: number): string => {
    if (hours < 1) return `${Math.round(hours * 60)}m`;
    if (hours < 24) return `${Math.round(hours * 10) / 10}h`;
    const days = Math.floor(hours / 8);
    const remainingHours = hours % 8;
    return remainingHours > 0 ? `${days}d ${Math.round(remainingHours * 10) / 10}h` : `${days}d`;
  };

  const schedulerWizard = (
    <SchedulerWizard
      open={open}
      autoAdvanceReady={schedulerWizardReady}
      targetDate={targetDate}
      setTargetDate={handleTargetDateChange}
      dropDeadDate={dropDeadDate}
      setDropDeadDate={handleDropDeadDateChange}
      planningMode={planningMode}
      setPlanningMode={setPlanningMode}
      scheduleTempo={scheduleTempo}
      setScheduleTempo={setScheduleTempo}
      scheduleOptimizationMethod={scheduleOptimizationMethod}
      setScheduleOptimizationMethod={setScheduleOptimizationMethod}
      onPresetApply={applyPreset}
      teamMembers={teamMembers as any}
      addTeamMember={addTeamMember}
      removeTeamMember={removeTeamMember}
      updateTeamMember={updateTeamMember as any}
      openCalendar={openCalendar}
      onGenerateSchedule={computeAdvancedSchedule}
      isComputing={isComputing}
      onApplyOptimization={handleApplyOptimization}
      onAssignWork={() => setShowPhaseAssignment(true)}
      onOpenRiskManager={() => setShowRiskManager(true)}
      onOpenSensitivity={() => setShowSensitivity(true)}
      riskTolerance={riskTolerance}
      setRiskTolerance={setRiskTolerance}
      riskAdjustedDate={riskAdjustedDate}
      quietHours={quietHours}
      setQuietHours={setQuietHours}
      lunchDuration={lunchDuration}
      setLunchDuration={setLunchDuration}
      scheduledCompletionDate={scheduledCompletionDate}
      onOpenContractorScheduling={() => setShowContractors(true)}
      collapseAccordionSignal={schedulerAccordionCollapseSignal}
      noWorkOnHolidays={noWorkOnHolidays}
      setNoWorkOnHolidays={setNoWorkOnHolidays}
      onOpenAvailabilityAi={
        aiSchedulerAvailabilityEnabled
          ? (memberId) => {
              setAvailabilityAiFocusMemberId(memberId ?? null);
              setAvailabilityAiOpen(true);
              if (user?.id) {
                void loadContractorAvailabilityRoster(user.id).then(setAiContractorRoster);
              }
            }
          : undefined
      }
    />
  );

  // Timeline banner: the scheduled finish, and how far it lands from the goal date.
  const timelineDetail = useMemo(() => {
    const liveFinish = schedulingResult
      ? getScheduledFinishDate(schedulingResult)
      : scheduledCompletionDate;
    const finish = liveFinish ?? finishDateFromScheduleEvents(projectRun);
    if (!finish || Number.isNaN(finish.getTime())) return 'Not Yet Scheduled';
    const finishLabel = `Finishes ${format(finish, 'MMM d, yyyy')}`;
    if (!targetDate) return finishLabel;
    const goal = parseISO(targetDate);
    const daysLate = differenceInCalendarDays(finish, goal);
    const goalLabel = `${format(goal, 'MMM d')} goal`;
    if (daysLate === 0) return `${finishLabel}, on your ${goalLabel}`;
    const days = Math.abs(daysLate);
    return `${finishLabel}, ${days} ${days === 1 ? 'day' : 'days'} ${daysLate > 0 ? 'after' : 'before'} your ${goalLabel}`;
  }, [schedulingResult, scheduledCompletionDate, projectRun?.schedule_events, targetDate]);

  return (
    <>
      <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="flex h-[100dvh] max-h-[100dvh] w-full max-w-full flex-col rounded-none md:rounded-lg gap-0 overflow-hidden p-0 md:h-[min(90vh,calc(100dvh-5rem))] md:max-h-[calc(100dvh-5rem)] md:max-w-none [&>button]:hidden">
        <DialogHeader className={cn(PLANNING_TOOL_WINDOW_HEADER_CLASSNAME, 'flex-shrink-0')}>
          <div className="flex min-w-0 flex-1 items-start gap-3">
            <div className="shrink-0 rounded-lg bg-primary/10 p-2">
              <CalendarIcon className="h-4 w-4 text-primary" />
            </div>
            <div className="min-w-0 space-y-1">
              <DialogTitle className={PLANNING_TOOL_WINDOW_TITLE_CLASSNAME}>
                Schedule
              </DialogTitle>
              <p className={PLANNING_TOOL_WINDOW_SUBTITLE_CLASSNAME}>
                {getPlanningToolById('schedule').purpose}
              </p>
            </div>
          </div>
          <div className="flex shrink-0 flex-col items-end gap-2 sm:flex-row sm:items-center">
            <TableViewSwitch view={view} onViewChange={setView} />
            {schedulingResult && (
              <>
                <Button
                  variant="outline"
                  size="sm"
                  className="min-h-9 md:min-h-8"
                  onClick={() => {
                    setSchedulingSettingsOpen(true);
                    requestAnimationFrame(() => {
                      requestAnimationFrame(() => {
                        document
                          .getElementById('project-scheduler-settings-anchor')
                          ?.scrollIntoView({ behavior: 'smooth', block: 'start' });
                      });
                    });
                  }}
                >
                  <Settings2 className="mr-2 h-4 w-4" />
                  Edit Scheduling
                </Button>
                <Button
                  variant="outline"
                  size="sm"
                  className="min-h-9 md:min-h-8"
                  onClick={() => setShowCalendarView(true)}
                >
                  <CalendarIcon className="mr-2 h-4 w-4" />
                  Calendar View
                </Button>
              </>
            )}
            <PlanningToolWindowHeaderActions
              onCancel={() => onOpenChange(false)}
              onSaveAndClose={async () => {
                if (schedulingResult) {
                  await saveSchedule();
                } else {
                  onPlanningToolSaved?.();
                  onOpenChange(false);
                }
              }}
            />
          </div>
        </DialogHeader>

        <div className="px-4 pt-3 md:px-6">
          <PlanningToolKeyTakeawayBanner
            takeaway={getPlanningToolById('schedule').keyTakeaway}
            className="mb-2"
          />
        </div>
        
        {/* Last scheduled - only when a schedule exists (avoid negative "Unscheduled" on first open) */}
        {lastScheduledDate ? (
          <div className="px-4 pb-1 pt-1 md:px-6">
            <div className="flex items-center gap-2">
              <Badge variant="default" className="text-xs">
                {`Last scheduled: ${format(new Date(lastScheduledDate), 'MMM dd, yyyy')}`}
              </Badge>
            </div>
          </div>
        ) : null}

        <PlanningToolContextBanner
          projectRun={projectRun}
          label="Timeline"
          detail={timelineDetail}
        />

        {measurementSpacesLoaded && (
          <MissingScopeMeasurements
            projectRun={projectRun}
            spaces={spaces.map((space) => ({
              id: space.id,
              space_name: space.space_name,
              scale_value: space.scaleValue,
              scale_unit: space.scaleUnit,
              sizing_by_unit: space.sizingValues,
            }))}
            projectUnit={projectRun.scalingUnit ? projectRun.scalingUnit : null}
            onOpenMeasurement={onOpenScopeMeasurement}
          />
        )}

        <ScrollArea className={cn('min-h-0 flex-1', PLANNING_TOOL_WINDOW_CONTENT_PADDING_CLASSNAME)}>
          <div className="space-y-6">
            {view === 'table' ? (
              <>
                {projectRun.schedule_events?.events?.length ? (
                  <section id="project-scheduler-schedule-output-anchor" className="scroll-mt-4 space-y-2">
                    <h3 className="text-sm font-medium">Schedule</h3>
                    <ScheduleEventsTable
                      events={projectRun.schedule_events.events}
                      workers={projectRun.schedule_events.teamMembers}
                      onEdit={saveScheduleEdits}
                    />
                  </section>
                ) : null}
                <section className="space-y-2">
                  <h3 className="text-sm font-medium">Planned hours</h3>
                  <p className="text-xs text-muted-foreground">
                    New hours move dates the next time the schedule is generated or updates on its own.
                  </p>
                  <PlannedHoursTable
                    tasks={schedulingTasks}
                    phases={project.phases}
                    spaces={spaces}
                    overrides={projectRun.step_hours_overrides}
                    onEdit={savePlannedHours}
                  />
                </section>
              </>
            ) : null}

            {schedulingResult && view === 'cards' ? (
              <ScheduleResultsAccordion
                open={scheduleAccordionOpen}
                onOpenChange={setScheduleAccordionOpen}
                schedulingResult={schedulingResult}
                schedulingTasks={schedulingTasks}
                teamMembers={teamMembers}
                targetDate={targetDate}
                dropDeadDate={dropDeadDate}
                riskContingencyDays={lastRiskContingencyDays}
                isApplyingRemediation={isComputing}
                onApplyRemediation={applyRemediation}
                onViewSchedule={() => setShowScheduleView(true)}
                onPrintPdf={printToPDF}
                onEmailSchedule={emailSchedule}
              />
            ) : null}

            {schedulingResult ? (
              <Card
                id="project-scheduler-settings-anchor"
                className="scroll-mt-4"
              >
                <Collapsible
                  open={schedulingSettingsOpen}
                  onOpenChange={setSchedulingSettingsOpen}
                >
                  <CardContent className="space-y-3 p-4">
                    <CollapsibleTrigger asChild>
                      <button
                        type="button"
                        className="-mx-1 flex w-full items-center justify-between gap-2 rounded-md px-1 py-0.5 text-left hover:bg-muted/50"
                      >
                        <h3 className="flex min-w-0 items-center gap-2 text-sm font-medium">
                          <Settings2 className="h-4 w-4 shrink-0 text-muted-foreground" />
                          <span>Scheduling Settings</span>
                        </h3>
                        {schedulingSettingsOpen ? (
                          <ChevronDown className="h-4 w-4 shrink-0 text-muted-foreground" />
                        ) : (
                          <ChevronRight className="h-4 w-4 shrink-0 text-muted-foreground" />
                        )}
                      </button>
                    </CollapsibleTrigger>
                    <CollapsibleContent>
                      <div className="space-y-6 pt-1">{schedulerWizard}</div>
                    </CollapsibleContent>
                  </CardContent>
                </Collapsible>
              </Card>
            ) : (
              schedulerWizard
            )}

          </div>
        </ScrollArea>
      </DialogContent>
    </Dialog>
      
      {/* Enhanced Calendar Dialog for Team Member Availability */}
      {calendarOpen && <Dialog open={!!calendarOpen} onOpenChange={cancelCalendarChanges}>
          <DialogContent className="max-w-[95vw] md:max-w-[1000px] max-h-[90vh] p-0">
            <DialogHeader className="flex flex-row items-start justify-between gap-3 p-6 pb-4">
              <DialogTitle className="flex items-center gap-2">
                <CalendarIcon className="w-5 h-5 text-primary" />
                {teamMembers.find(m => m.id === calendarOpen)?.name} - Availability Settings
              </DialogTitle>
              <PlanningToolWindowHeaderActions
                onCancel={cancelCalendarChanges}
                onSaveAndClose={saveCalendarChanges}
              />
            </DialogHeader>
            <div className="px-6 pb-2">
              {aiSchedulerAvailabilityEnabled && (
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  className="h-8 text-xs"
                  onClick={() => {
                    const memberId = calendarOpen;
                    cancelCalendarChanges();
                    setAvailabilityAiFocusMemberId(memberId);
                    setAvailabilityAiOpen(true);
                    if (user?.id) {
                      void loadContractorAvailabilityRoster(user.id).then(setAiContractorRoster);
                    }
                  }}
                >
                  <Brain className="w-3.5 h-3.5 mr-1.5" />
                  Describe instead
                </Button>
              )}
            </div>
            
            <div className="flex flex-col md:flex-row flex-1 min-h-0">
              {/* Left Side - Calendar View */}
              <div className="flex-1 p-6 border-r">
                <div className="h-full flex flex-col">
                  <h3 className="font-semibold text-lg mb-4">Select Available Dates</h3>
                  <div className="flex-1 flex justify-center">
                    <CalendarComponent 
                      mode="multiple" 
                      selected={selectedDates} 
                      onSelect={handleDateSelect} 
                      className="w-full max-w-md" 
                      classNames={{
                        day_selected: "bg-primary text-primary-foreground hover:bg-primary hover:text-primary-foreground focus:bg-primary focus:text-primary-foreground ring-2 ring-primary/20",
                        day_today: "bg-accent text-accent-foreground font-bold",
                        day: "h-9 w-9 text-sm hover:bg-accent hover:text-accent-foreground flex items-center justify-center",
                        head_cell: "text-muted-foreground font-medium text-sm w-9",
                        cell: "h-9 w-9 text-center text-sm p-0 relative",
                        row: "flex w-full mt-2"
                      }} 
                    />
                  </div>
                  <p className="text-sm text-muted-foreground mt-4 text-center">
                    Click dates to toggle availability. Highlighted dates show custom availability.
                  </p>
                </div>
              </div>
              
              {/* Right Side - Settings Panel */}
              <div className="w-full md:w-80 p-6 bg-muted/20">
                <div className="space-y-6">
                  {/* Global Settings */}
                  <div className="space-y-4">
                    <h4 className="font-semibold text-base border-b pb-2">Global Settings</h4>
                    
                    <div className="space-y-3">
                      <div className="flex items-center space-x-3">
                        <Checkbox id="weekends-only" checked={teamMembers.find(m => m.id === calendarOpen)?.weekendsOnly || false} onCheckedChange={checked => updateTeamMember(calendarOpen!, {
                      weekendsOnly: checked as boolean,
                      weekdaysAfterFivePm: false
                    })} />
                        <Label htmlFor="weekends-only" className="text-sm font-medium">
                          Weekends Only
                        </Label>
                      </div>
                      
                      <div className="flex items-center space-x-3">
                        <Checkbox id="weekdays-after-5" checked={teamMembers.find(m => m.id === calendarOpen)?.weekdaysAfterFivePm || false} onCheckedChange={checked => updateTeamMember(calendarOpen!, {
                      weekdaysAfterFivePm: checked as boolean,
                      weekendsOnly: false
                    })} />
                        <Label htmlFor="weekdays-after-5" className="text-sm font-medium">
                          Weekdays After 5pm
                        </Label>
                      </div>
                      
                      <div className="space-y-2">
                        <Label className="text-sm font-medium">Max Total Hours</Label>
                        <Input type="number" min="1" value={teamMembers.find(m => m.id === calendarOpen)?.maxTotalHours || 40} onChange={e => updateTeamMember(calendarOpen!, {
                      maxTotalHours: parseInt(e.target.value) || 40
                    })} className="h-9" />
                      </div>
                    </div>
                  </div>
                  
                  {/* Daily Settings */}
                  <div className="space-y-4">
                    <h4 className="font-semibold text-base border-b pb-2">Daily Settings</h4>
                    
                    {selectedDates.length > 0 ? <div className="space-y-3">
                        <p className="text-sm text-muted-foreground">
                          Settings for {selectedDates.length} selected date(s)
                        </p>
                        
                        <div className="grid grid-cols-2 gap-2">
                          <div className="space-y-1">
                            <Label className="text-xs font-medium">Start Time</Label>
                            <Input type="time" value={selectedDates.length > 0 && tempAvailability[format(selectedDates[0], 'yyyy-MM-dd')]?.[0]?.start || '09:00'} onChange={e => {
                        const newValue = e.target.value;
                        selectedDates.forEach(date => {
                          const dateStr = format(date, 'yyyy-MM-dd');
                          setTempAvailability(prev => ({
                            ...prev,
                            [dateStr]: [{
                              start: newValue,
                              end: prev[dateStr]?.[0]?.end || '17:00',
                              available: true
                            }]
                          }));
                        });
                      }} className="h-8 text-xs" />
                          </div>
                          
                          <div className="space-y-1">
                            <Label className="text-xs font-medium">End Time</Label>
                            <Input type="time" value={selectedDates.length > 0 && tempAvailability[format(selectedDates[0], 'yyyy-MM-dd')]?.[0]?.end || '17:00'} onChange={e => {
                        const newValue = e.target.value;
                        selectedDates.forEach(date => {
                          const dateStr = format(date, 'yyyy-MM-dd');
                          setTempAvailability(prev => ({
                            ...prev,
                            [dateStr]: [{
                              start: prev[dateStr]?.[0]?.start || '09:00',
                              end: newValue,
                              available: true
                            }]
                          }));
                        });
                      }} className="h-8 text-xs" />
                          </div>
                        </div>
                        
                        <div className="bg-background p-3 rounded-lg border">
                          <h5 className="text-xs font-medium mb-2">Selected Dates Preview</h5>
                          <div className="space-y-1 max-h-32 overflow-y-auto">
                            {selectedDates.slice(0, 5).map(date => {
                        const dateStr = format(date, 'yyyy-MM-dd');
                        const timeSlot = tempAvailability[dateStr]?.[0];
                        return <div key={date.toISOString()} className="text-xs flex justify-between">
                                  <span>{format(date, 'MMM dd')}</span>
                                  <span className="text-muted-foreground">
                                    {timeSlot ? `${timeSlot.start} - ${timeSlot.end}` : '09:00 - 17:00'}
                                  </span>
                                </div>;
                      })}
                            {selectedDates.length > 5 && <div className="text-xs text-muted-foreground text-center">
                                +{selectedDates.length - 5} more
                              </div>}
                          </div>
                        </div>
                      </div> : <p className="text-sm text-muted-foreground">
                        Click on calendar dates to configure daily settings
                      </p>}
                  </div>
                  
                  {/* Summary */}
                  <div className="bg-primary/5 p-3 rounded-lg border border-primary/20">
                    <h5 className="text-sm font-medium text-primary mb-1">Summary</h5>
                    <p className="text-xs text-primary/80">
                      {selectedDates.length} custom dates configured
                    </p>
                  </div>
                </div>
              </div>
            </div>
            
            <div className="border-t px-6 py-3 text-sm text-muted-foreground">
              {selectedDates.length} dates with custom availability
            </div>
          </DialogContent>
        </Dialog>}

    {/* Assign Work Dialog */}
    <Dialog open={showPhaseAssignment} onOpenChange={setShowPhaseAssignment}>
      <DialogContent className="w-[90vw] max-w-[90vw] md:max-w-6xl h-[85vh] p-0 gap-0">
        <DialogHeader className="p-4 border-b flex flex-row items-center justify-between">
          <DialogTitle>Assign Work to Team Members</DialogTitle>
          <Button
            variant="ghost"
            size="icon"
            onClick={() => setShowPhaseAssignment(false)}
            className="h-6 w-6"
          >
            <X className="h-4 w-4" />
          </Button>
        </DialogHeader>
        <div className="p-4 flex-1 overflow-auto">
          {user && projectRun?.id && (
            <PhaseAssignment
              projectRunId={projectRun.id}
              phases={project.phases}
              teamMembers={teamMembers as any}
              userId={user.id}
            />
          )}
        </div>
      </DialogContent>
    </Dialog>


    {/* Add Contractor Scheduling Dialog */}
    <Dialog open={showContractors} onOpenChange={setShowContractors}>
      <DialogContent className="w-full h-screen max-w-full max-h-full md:max-w-[min(90vw,calc(100vw-2rem))] md:h-[min(90vh,calc(100dvh-5rem))] md:max-h-[calc(100dvh-5rem)] md:rounded-lg p-0 overflow-hidden flex flex-col [&>button]:hidden">
        <DialogHeader className={cn(PLANNING_TOOL_WINDOW_HEADER_CLASSNAME, 'flex-shrink-0')}>
          <DialogTitle className={PLANNING_TOOL_WINDOW_TITLE_CLASSNAME}>
            Add contractor scheduling
          </DialogTitle>
          <PlanningToolWindowHeaderActions
            onCancel={() => setShowContractors(false)}
            onSaveAndClose={() => setShowContractors(false)}
          />
        </DialogHeader>
        <div className={cn('min-h-0 flex-1 overflow-y-auto', PLANNING_TOOL_WINDOW_CONTENT_PADDING_CLASSNAME)}>
          {projectRun?.id && (
            <ProjectContractors
              projectRunId={projectRun.id}
              phases={project.phases}
            />
          )}
        </div>
      </DialogContent>
    </Dialog>

    {/* Schedule Calendar View */}
    {schedulingResult && (
      <ScheduleCalendarView
        open={showCalendarView}
        onOpenChange={setShowCalendarView}
        scheduledTasks={schedulingResult.scheduledTasks}
        tasks={schedulingTasks}
        workers={teamMembers}
        targetDate={targetDate}
        latestDate={dropDeadDate}
      />
    )}
    
    {/* Risk Manager Dialog */}
    <RiskManagementWindow
      open={showRiskManager}
      onOpenChange={setShowRiskManager}
      projectId={project.id}
      projectRunId={projectRun.id}
      mode="run"
    />

    {/* Schedule View Dialog - Full screen with tabs */}
    <ScheduleViewDialog
      open={showScheduleView}
      onOpenChange={setShowScheduleView}
      schedulingResult={schedulingResult}
      planningMode={planningMode}
      schedulingTasks={schedulingTasks}
      teamMembers={teamMembers}
      targetDate={targetDate}
      latestDate={dropDeadDate}
    />

    {/* AI availability text entry */}
    {aiSchedulerAvailabilityEnabled && (
      <AvailabilityAiSheet
        open={availabilityAiOpen}
        onOpenChange={setAvailabilityAiOpen}
        teamMembers={teamMembers}
        onTeamMembersChange={(members) => {
          setTeamMembers((prev) =>
            prev.map((p) => {
              const updated = members.find((m) => m.id === p.id);
              if (!updated) return p;
              return {
                ...p,
                weekendsOnly: updated.weekendsOnly,
                weekdaysAfterFivePm: updated.weekdaysAfterFivePm,
                workingHours: updated.workingHours,
                availability: updated.availability,
                blackoutDates: updated.blackoutDates ?? [],
              };
            })
          );
        }}
        contractors={aiContractorRoster}
        onContractorsChange={(next) => {
          setAiContractorRoster(next as (ContractorAvailabilityShape & { dbId?: string })[]);
          void persistContractorAvailabilityPatches(next).catch(async (err) => {
            await reportUserFacingError({
              source: 'project_schedule',
              operation: 'save_contractor_availability',
              userId: user?.id,
              projectId: projectRun?.projectId ?? null,
              projectRunId: projectRun?.id ?? null,
              error: err,
              userMessage: 'Contractor availability was not saved.',
              notificationTitle: 'Contractor availability not saved',
              toastPresenter: 'ui-toast',
            });
          });
        }}
        targetDate={targetDate}
        dropDeadDate={dropDeadDate}
        focusMemberId={availabilityAiFocusMemberId}
      />
    )}

    <ScheduleSensitivity
      open={showSensitivity}
      onOpenChange={setShowSensitivity}
      schedulingResult={schedulingResult}
      riskTolerance={riskTolerance}
      scheduleTempo={scheduleTempo}
      planningMode={planningMode}
      availableHoursPerWeek={availableHoursPerWeek}
      targetDate={targetDate}
      tasks={schedulingTasks}
      executionLearningActive={executionLearningOn}
    />
    </>
  );
};