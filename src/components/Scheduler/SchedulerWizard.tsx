import React, { useState, useEffect, useCallback } from 'react';
import { Card, CardContent } from '@/components/ui/card';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { PLANNING_TOOL_PRIMARY_CTA_CLASSNAME } from '@/components/PlanningWizardSteps/planningToolWindowChrome';
import { Label } from '@/components/ui/label';
import { cn } from '@/lib/utils';
import { Input } from '@/components/ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from '@/components/ui/collapsible';
import { Badge } from '@/components/ui/badge';
import { Checkbox } from '@/components/ui/checkbox';
import { QuickSchedulePresets, SchedulePreset } from './QuickSchedulePresets';
import { useSteppedAutoAdvance } from '@/hooks/useSteppedAutoAdvance';
import { 
  Target, 
  AlertTriangle,
  AlertCircle,
  Calendar, 
  Clock,
  ChevronDown,
  ChevronRight,
  Settings,
  Zap,
  Plus,
  Trash2,
  Users,
  Brain,
  Info,
  Loader2,
  Shield,
  TrendingUp,
  Briefcase,
  Sparkles,
} from 'lucide-react';
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from '@/components/ui/tooltip';
import { format, addDays } from 'date-fns';
import { PlanningMode, ScheduleTempo } from '@/interfaces/Scheduling';

interface TeamMember {
  id: string;
  name: string;
  type: 'owner' | 'helper';
  skillLevel: 'novice' | 'intermediate' | 'expert';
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
  blackoutDates?: string[];
  costPerHour?: number;
  email?: string;
  phone?: string;
  notificationPreferences?: {
    email: boolean;
    sms: boolean;
  };
}

interface SchedulerWizardProps {
  targetDate: string;
  setTargetDate: (date: string) => void;
  dropDeadDate: string;
  setDropDeadDate: (date: string) => void;
  planningMode: PlanningMode;
  setPlanningMode: (mode: PlanningMode) => void;
  scheduleTempo: ScheduleTempo;
  setScheduleTempo: (tempo: ScheduleTempo) => void;
  scheduleOptimizationMethod: 'single-piece-flow' | 'batch-flow';
  setScheduleOptimizationMethod: (method: 'single-piece-flow' | 'batch-flow') => void;
  onPresetApply: (preset: SchedulePreset) => void;
  teamMembers: TeamMember[];
  addTeamMember: () => void;
  removeTeamMember: (id: string) => void;
  updateTeamMember: (id: string, updates: Partial<TeamMember>) => void;
  openCalendar: (memberId: string) => void;
  onGenerateSchedule: () => void;
  isComputing: boolean;
  onApplyOptimization?: (method: 'single-piece-flow' | 'batch-flow') => void;
  onAssignWork?: () => void;
  onOpenRiskManager?: () => void;
  onOpenSensitivity?: () => void;
  riskTolerance?: 'low' | 'medium' | 'high';
  setRiskTolerance?: (tolerance: 'low' | 'medium' | 'high') => void;
  riskAdjustedDate?: Date | null;
  quietHours?: { start: string; end: string; };
  setQuietHours?: (hours: { start: string; end: string; }) => void;
  lunchDuration?: number;
  setLunchDuration?: (duration: number) => void;
  scheduledCompletionDate?: Date | null;
  onOpenContractorScheduling?: () => void;
  /** Increment after a successful generate to collapse all wizard sections */
  collapseAccordionSignal?: number;
  noWorkOnHolidays?: boolean;
  setNoWorkOnHolidays?: (value: boolean) => void;
  onOpenAvailabilityAi?: (focusMemberId?: string | null) => void;
  /** Parent schedule dialog open - reset to Target dates on each open. */
  open?: boolean;
  /** When false, auto-advance is paused (e.g. while kickoff dates hydrate). */
  autoAdvanceReady?: boolean;
}

type SchedulerAccordionKey = 'dates' | 'availability' | 'tempo' | 'advanced';

export const SchedulerWizard: React.FC<SchedulerWizardProps> = ({
  targetDate,
  setTargetDate,
  onOpenSensitivity,
  dropDeadDate,
  setDropDeadDate,
  planningMode,
  setPlanningMode,
  scheduleTempo,
  setScheduleTempo,
  scheduleOptimizationMethod,
  setScheduleOptimizationMethod,
  onPresetApply,
  teamMembers,
  addTeamMember,
  removeTeamMember,
  updateTeamMember,
  openCalendar,
  onGenerateSchedule,
  isComputing,
  onApplyOptimization,
  onAssignWork,
  onOpenRiskManager,
  riskTolerance = 'medium',
  setRiskTolerance,
  riskAdjustedDate,
  quietHours,
  setQuietHours,
  lunchDuration = 30,
  setLunchDuration,
  scheduledCompletionDate,
  onOpenContractorScheduling,
  collapseAccordionSignal = 0,
  noWorkOnHolidays = false,
  setNoWorkOnHolidays,
  onOpenAvailabilityAi,
  open = true,
  autoAdvanceReady = true,
}) => {
  /** Which collapsible step (1–4) is expanded; Generate is always visible below. */
  const [openSection, setOpenSection] = useState<SchedulerAccordionKey | null>('dates');
  const [schedulingAlgorithmHelpOpen, setSchedulingAlgorithmHelpOpen] = useState(false);
  /** User confirmed tempo on this visit (defaults alone do not count as completing the step). */
  const [tempoConfirmed, setTempoConfirmed] = useState(false);
  /** Bumps on each dialog open so auto-advance re-seeds without skipping Target dates. */
  const [openSessionKey, setOpenSessionKey] = useState(0);

  useEffect(() => {
    if (!open) return;
    setOpenSection('dates');
    setTempoConfirmed(false);
    setOpenSessionKey((n) => n + 1);
  }, [open]);

  useEffect(() => {
    if (collapseAccordionSignal <= 0) return;
    setOpenSection(null);
  }, [collapseAccordionSignal]);

  useEffect(() => {
    setTempoConfirmed(false);
  }, [collapseAccordionSignal]);
  
  // Check if availability has been selected (either quick preset or individual)
  const hasAvailabilitySelected = teamMembers.some(member => 
    Object.keys(member.availability).length > 0 || 
    member.weekendsOnly || 
    member.weekdaysAfterFivePm ||
    Boolean(member.availabilityPreset) ||
    (member.blackoutDates && member.blackoutDates.length > 0)
  );

  const setOpenSectionStable = useCallback((next: string) => {
    setOpenSection(next as SchedulerAccordionKey);
  }, []);

  useSteppedAutoAdvance({
    enabled: open && autoAdvanceReady,
    resetKey: openSessionKey,
    activeStep: openSection,
    setActiveStep: setOpenSectionStable,
    steps: [
      { key: 'dates', isComplete: Boolean(targetDate), next: 'availability' },
      { key: 'availability', isComplete: hasAvailabilitySelected, next: 'tempo' },
      { key: 'tempo', isComplete: tempoConfirmed, next: 'advanced' },
    ],
  });
  
  const handleCustomizeAvailability = () => {
    setOpenSection('advanced');
    setTimeout(() => {
      document.querySelector('[data-team-members-section]')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }, 100);
  };

  const focusSection = (key: SchedulerAccordionKey) => () => setOpenSection(key);

  const selectTempo = (tempo: ScheduleTempo) => {
    setScheduleTempo(tempo);
    setTempoConfirmed(true);
  };

  return (
    <div className="space-y-4">
      {/* Step 1: Target Dates */}
      <Card>
        <Collapsible
          open={openSection === 'dates'}
          onOpenChange={(next) => {
            if (next) setOpenSection('dates');
            else setOpenSection((p) => (p === 'dates' ? null : p));
          }}
        >
          <CardContent className="p-4 space-y-3">
            <CollapsibleTrigger asChild>
              <button
                type="button"
                className="w-full flex items-center justify-between gap-2 text-left rounded-md hover:bg-muted/50 -mx-1 px-1 py-0.5"
              >
                <h3 className="text-sm font-medium flex items-center gap-2">
                  <div className="w-6 h-6 rounded-full bg-primary text-primary-foreground flex items-center justify-center text-xs font-bold shrink-0">
                    1
                  </div>
                  <span>Target dates</span>
                </h3>
                {openSection === 'dates' ? (
                  <ChevronDown className="w-4 h-4 shrink-0 text-muted-foreground" />
                ) : (
                  <ChevronRight className="w-4 h-4 shrink-0 text-muted-foreground" />
                )}
              </button>
            </CollapsibleTrigger>
            <CollapsibleContent>
              <div onPointerDownCapture={focusSection('dates')}>
                {scheduledCompletionDate && (
                  <div className="mb-4 p-4 bg-primary/5 border border-primary/20 rounded-lg space-y-2">
                    <div>
                      <div className="text-2xl font-bold text-primary">
                        Scheduled completion date: {format(scheduledCompletionDate, 'MMMM dd, yyyy')}
                      </div>
                      <div className="text-xs text-muted-foreground mt-1">
                        Goal completion date: {targetDate ? format(new Date(targetDate), 'MMMM dd, yyyy') : 'Not set'}
                      </div>
                    </div>
                  </div>
                )}

                <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-1">
                  <div>
                    <Label className="text-xs font-medium flex items-center gap-1">
                      <Target className="w-3 h-3" />
                      Target Completion
                    </Label>
                    <Input
                      type="date"
                      value={targetDate}
                      onChange={(e) => setTargetDate(e.target.value)}
                      className="mt-1 h-9"
                    />
                    <p className="text-xs text-muted-foreground mt-1">Your goal date</p>
                  </div>

                  <div>
                    <Label className="text-xs font-medium flex items-center gap-1">
                      <AlertTriangle className="w-3 h-3 text-destructive" />
                      Latest Acceptable Date
                    </Label>
                    <Input
                      type="date"
                      value={dropDeadDate}
                      min={targetDate || undefined}
                      onChange={(e) => setDropDeadDate(e.target.value)}
                      className="mt-1 h-9"
                    />
                    <p className="text-xs text-muted-foreground mt-1">Absolute deadline</p>
                  </div>
                </div>
              </div>
            </CollapsibleContent>
          </CardContent>
        </Collapsible>
      </Card>

      {/* Step 2: Availability */}
      <Card>
        <Collapsible
          open={openSection === 'availability'}
          onOpenChange={(next) => {
            if (next) setOpenSection('availability');
            else setOpenSection((p) => (p === 'availability' ? null : p));
          }}
        >
          <CardContent className="p-4 space-y-3">
            <CollapsibleTrigger asChild>
              <button
                type="button"
                className="w-full flex items-center justify-between gap-2 text-left rounded-md hover:bg-muted/50 -mx-1 px-1 py-0.5"
              >
                <h3 className="text-sm font-medium flex min-w-0 items-center gap-2">
                  <div className="w-6 h-6 rounded-full bg-primary text-primary-foreground flex items-center justify-center text-xs font-bold shrink-0">
                    2
                  </div>
                  <span>Availability</span>
                  {!hasAvailabilitySelected ? (
                    <span className="inline-flex items-center gap-1 rounded-full border border-warning-soft/40 bg-warning-soft/10 px-1.5 py-0.5 text-[10px] font-medium leading-none text-warning-soft">
                      <AlertCircle className="h-3 w-3 shrink-0" aria-hidden />
                      Missing
                    </span>
                  ) : null}
                </h3>
                {openSection === 'availability' ? (
                  <ChevronDown className="w-4 h-4 shrink-0 text-muted-foreground" />
                ) : (
                  <ChevronRight className="w-4 h-4 shrink-0 text-muted-foreground" />
                )}
              </button>
            </CollapsibleTrigger>
            <CollapsibleContent>
              <div className="space-y-3 pt-1" onPointerDownCapture={focusSection('availability')}>
                <QuickSchedulePresets onPresetSelect={onPresetApply} teamMembers={teamMembers} />

                <div className="flex items-center space-x-2 pt-2">
                  <Checkbox
                    id="no-holidays"
                    checked={noWorkOnHolidays}
                    onCheckedChange={(checked) => setNoWorkOnHolidays?.(checked as boolean)}
                  />
                  <Label htmlFor="no-holidays" className="text-xs cursor-pointer">
                    No work on national holidays
                  </Label>
                </div>

                <div className="flex flex-col gap-2 mt-3">
                  {onOpenAvailabilityAi && (
                    <Button
                      type="button"
                      variant="default"
                      size="sm"
                      onClick={() => onOpenAvailabilityAi(null)}
                      className="w-1/2 h-9 text-xs"
                    >
                      <Sparkles className="w-3.5 h-3.5 mr-1.5" />
                      Customize Availability
                    </Button>
                  )}
                  <div className="flex gap-2">
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={handleCustomizeAvailability}
                      className="h-8 flex-1 px-2 text-xs"
                    >
                      <Users className="w-3.5 h-3.5 mr-1.5 shrink-0" />
                      Edit Availability
                    </Button>
                    {onOpenContractorScheduling && (
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        onClick={onOpenContractorScheduling}
                        className="h-8 flex-1 px-2 text-xs"
                      >
                        <Briefcase className="w-3.5 h-3.5 mr-1.5 shrink-0" />
                        Add contractor scheduling
                      </Button>
                    )}
                  </div>
                </div>
              </div>
            </CollapsibleContent>
          </CardContent>
        </Collapsible>
      </Card>

      {/* Step 3: Tempo */}
      <Card>
        <Collapsible
          open={openSection === 'tempo'}
          onOpenChange={(next) => {
            if (next) setOpenSection('tempo');
            else setOpenSection((p) => (p === 'tempo' ? null : p));
          }}
        >
          <CardContent className="p-4 space-y-3">
            <CollapsibleTrigger asChild>
              <button
                type="button"
                className="w-full flex items-center justify-between gap-2 text-left rounded-md hover:bg-muted/50 -mx-1 px-1 py-0.5"
              >
                <h3 className="text-sm font-medium flex items-center gap-2">
                  <div className="w-6 h-6 rounded-full bg-primary text-primary-foreground flex items-center justify-center text-xs font-bold shrink-0">
                    3
                  </div>
                  <span>Tempo</span>
                </h3>
                {openSection === 'tempo' ? (
                  <ChevronDown className="w-4 h-4 shrink-0 text-muted-foreground" />
                ) : (
                  <ChevronRight className="w-4 h-4 shrink-0 text-muted-foreground" />
                )}
              </button>
            </CollapsibleTrigger>
            <CollapsibleContent>
              <div className="space-y-2 pt-1" onPointerDownCapture={focusSection('tempo')}>
            <TooltipProvider delayDuration={100}>
              <Tooltip>
                <TooltipTrigger asChild>
                  <Label className="flex cursor-help items-center gap-1 text-xs font-medium">
                    <Clock className="h-3 w-3" />
                    Schedule Tempo
                    <Info className="h-3 w-3 text-muted-foreground" />
                  </Label>
                </TooltipTrigger>
                <TooltipContent className="max-w-sm p-3 text-xs">
                  <p>
                    Picks which time band each step uses when building the schedule: Fast-track the
                    low end, Steady the middle, Extended the high end.
                  </p>
                </TooltipContent>
              </Tooltip>
            </TooltipProvider>
            <div className="grid min-w-0 grid-cols-3 gap-2">
              <Button
                variant={scheduleTempo === 'fast_track' ? 'default' : 'outline'}
                size="sm"
                onClick={() => selectTempo('fast_track')}
                className="h-auto min-w-0 w-full flex flex-col items-stretch justify-start gap-1 overflow-hidden px-2.5 py-2 text-left sm:gap-1.5 sm:px-3 sm:py-2.5"
              >
                <div className="flex min-w-0 items-center gap-1.5">
                  <Zap className={`h-4 w-4 shrink-0 ${scheduleTempo === 'fast_track' ? 'text-primary-foreground' : ''}`} />
                  <span className={`min-w-0 text-sm font-semibold leading-tight ${scheduleTempo === 'fast_track' ? 'text-primary-foreground' : ''}`}>
                    Fast-track
                  </span>
                </div>
                <span
                  className={`min-w-0 break-words text-xs leading-snug text-pretty ${scheduleTempo === 'fast_track' ? 'text-primary-foreground/90' : 'text-muted-foreground'}`}
                >
                  Top 10% speed; best for skilled teams.
                </span>
              </Button>
              <Button
                variant={scheduleTempo === 'steady' ? 'default' : 'outline'}
                size="sm"
                onClick={() => selectTempo('steady')}
                className="h-auto min-w-0 w-full flex flex-col items-stretch justify-start gap-1 overflow-hidden px-2.5 py-2 text-left sm:gap-1.5 sm:px-3 sm:py-2.5"
              >
                <div className="flex min-w-0 items-center gap-1.5">
                  <Clock className={`h-4 w-4 shrink-0 ${scheduleTempo === 'steady' ? 'text-primary-foreground' : ''}`} />
                  <span className={`min-w-0 text-sm font-semibold leading-tight ${scheduleTempo === 'steady' ? 'text-primary-foreground' : ''}`}>
                    Steady
                  </span>
                </div>
                <span
                  className={`min-w-0 break-words text-xs leading-snug text-pretty ${scheduleTempo === 'steady' ? 'text-primary-foreground/90' : 'text-muted-foreground'}`}
                >
                  Standard pace; balanced, not rushed.
                </span>
              </Button>
              <Button
                variant={scheduleTempo === 'extended' ? 'default' : 'outline'}
                size="sm"
                onClick={() => selectTempo('extended')}
                className="h-auto min-w-0 w-full flex flex-col items-stretch justify-start gap-1 overflow-hidden px-2.5 py-2 text-left sm:gap-1.5 sm:px-3 sm:py-2.5"
              >
                <div className="flex min-w-0 items-center gap-1.5">
                  <Settings className={`h-4 w-4 shrink-0 ${scheduleTempo === 'extended' ? 'text-primary-foreground' : ''}`} />
                  <span className={`min-w-0 text-sm font-semibold leading-tight ${scheduleTempo === 'extended' ? 'text-primary-foreground' : ''}`}>
                    Extended
                  </span>
                </div>
                <span
                  className={`min-w-0 break-words text-xs leading-snug text-pretty ${scheduleTempo === 'extended' ? 'text-primary-foreground/90' : 'text-muted-foreground'}`}
                >
                  Longest timelines; ideal for beginners or low-urgency projects.
                </span>
              </Button>
            </div>
              </div>
            </CollapsibleContent>
          </CardContent>
        </Collapsible>
      </Card>

      {/* Advanced Settings */}
      <Card>
        <Collapsible
          open={openSection === 'advanced'}
          onOpenChange={(next) => {
            if (next) setOpenSection('advanced');
            else setOpenSection((p) => (p === 'advanced' ? null : p));
          }}
        >
          <CardContent className="p-4 pb-2">
            <CollapsibleTrigger asChild>
              <Button
                variant="ghost"
                className="w-full justify-between p-0 h-auto mb-2"
              >
                <div className="flex items-center gap-2">
                  <Settings className="w-4 h-4 text-muted-foreground" />
                  <span className="text-sm font-medium">Advanced Options</span>
                </div>
                {openSection === 'advanced' ? (
                  <ChevronDown className="w-4 h-4" />
                ) : (
                  <ChevronRight className="w-4 h-4" />
                )}
              </Button>
            </CollapsibleTrigger>
            <p className="text-xs text-muted-foreground">
              Use this section to define specific schedule detail and work assignments.
            </p>
          </CardContent>

          <CollapsibleContent>
            <CardContent className="pt-0 pb-2 px-4">
              <div className="space-y-4 pt-3 border-t" onPointerDownCapture={focusSection('advanced')}>
                {/* Advanced Action Buttons */}
                <div className="flex gap-1.5">
                  {onAssignWork && (
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={onAssignWork}
                      className="h-7 px-2 text-xs bg-info/10 hover:bg-info/15 text-info border-info/40"
                    >
                      <Users className="w-3 h-3 mr-1" />
                      Assign Work
                    </Button>
                  )}
                  {onOpenRiskManager && (
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={onOpenRiskManager}
                      className="h-7 px-2 text-xs bg-warning-soft/10 hover:bg-warning-soft/15 text-warning-soft border-warning-soft/40"
                    >
                      <Shield className="w-3 h-3 mr-1" />
                      Risk Manager
                    </Button>
                  )}
                  {onOpenSensitivity && (
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={onOpenSensitivity}
                      className="h-7 px-2 text-xs bg-category-3/10 hover:bg-category-3/15 text-category-3 border-category-3/40"
                    >
                      <TrendingUp className="w-3 h-3 mr-1" />
                      Schedule Sensitivity
                    </Button>
                  )}
                </div>
                
                {/* Risk Tolerance Setting */}
                {setRiskTolerance && (
                  <div className="pt-3 border-t">
                    <TooltipProvider delayDuration={100}>
                      <Tooltip>
                        <TooltipTrigger asChild>
                          <Label className="text-xs font-medium mb-2 flex items-center gap-1 cursor-help">
                            <Shield className="w-3.5 h-3.5" />
                            Risk Tolerance
                            <Info className="w-3 h-3 text-muted-foreground" />
                          </Label>
                        </TooltipTrigger>
                        <TooltipContent className="max-w-md text-xs p-3">
                          <div className="space-y-2">
                            <p className="font-semibold">High Risk Tolerance:</p>
                            <p>If in a newer home with excellent history of work and no known or experienced issues - set risk tolerance to high.</p>
                            <p className="font-semibold mt-3">Default (Medium):</p>
                            <p>Default value is somewhere in between.</p>
                            <p className="font-semibold mt-3">Low Risk Tolerance:</p>
                            <p>If in an older home or one with known issues including workmanship gaps - no problem! It's more likely this home will have surprises - plan for it!</p>
                          </div>
                        </TooltipContent>
                      </Tooltip>
                    </TooltipProvider>
                    <div className="grid grid-cols-3 gap-2">
                      <Button
                        variant={riskTolerance === 'low' ? 'default' : 'outline'}
                        size="sm"
                        onClick={() => setRiskTolerance('low')}
                        className="h-auto flex flex-col items-start justify-start gap-1 p-3"
                      >
                        <span className={`text-xs font-medium ${riskTolerance === 'low' ? 'text-primary-foreground' : ''}`}>Low</span>
                        <span className={`text-[10px] text-left leading-tight ${riskTolerance === 'low' ? 'text-primary-foreground/90' : 'text-muted-foreground'}`}>
                          Certainty required
                        </span>
                      </Button>
                      <Button
                        variant={riskTolerance === 'medium' ? 'default' : 'outline'}
                        size="sm"
                        onClick={() => setRiskTolerance('medium')}
                        className="h-auto flex flex-col items-start justify-start gap-1 p-3"
                      >
                        <span className={`text-xs font-medium ${riskTolerance === 'medium' ? 'text-primary-foreground' : ''}`}>Medium</span>
                        <span className={`text-[10px] text-left leading-tight ${riskTolerance === 'medium' ? 'text-primary-foreground/90' : 'text-muted-foreground'}`}>
                          Balanced approach
                        </span>
                      </Button>
                      <Button
                        variant={riskTolerance === 'high' ? 'default' : 'outline'}
                        size="sm"
                        onClick={() => setRiskTolerance('high')}
                        className="h-auto flex flex-col items-start justify-start gap-1 p-3"
                      >
                        <span className={`text-xs font-medium ${riskTolerance === 'high' ? 'text-primary-foreground' : ''}`}>High</span>
                        <span className={`text-[10px] text-left leading-tight ${riskTolerance === 'high' ? 'text-primary-foreground/90' : 'text-muted-foreground'}`}>
                          Optimistic planning
                        </span>
                      </Button>
                    </div>
                    <p className="text-[10px] text-muted-foreground mt-2">
                      Risk tolerance affects which risks are factored into the schedule timeline
                    </p>
                  </div>
                )}
                
                <div>
                  <Label className="text-xs font-medium mb-2">Planning Detail Level</Label>
                  <div className="grid grid-cols-3 gap-2">
                    <Button
                      variant={planningMode === 'quick' ? 'default' : 'outline'}
                      size="sm"
                      onClick={() => setPlanningMode('quick')}
                      className="h-auto flex flex-col items-start justify-start gap-1 p-3"
                    >
                      <div className="flex items-center gap-1.5 w-full">
                        <Brain className={`w-3.5 h-3.5 flex-shrink-0 ${planningMode === 'quick' ? 'text-primary-foreground' : ''}`} />
                        <span className={`text-xs font-medium ${planningMode === 'quick' ? 'text-primary-foreground' : ''}`}>Quick</span>
                      </div>
                      <span className={`text-[10px] text-left leading-tight ${planningMode === 'quick' ? 'text-primary-foreground/90' : 'text-muted-foreground'}`}>
                        Phases / milestones
                      </span>
                    </Button>
                    <Button
                      variant={planningMode === 'standard' ? 'default' : 'outline'}
                      size="sm"
                      onClick={() => setPlanningMode('standard')}
                      className="h-auto flex flex-col items-start justify-start gap-1 p-3"
                    >
                      <div className="flex items-center gap-1.5 w-full">
                        <Clock className={`w-3.5 h-3.5 flex-shrink-0 ${planningMode === 'standard' ? 'text-primary-foreground' : ''}`} />
                        <span className={`text-xs font-medium ${planningMode === 'standard' ? 'text-primary-foreground' : ''}`}>Standard</span>
                      </div>
                      <span className={`text-[10px] text-left leading-tight ${planningMode === 'standard' ? 'text-primary-foreground/90' : 'text-muted-foreground'}`}>
                        Daily tasks
                      </span>
                    </Button>
                    <Button
                      variant={planningMode === 'detailed' ? 'default' : 'outline'}
                      size="sm"
                      onClick={() => setPlanningMode('detailed')}
                      className="h-auto flex flex-col items-start justify-start gap-1 p-3"
                    >
                      <div className="flex items-center gap-1.5 w-full">
                        <Settings className={`w-3.5 h-3.5 flex-shrink-0 ${planningMode === 'detailed' ? 'text-primary-foreground' : ''}`} />
                        <span className={`text-xs font-medium ${planningMode === 'detailed' ? 'text-primary-foreground' : ''}`}>Detailed</span>
                      </div>
                      <span className={`text-[10px] text-left leading-tight ${planningMode === 'detailed' ? 'text-primary-foreground/90' : 'text-muted-foreground'}`}>
                        Hour-by-hour
                      </span>
                    </Button>
                  </div>
                </div>

                {/* Schedule Optimization Method */}
                <div className="pt-3 border-t">
                  <Label className="text-xs font-medium mb-2 flex items-center gap-1">
                    <Brain className="w-3.5 h-3.5" />
                    Schedule Optimization Method
                  </Label>
                  <div className="space-y-2">
                    <div className="flex items-start space-x-2 p-2 rounded-lg border hover:bg-accent/50">
                      <input
                        type="radio"
                        id="priority-single-piece-flow"
                        name="schedule-optimization-method"
                        value="single-piece-flow"
                        checked={scheduleOptimizationMethod === 'single-piece-flow'}
                        onChange={() => {
                          if (scheduleOptimizationMethod === 'single-piece-flow') return;
                          if (onApplyOptimization) {
                            onApplyOptimization('single-piece-flow');
                          } else {
                            setScheduleOptimizationMethod('single-piece-flow');
                          }
                        }}
                        className="h-4 w-4 mt-0.5"
                      />
                      <Label htmlFor="priority-single-piece-flow" className="text-xs font-normal cursor-pointer flex-1">
                        <span className="font-medium">Single-piece flow</span> - Fastest first room ready — you'll see progress right away.
                        <p className="text-[10px] text-muted-foreground mt-0.5">Complete all phases of a space before moving to the next space</p>
                        <p className="text-[9px] text-muted-foreground mt-1 font-medium">Delivers first finished room 60–80% faster</p>
                      </Label>
                    </div>
                    <div className="flex items-start space-x-2 p-2 rounded-lg border hover:bg-accent/50">
                      <input
                        type="radio"
                        id="priority-batch-flow"
                        name="schedule-optimization-method"
                        value="batch-flow"
                        checked={scheduleOptimizationMethod === 'batch-flow'}
                        onChange={() => {
                          if (scheduleOptimizationMethod === 'batch-flow') return;
                          if (onApplyOptimization) {
                            onApplyOptimization('batch-flow');
                          } else {
                            setScheduleOptimizationMethod('batch-flow');
                          }
                        }}
                        className="h-4 w-4 mt-0.5"
                      />
                      <Label htmlFor="priority-batch-flow" className="text-xs font-normal cursor-pointer flex-1">
                        <span className="font-medium">Batch flow</span> - Most efficient overall — but you won't see a finished room until the end.
                        <p className="text-[10px] text-muted-foreground mt-0.5">Complete each phase across all spaces before moving to the next phase</p>
                        <p className="text-[9px] text-muted-foreground mt-1 font-medium">Reduces total project duration by 15–25%</p>
                      </Label>
                    </div>
                  </div>
                  <p className="text-[9px] text-muted-foreground mt-2 italic">
                    The trade-off is between visible progress early (single-piece) and overall efficiency (batch).
                  </p>
                </div>
                
                {/* Quiet Hours Setting */}
                {setQuietHours && quietHours && (
                  <div className="pt-3 border-t">
                    <Label className="text-xs font-medium mb-2 flex items-center gap-1">
                      <Clock className="w-3.5 h-3.5" />
                      Quiet Hours (No Work)
                    </Label>
                    <div className="grid grid-cols-2 gap-3">
                      <div>
                        <Label className="text-[10px] text-muted-foreground">Start Time</Label>
                        <Input
                          type="time"
                          value={quietHours.start}
                          onChange={(e) => setQuietHours({ ...quietHours, start: e.target.value })}
                          className="mt-1 h-8 text-xs"
                        />
                      </div>
                      <div>
                        <Label className="text-[10px] text-muted-foreground">End Time</Label>
                        <Input
                          type="time"
                          value={quietHours.end}
                          onChange={(e) => setQuietHours({ ...quietHours, end: e.target.value })}
                          className="mt-1 h-8 text-xs"
                        />
                      </div>
                    </div>
                    <p className="text-[10px] text-muted-foreground mt-1.5">
                      No work will be scheduled during these hours (default: 9:00 PM - 7:00 AM)
                    </p>
                  </div>
                )}
                
                {/* Lunch Duration Setting */}
                {setLunchDuration && (
                  <div className="pt-3 border-t">
                    <Label className="text-xs font-medium mb-2 flex items-center gap-1">
                      <Clock className="w-3.5 h-3.5" />
                      Lunch Break Duration
                    </Label>
                    <Select
                      value={String(lunchDuration)}
                      onValueChange={(value) => setLunchDuration(Number(value))}
                    >
                      <SelectTrigger className="h-8 text-xs">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="15">15 minutes</SelectItem>
                        <SelectItem value="30">30 minutes</SelectItem>
                        <SelectItem value="45">45 minutes</SelectItem>
                        <SelectItem value="60">60 minutes</SelectItem>
                      </SelectContent>
                    </Select>
                    <p className="text-[10px] text-muted-foreground mt-1.5">
                      Lunch start time assumed in middle of day, typically 12:00pm. This reduces available work hours accordingly.
                    </p>
                  </div>
                )}
                
                {/* Team Members Section */}
                <div className="space-y-3 pt-3 border-t" data-team-members-section>
                  <div className="flex items-center justify-between">
                    <Label className="text-xs font-medium flex items-center gap-1.5">
                      <Users className="w-3.5 h-3.5" />
                      Team Members & Availability
                    </Label>
                    <Button onClick={addTeamMember} size="sm" variant="outline" className="h-7 text-xs">
                      <Plus className="w-3 h-3 mr-1" />
                      Add Member
                    </Button>
                  </div>
                  
                  <div className="space-y-2">
                    {teamMembers.map((member) => (
                      <div key={member.id} className="p-3 rounded-lg border bg-card">
                        <div className="flex items-center gap-2">
                          <Input 
                            placeholder="Name"
                            value={member.name}
                            onChange={(e) => updateTeamMember(member.id, { name: e.target.value })}
                            className="h-8 text-xs"
                          />
                          <Button 
                            variant="outline" 
                            size="sm"
                            onClick={() => openCalendar(member.id)}
                            className="h-8 text-xs px-3 whitespace-nowrap"
                          >
                            <Calendar className="w-3 h-3 mr-1" />
                            Set Availability
                          </Button>
                          {onOpenAvailabilityAi && (
                            <Button
                              type="button"
                              variant="ghost"
                              size="sm"
                              onClick={() => onOpenAvailabilityAi(member.id)}
                              className="h-8 text-xs px-2 whitespace-nowrap"
                            >
                              <Sparkles className="w-3 h-3 mr-1" />
                              Describe instead
                            </Button>
                          )}
                          {teamMembers.length > 1 && (
                            <Button 
                              variant="ghost" 
                              size="sm"
                              onClick={() => removeTeamMember(member.id)}
                              className="h-8 px-2"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </Button>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            </CardContent>
          </CollapsibleContent>
        </Collapsible>
      </Card>

      {/* Generate Schedule — always visible (not collapsible) */}
      <Card>
        <CardContent className="p-4 space-y-3">
          <div className="flex items-center gap-2">
            <h3 className="text-sm font-medium">Generate Schedule</h3>
            <button
              type="button"
              aria-label="Open scheduling algorithm explanation"
              className="inline-flex shrink-0 items-center justify-center rounded-full p-0.5 text-muted-foreground hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
              onClick={() => setSchedulingAlgorithmHelpOpen(true)}
            >
              <Info className="h-3.5 w-3.5" />
            </button>
          </div>
          <div className="space-y-3 pt-1">
            {!hasAvailabilitySelected ? (
              <button
                type="button"
                onClick={() => setOpenSection('availability')}
                className="flex w-full items-start gap-2 rounded-md border border-warning-soft/40 bg-warning-soft/10 px-3 py-2 text-left text-xs text-warning-soft hover:bg-warning-soft/15"
              >
                <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden />
                <span>
                  No availability windows yet - set in{' '}
                  <span className="underline underline-offset-2">availability tab</span>
                </span>
              </button>
            ) : null}

            <Button
              onClick={onGenerateSchedule}
              className={cn('h-9 w-full text-sm', PLANNING_TOOL_PRIMARY_CTA_CLASSNAME)}
              disabled={isComputing || teamMembers.length === 0 || !targetDate || !hasAvailabilitySelected}
              title={
                !hasAvailabilitySelected
                  ? 'Availability windows required before generating'
                  : undefined
              }
            >
              {isComputing ? (
                <>
                  <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" />
                  Computing...
                </>
              ) : !hasAvailabilitySelected ? (
                <>
                  <AlertCircle className="mr-1.5 h-3.5 w-3.5" />
                  Generate Schedule
                </>
              ) : (
                <>
                  <Zap className="mr-1.5 h-3.5 w-3.5" />
                  Generate Schedule
                </>
              )}
            </Button>
          </div>
        </CardContent>
      </Card>

      <Dialog open={schedulingAlgorithmHelpOpen} onOpenChange={setSchedulingAlgorithmHelpOpen}>
        <DialogContent
          aria-describedby={undefined}
          className="flex max-h-[min(85vh,calc(100dvh-2rem))] w-[min(100vw-1.5rem,42rem)] max-w-[calc(100vw-1.5rem)] flex-col gap-0 overflow-hidden p-0 sm:max-w-2xl"
        >
          <DialogHeader className="shrink-0 border-b px-6 py-4 text-left">
            <DialogTitle>Scheduling algorithm</DialogTitle>
          </DialogHeader>
          <div className="min-h-0 flex-1 overflow-y-auto px-6 py-4 text-sm">
            <div className="space-y-3 text-xs leading-relaxed text-muted-foreground">
              <p className="text-foreground">
                The scheduler uses your settings to create an optimized schedule:
              </p>
              <div>
                <p className="font-semibold text-foreground">Estimated times</p>
                <p className="mt-1">
                  Uses time estimates from your customized project workflow (only applicable phases that
                  you&apos;ve included). Each step&apos;s low/medium/high time estimates are selected based on
                  schedule tempo.
                </p>
              </div>
              <div>
                <p className="font-semibold text-foreground">Schedule tempo</p>
                <ul className="mt-1 list-inside list-disc space-y-1 pl-1">
                  <li>
                    <strong className="text-foreground">Fast-track:</strong> Low end of time estimates
                    (10th percentile) — best for skilled teams.
                  </li>
                  <li>
                    <strong className="text-foreground">Steady:</strong> Medium time estimates (50th
                    percentile) — balanced, not rushed.
                  </li>
                  <li>
                    <strong className="text-foreground">Extended:</strong> High end of time estimates (90th
                    percentile) — ideal for beginners or low-urgency projects.
                  </li>
                </ul>
              </div>
              <div>
                <p className="font-semibold text-foreground">Team member availability</p>
                <p className="mt-1">
                  Schedules tasks from each member&apos;s availability calendar. The algorithm matches tasks
                  to available slots, respecting working hours, blackout dates, and site constraints.
                </p>
              </div>
              <div>
                <p className="font-semibold text-foreground">Schedule optimization method</p>
                <ul className="mt-1 list-inside list-disc space-y-1 pl-1">
                  <li>
                    <strong className="text-foreground">Single-piece flow:</strong> Fastest first room ready
                    — visible progress early. Completes all phases of a space before moving to the next space.
                  </li>
                  <li>
                    <strong className="text-foreground">Batch flow:</strong> Most efficient overall — you
                    won&apos;t see a finished room until the end. Completes each phase across all spaces before
                    the next phase.
                  </li>
                </ul>
              </div>
              <div>
                <p className="font-semibold text-foreground">Planning detail level</p>
                <ul className="mt-1 list-inside list-disc space-y-1 pl-1">
                  <li>
                    <strong className="text-foreground">Quick:</strong> Phases and major milestones
                  </li>
                  <li>
                    <strong className="text-foreground">Standard:</strong> Daily tasks (recommended)
                  </li>
                  <li>
                    <strong className="text-foreground">Detailed:</strong> Hour-by-hour tasks per team member
                  </li>
                </ul>
              </div>
              <div>
                <p className="font-semibold text-foreground">Resource allocation</p>
                <p className="mt-1">
                  Allocates workers from step requirements (workers needed per step). Steps with zero workers
                  still use duration; workers can be assigned elsewhere.
                </p>
              </div>
            </div>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
};
