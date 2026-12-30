import { useState, useEffect, useRef } from 'react';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Progress } from '@/components/ui/progress';
import { Badge } from '@/components/ui/badge';
import { Checkbox } from '@/components/ui/checkbox';
import { ArrowLeft, ChevronLeft, ChevronRight, CheckCircle, Circle, Clock, Menu, Eye, EyeOff, HelpCircle, Calendar as CalendarIcon, BookOpen, Settings2, Sparkles, DollarSign, ClipboardCheck, ShoppingCart, MessageCircle, Crosshair, Video, AlertTriangle, Camera, Key, Settings, FileText, BarChart3, Palette } from 'lucide-react';
import { Sheet, SheetContent, SheetTrigger } from '@/components/ui/sheet';
import { ScrollArea } from '@/components/ui/scroll-area';
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from '@/components/ui/collapsible';
import { MultiContentRenderer } from '@/components/MultiContentRenderer';
import { useStepInstructions } from '@/hooks/useStepInstructions';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Label } from '@/components/ui/label';
import { AppearanceSettingsDialog } from './AppearanceSettingsDialog';
import type { GeneralProjectDecision } from '@/interfaces/Project';
import type { GeneralProjectChoicesMap } from '@/utils/generalProjectDecisions';
import { filterSectionRowsForMicroDecisions } from '@/utils/microDecisionVisibility';
import { responsiveTouchTargets } from '@/utils/responsive';
import {
  formatEstimatedFinishDate,
  formatGoalFinishDate,
  formatPlanStatus,
  goalFinishDateFromProjectRun,
} from '@/utils/estimatedFinishDate';
import { calendarDateKey, parseCalendarDate } from '@/utils/calendarDate';
import { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from '@/components/ui/accordion';
import { isStepCompleted } from '@/utils/projectUtils';
import { isOutputInQualityScope } from '@/utils/qualityControlSettings';
import type { Output } from '@/interfaces/Project';
import {
  StepMustGetRightCallout,
  StepRiskPriorityBadge,
} from '@/components/StepRiskPriorityBadge';
import type { StepRiskSummary } from '@/hooks/useRunStepRisk';
import { StepQualityCheckpointBanner } from '@/components/StepQualityCheckpointBanner';
import { ProjectCloseComparison } from '@/components/ProjectCloseComparison';
import type { ProjectRun } from '@/interfaces/ProjectRun';

interface MobileWorkflowViewProps {
  projectName: string;
  /** When set, step instructions load from project_run_step_instructions (immutable run snapshot). */
  projectRunId?: string | null;
  /** Applied risk for the step on screen, from the run's risk list. */
  currentStepRisk?: StepRiskSummary;
  currentStep: any;
  currentStepIndex: number;
  totalSteps: number;
  progress: number;
  completedSteps: Set<string>;
  onBack: () => void;
  onNext: () => void;
  onPrevious: () => void;
  onStepComplete: (stepId: string) => void;
  onNavigateToStep: (stepIndex: number) => void;
  allSteps: any[];
  checkedMaterials: Record<string, Set<string>>;
  checkedTools: Record<string, Set<string>>;
  onToggleMaterial: (stepId: string, materialId: string) => void;
  onToggleTool: (stepId: string, toolId: string) => void;
  onToolInstructions?: (toolId: string, toolName: string) => void;
  instructionLevel?: 'beginner' | 'intermediate' | 'advanced';
  onInstructionLevelChange?: (level: 'beginner' | 'intermediate' | 'advanced') => void;
  /** When set with shouldApply and loaded, instruction sections and fallback multi-content respect micro decisions (same as desktop UserView). */
  microDecisions?: {
    loading: boolean;
    shouldApply: boolean;
    choices: GeneralProjectChoicesMap;
    catalog: GeneralProjectDecision[];
  };
  onShowVideosClick?: () => void;
  onSomethingWrong?: () => void;
  onAskAi?: () => void;
  onPhotosClick?: () => void;
  checkedOutputs?: Record<string, Set<string>>;
  onToggleOutput?: (stepId: string, outputId: string) => void;
  requireAllOutputs?: boolean;
  requirePhotosPerStep?: boolean;
  stepPhotoCount?: number;
  onUploadPhoto?: () => void;
  canCompleteStep?: boolean;
  /** Set on steps measured by amount done, which finish when every room reaches 100%. */
  onReportProgress?: () => void;
  /** Required gate on the current step was skipped (success guarantee coverage already ended). */
  gateBypassed?: boolean;
  /** Offered only on guarantee-covered runs; skipping a gate ends coverage. */
  onSkipGate?: () => void;
  onKeysToSuccessClick?: () => void;
  onUnplannedWorkClick?: () => void;
  onNotesClick?: () => void;
  onProgressViewsClick?: () => void;
  onProjectNameClick?: () => void;
  onExpertHelpClick?: () => void;
  estimatedFinishDate?: Date | null;
  isKickoffComplete?: boolean;
  projectRun?: ProjectRun | null;
  stageProgressLabel?: string | null;
}

export function MobileWorkflowView({
  projectName,
  projectRunId,
  currentStepRisk,
  currentStep,
  currentStepIndex,
  totalSteps,
  progress,
  completedSteps,
  onBack,
  onNext,
  onPrevious,
  onStepComplete,
  onNavigateToStep,
  allSteps,
  checkedMaterials,
  checkedTools,
  onToggleMaterial,
  onToggleTool,
  onToolInstructions,
  instructionLevel = 'intermediate',
  onInstructionLevelChange,
  microDecisions,
  onShowVideosClick,
  onSomethingWrong,
  onAskAi,
  onPhotosClick,
  checkedOutputs = {},
  onToggleOutput,
  requireAllOutputs = true,
  requirePhotosPerStep = false,
  stepPhotoCount = 0,
  onUploadPhoto,
  canCompleteStep = true,
  onReportProgress,
  gateBypassed = false,
  onSkipGate,
  onKeysToSuccessClick,
  onUnplannedWorkClick,
  onNotesClick,
  onProgressViewsClick,
  onProjectNameClick,
  onExpertHelpClick,
  estimatedFinishDate = null,
  isKickoffComplete = false,
  projectRun = null,
  stageProgressLabel = null,
}: MobileWorkflowViewProps) {
  const [showMaterials, setShowMaterials] = useState(true);
  const [showTools, setShowTools] = useState(true);
  const [isStepListOpen, setIsStepListOpen] = useState(false);
  const [isAppearanceOpen, setIsAppearanceOpen] = useState(false);
  const [expandedSections, setExpandedSections] = useState<Set<string>>(new Set(['options', 'materials', 'tools', 'project-tools']));
  const stepRef = useRef<HTMLDivElement>(null);
  const goalFinishDate = goalFinishDateFromProjectRun(projectRun);
  const goalFinishLabel = formatGoalFinishDate(goalFinishDate);
  const latestAcceptableLabel = projectRun?.latest_acceptable_date
    ? formatGoalFinishDate(parseCalendarDate(projectRun.latest_acceptable_date))
    : null;
  const planStatus = formatPlanStatus(estimatedFinishDate, goalFinishDate);
  const planFinishIsLate =
    estimatedFinishDate != null &&
    goalFinishDate != null &&
    calendarDateKey(estimatedFinishDate) > calendarDateKey(goalFinishDate);

  // What is open when a step first appears follows its priority: a step that has to be right
  // the first time opens with its detail in front of the user, a covered step stays compact.
  useEffect(() => {
    if (!currentStep?.id) return;
    setExpandedSections(
      currentStepRisk?.worstActionPriority === 'L'
        ? new Set<string>()
        : new Set(['options', 'materials', 'tools', 'project-tools'])
    );
  }, [currentStep?.id, currentStepRisk?.worstActionPriority]);

  // Fetch instructions based on level
  const { instruction, loading: instructionLoading } = useStepInstructions(
    currentStep?.id || '',
    instructionLevel,
    projectRunId
  );

  // Auto-scroll to top when step changes
  useEffect(() => {
    if (stepRef.current) {
      stepRef.current.scrollTo({ top: 0, behavior: 'smooth' });
    }
  }, [currentStepIndex]);

  const stepDone =
    !!currentStep && isStepCompleted(completedSteps, currentStep.id, currentStep.spaceId);
  const canMoveNext = currentStepIndex < totalSteps - 1;
  const canMovePrevious = currentStepIndex > 0;

  const stepOutputs = currentStep?.outputs || [];
  const checkedForStep = checkedOutputs[currentStep?.id] || new Set<string>();
  const requiredOutputs = stepOutputs.filter((o: Output) =>
    isOutputInQualityScope(o, requireAllOutputs)
  );
  const outputsComplete =
    requiredOutputs.length === 0 ||
    requiredOutputs.every((o: { id: string }) => checkedForStep.has(o.id));
  const photosComplete = !requirePhotosPerStep || stepPhotoCount >= 1;
  const qcBlocksComplete =
    !stepDone && !gateBypassed && (!outputsComplete || !photosComplete);

  const handleStepToggle = () => {
    if (!currentStep?.id || stepDone) return;
    if (qcBlocksComplete || !canCompleteStep) {
      return;
    }
    if (onReportProgress) {
      onReportProgress();
      return;
    }
    onStepComplete(currentStep.id);
  };

  const toggleSection = (section: string) => {
    const newExpanded = new Set(expandedSections);
    if (newExpanded.has(section)) {
      newExpanded.delete(section);
    } else {
      newExpanded.add(section);
    }
    setExpandedSections(newExpanded);
  };

  const stepApps = (() => {
    let apps = currentStep?.apps || [];
    if (typeof apps === 'string') {
      try {
        apps = JSON.parse(apps);
      } catch {
        apps = [];
      }
    }
    return Array.isArray(apps) ? apps.filter((app: any) => app && (app.appName || app.id)) : [];
  })();

  const launchActionKey = (actionKey: string) => {
    window.dispatchEvent(new CustomEvent('open-app', { detail: { actionKey } }));
  };

  const microOn =
    Boolean(projectRunId) &&
    Boolean(microDecisions) &&
    !microDecisions!.loading &&
    microDecisions!.shouldApply;

  if (!currentStep) {
    return (
      <div className="flex items-center justify-center h-full">
        <p className="text-muted-foreground">No step selected</p>
      </div>
    );
  }

  return (
    <div className="flex flex-col h-full bg-background">
      {/* Header */}
      <div className="flex-shrink-0 bg-card/95 backdrop-blur-sm border-b border-border sticky top-0 z-40">
        <div className="flex items-center justify-between gap-2 px-2 py-2 sm:px-3 sm:py-3">
          <Button
            variant="ghost"
            size="sm"
            onClick={onBack}
            aria-label="Back"
            className={`flex-shrink-0 p-0 ${responsiveTouchTargets.icon}`}
          >
            <ArrowLeft className="h-4 w-4" />
          </Button>
          
          <div className="min-w-0 flex-1 px-1">
            <div className="flex items-center justify-center">
              {onProjectNameClick ? (
                <button
                  type="button"
                  onClick={onProjectNameClick}
                  className="max-w-[11rem] truncate text-center text-sm font-semibold text-primary underline-offset-2 hover:underline sm:max-w-none sm:text-base"
                >
                  {projectName}
                </button>
              ) : (
                <h1 className="max-w-[11rem] truncate text-center text-sm font-semibold text-card-foreground sm:max-w-none sm:text-base">
                  {projectName}
                </h1>
              )}
            </div>
            <p className="mt-0.5 text-center text-[10px] text-muted-foreground sm:text-xs">
              Step {currentStepIndex + 1} of {totalSteps}
            </p>
          </div>
          
          <Sheet open={isStepListOpen} onOpenChange={setIsStepListOpen}>
            <SheetTrigger asChild>
              <Button
                variant="ghost"
                size="sm"
                aria-label="All steps"
                className={`flex-shrink-0 p-0 ${responsiveTouchTargets.icon}`}
              >
                <Menu className="h-4 w-4" />
              </Button>
            </SheetTrigger>
            <SheetContent side="right" className="w-[85vw] sm:w-80 p-0">
              <StepsList 
                allSteps={allSteps}
                currentStepIndex={currentStepIndex}
                completedSteps={completedSteps}
                onNavigateToStep={(index) => {
                  onNavigateToStep(index);
                  setIsStepListOpen(false);
                }}
              />
            </SheetContent>
          </Sheet>
        </div>
        
        {/* Progress Bar */}
        <div className="px-2 pb-2 sm:px-3 sm:pb-3">
          <div className="mb-1 flex items-center justify-between text-[10px] text-muted-foreground sm:text-xs">
            <span>Progress</span>
            <span>{Math.round(progress)}%</span>
          </div>
          <Progress value={progress} className="h-1.5 sm:h-2" />
        </div>
      </div>

      {/* Content */}
      <div ref={stepRef} className="flex-1 overflow-y-auto">
        <div className="p-3 sm:p-4 space-y-4 sm:space-y-6 pb-4">
          {/* Step Content */}
          <Card 
            key={instructionLevel}
            className="gradient-card"
          >
            <CardHeader className="pb-2 sm:pb-3 p-3 sm:p-4 md:p-6">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-1.5 sm:gap-2 min-w-0 flex-1">
                  {stepDone ? (
                    <CheckCircle className="h-4 w-4 sm:h-5 sm:w-5 text-success flex-shrink-0" />
                  ) : (
                    <Circle className="h-4 w-4 sm:h-5 sm:w-5 text-muted-foreground flex-shrink-0" />
                  )}
                  <Badge variant="outline" className="text-[10px] sm:text-xs truncate">
                    {currentStep.phaseName}
                  </Badge>
                  <StepRiskPriorityBadge summary={currentStepRisk} />
                </div>
                <Button
                  variant={stepDone ? "outline" : "default"}
                  size="sm"
                  onClick={handleStepToggle}
                  disabled={stepDone || qcBlocksComplete}
                  className="text-[10px] sm:text-xs min-h-11 h-11 sm:min-h-8 sm:h-8 px-2 sm:px-3 flex-shrink-0"
                  title={
                    qcBlocksComplete
                      ? 'Complete checklist / photo requirements first'
                      : undefined
                  }
                >
                  {stepDone ? 'Completed' : onReportProgress ? 'Report Progress' : 'Complete'}
                </Button>
              </div>
              <CardTitle className="text-base sm:text-lg leading-tight mt-2">
                {currentStep.step}
              </CardTitle>
              {stageProgressLabel ? (
                <p className="mt-1 text-[10px] text-muted-foreground sm:text-xs">
                  {stageProgressLabel}
                </p>
              ) : null}
              {currentStepIndex !== totalSteps - 1 ? (
                <div className="mt-3">
                  <StepQualityCheckpointBanner
                    step={currentStep}
                    projectRunId={projectRunId}
                    runGoalRaw={projectRun?.initial_quality_goal}
                    spaceId={currentStep?.spaceId}
                  />
                </div>
              ) : null}
              {currentStepIndex === totalSteps - 1 && projectRun ? (
                <div className="mt-3">
                  <ProjectCloseComparison projectRun={projectRun} />
                </div>
              ) : null}
              {(onSomethingWrong || onAskAi || onPhotosClick) && (
                <div className="flex flex-wrap gap-2 mt-3">
                  {onSomethingWrong ? (
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      className="text-[10px] sm:text-xs min-h-11 h-11 sm:min-h-8 sm:h-8"
                      onClick={onSomethingWrong}
                    >
                      <AlertTriangle className="h-3.5 w-3.5 mr-1" />
                      Something Wrong?
                    </Button>
                  ) : null}
                  {onAskAi ? (
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      className="text-[10px] sm:text-xs min-h-11 h-11 sm:min-h-8 sm:h-8"
                      onClick={onAskAi}
                    >
                      <Sparkles className="h-3.5 w-3.5 mr-1" />
                      Ask AI
                    </Button>
                  ) : null}
                  {onPhotosClick ? (
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      className="text-[10px] sm:text-xs min-h-11 h-11 sm:min-h-8 sm:h-8"
                      onClick={onPhotosClick}
                    >
                      <Camera className="h-3.5 w-3.5 mr-1" />
                      Photos
                    </Button>
                  ) : null}
                </div>
              )}
              {stepOutputs.length > 0 && onToggleOutput ? (
                <div className="mt-3 space-y-2 rounded-lg border bg-muted/30 p-2">
                  <p className="text-xs font-semibold text-foreground">Step checklist</p>
                  {stepOutputs.map((output: Output) => {
                    const required = isOutputInQualityScope(output, requireAllOutputs);
                    return (
                      <label
                        key={output.id}
                        className="flex items-start gap-2 text-xs"
                      >
                        <Checkbox
                          checked={checkedForStep.has(output.id)}
                          onCheckedChange={() => onToggleOutput(currentStep.id, output.id)}
                          className="mt-0.5"
                        />
                        <span>
                          <span className="font-medium">{output.name}</span>
                          {!required ? (
                            <Badge variant="secondary" className="ml-1 text-[9px]">
                              Optional
                            </Badge>
                          ) : null}
                          {output.description ? (
                            <span className="block text-muted-foreground">{output.description}</span>
                          ) : null}
                        </span>
                      </label>
                    );
                  })}
                  {requirePhotosPerStep ? (
                    <div className="flex items-center justify-between gap-2 pt-1">
                      <p className="text-[10px] text-warning-soft">
                        Photo required ({stepPhotoCount}/1)
                      </p>
                      {onUploadPhoto ? (
                        <Button type="button" size="sm" variant="outline" className="h-7 text-[10px]" onClick={onUploadPhoto}>
                          <Camera className="h-3 w-3 mr-1" />
                          Add photo
                        </Button>
                      ) : null}
                    </div>
                  ) : null}
                  {qcBlocksComplete ? (
                    <p className="text-[10px] text-muted-foreground">
                      Complete required checklist items{requirePhotosPerStep ? ' and photo' : ''} before marking the step done.
                    </p>
                  ) : null}
                  {qcBlocksComplete && onSkipGate ? (
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      className="h-8 text-[10px] text-warning-soft border-warning-soft/50"
                      onClick={onSkipGate}
                    >
                      Skip gate (ends guarantee)
                    </Button>
                  ) : null}
                </div>
              ) : null}
            </CardHeader>
            <CardContent className="space-y-3 sm:space-y-4 p-3 sm:p-4 md:p-6 pt-0 sm:pt-0">
              <div className="space-y-4">
                  {/* Render instruction content based on level if available */}
                  {instructionLoading ? (
                    <div className="flex items-center justify-center py-8">
                      <div className="text-muted-foreground text-sm">Loading {instructionLevel === 'beginner' ? 'Beginner' : instructionLevel === 'advanced' ? 'Advanced' : 'Intermediate'} content...</div>
                    </div>
                  ) : instruction ? (
                    <div className="space-y-4 text-sm">
                      {instruction.content.text && (
                        <div className="whitespace-pre-wrap leading-relaxed">
                          {instruction.content.text}
                        </div>
                      )}
                      
                      {instruction.content.sections && (() => {
                        const base = [...instruction.content.sections] as any[];
                        const filtered = microOn
                          ? filterSectionRowsForMicroDecisions(
                              base as any,
                              true,
                              microDecisions!.choices,
                              microDecisions!.catalog
                            )
                          : base;
                        return [...filtered]
                        .sort((a: any, b: any) => {
                          // Sort warnings to top, then tips, then standard
                          const rank = (type?: string) => (type === 'warning' ? 0 : type === 'tip' ? 1 : 2);
                          return rank(a.type) - rank(b.type);
                        })
                        .map((section: any, idx) => (
                        <div
                          key={idx}
                          className={`p-3 rounded-lg border text-xs ${
                            section.type === 'warning'
                              ? 'bg-warning-soft/10 border-warning-soft/40'
                              : section.type === 'tip'
                              ? 'bg-info/10 border-info/40'
                              : 'bg-muted'
                          }`}
                        >
                          <h4 className="font-semibold mb-1">{section.title}</h4>
                          <div className="whitespace-pre-wrap">{section.content}</div>
                        </div>
                      ))
                      })()}

                      {instruction.content.photos && instruction.content.photos.map((photo, idx) => (
                        <div key={idx}>
                          <img src={photo.url} alt={photo.alt} className="w-full rounded-lg" />
                          {photo.caption && <p className="text-xs text-muted-foreground italic mt-1">{photo.caption}</p>}
                        </div>
                      ))}

                      {instruction.content.links && instruction.content.links.length > 0 && (
                        <div className="space-y-2">
                          <h4 className="font-semibold text-xs">Resources</h4>
                          {instruction.content.links.map((link, idx) => (
                            <a
                              key={idx}
                              href={link.url}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="block p-2 bg-muted rounded text-xs"
                            >
                              {link.title}
                            </a>
                          ))}
                        </div>
                      )}
                    </div>
                  ) : (
                    <>
                      {/* Fallback to original content */}
                      {currentStep.contentSections && Array.isArray(currentStep.contentSections) && currentStep.contentSections.length > 0 ? (
                        <MultiContentRenderer
                          sections={
                            microOn
                              ? filterSectionRowsForMicroDecisions(
                                  currentStep.contentSections,
                                  true,
                                  microDecisions!.choices,
                                  microDecisions!.catalog
                                )
                              : currentStep.contentSections
                          }
                        />
                      ) : currentStep.content && Array.isArray(currentStep.content) && currentStep.content.length > 0 ? (
                        <MultiContentRenderer
                          sections={
                            microOn
                              ? filterSectionRowsForMicroDecisions(
                                  currentStep.content,
                                  true,
                                  microDecisions!.choices,
                                  microDecisions!.catalog
                                )
                              : currentStep.content
                          }
                        />
                      ) : currentStep.description && (
                        <p className="text-muted-foreground text-sm leading-relaxed">
                          {currentStep.description}
                        </p>
                      )}
                      
                      {currentStep.instructions && (
                        <div className="space-y-2">
                          <h4 className="font-medium text-sm">Instructions</h4>
                          <div className="text-sm leading-relaxed space-y-2">
                            {currentStep.instructions.split('\n').map((line: string, index: number) => (
                              <p key={index}>{line}</p>
                            ))}
                          </div>
                        </div>
                      )}
                    </>
                  )}

                  <StepMustGetRightCallout summary={currentStepRisk} />

                  {/* Special action buttons for specific steps */}
                  {((currentStep.step?.toLowerCase().includes('project') && (currentStep.step?.toLowerCase().includes('plan') || currentStep.step?.toLowerCase().includes('scope'))) ||
                    currentStep.step?.toLowerCase().includes('scheduling')) && (
                    <div className="flex flex-col gap-3 pt-4">
                      {/* Scope button for Project Planning and Scope steps */}
                      {(currentStep.step?.toLowerCase().includes('project') && (currentStep.step?.toLowerCase().includes('plan') || currentStep.step?.toLowerCase().includes('scope'))) && (
                        <Button 
                          onClick={() => {
                            window.dispatchEvent(new CustomEvent('openProjectCustomizer'));
                          }}
                          variant="outline"
                          className="flex items-center gap-2"
                          size="sm"
                        >
                          <HelpCircle className="w-4 h-4" />
                          Scope
                        </Button>
                      )}

                      {/* Schedule button for scheduling step */}
                      {currentStep.step?.toLowerCase().includes('scheduling') && (
                        <Button 
                          onClick={() => {
                            window.dispatchEvent(new CustomEvent('openProjectScheduler'));
                          }}
                          variant="outline"
                          className="flex items-center gap-2"
                          size="sm"
                        >
                          <CalendarIcon className="w-4 h-4" />
                          Schedule
                        </Button>
                      )}
                    </div>
                  )}
                </div>
            </CardContent>
          </Card>

          <Collapsible
            open={expandedSections.has('options')}
            onOpenChange={() => toggleSection('options')}
          >
            <Card className="gradient-card">
              <CollapsibleTrigger asChild>
                <CardHeader className="cursor-pointer p-3 pb-2 transition-fast hover:bg-muted/5 sm:p-4 sm:pb-3">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <Settings2 className="h-4 w-4 text-muted-foreground" />
                      <CardTitle className="text-sm sm:text-base">View options</CardTitle>
                    </div>
                    <div className="flex items-center gap-2">
                      <Badge variant="outline" className="text-[10px] sm:text-xs">
                        {instructionLevel}
                      </Badge>
                    </div>
                  </div>
                </CardHeader>
              </CollapsibleTrigger>
              <CollapsibleContent>
                <CardContent className="space-y-4 pt-0 p-3 sm:p-4">
                  {onInstructionLevelChange && (
                    <div className="space-y-2">
                      <Label className="text-xs font-medium">Instruction detail</Label>
                      <Select value={instructionLevel} onValueChange={onInstructionLevelChange}>
                        <SelectTrigger className="h-9 text-xs" aria-label="Instruction detail">
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="beginner" className="text-xs">Beginner: Extra guidance</SelectItem>
                          <SelectItem value="intermediate" className="text-xs">Intermediate: Short step-by-step</SelectItem>
                          <SelectItem value="advanced" className="text-xs">Advanced: Key points only</SelectItem>
                        </SelectContent>
                      </Select>
                    </div>
                  )}
                  <div className="space-y-2">
                    <Label className="text-xs font-medium">Appearance</Label>
                    <Button
                      variant="outline"
                      size="sm"
                      className="h-9 w-full justify-start gap-2 text-xs"
                      onClick={() => setIsAppearanceOpen(true)}
                    >
                      <Palette className="h-4 w-4" />
                      Theme and accent color
                    </Button>
                  </div>
                </CardContent>
              </CollapsibleContent>
            </Card>
          </Collapsible>

          <Collapsible
            open={expandedSections.has('project-tools')}
            onOpenChange={() => toggleSection('project-tools')}
          >
            <Card className="gradient-card">
              <CollapsibleTrigger asChild>
                <CardHeader className="cursor-pointer p-3 pb-2 transition-fast hover:bg-muted/5 sm:p-4 sm:pb-3">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <Sparkles className="h-4 w-4 text-primary" />
                      <CardTitle className="text-sm sm:text-base">Project tools</CardTitle>
                    </div>
                    <Badge variant="secondary" className="text-[10px] sm:text-xs">Mobile</Badge>
                  </div>
                </CardHeader>
              </CollapsibleTrigger>
              <CollapsibleContent>
                <CardContent className="space-y-3 pt-0 p-3 sm:p-4">
                  {estimatedFinishDate || goalFinishLabel || latestAcceptableLabel ? (
                    <div className="space-y-1">
                      {estimatedFinishDate ? (
                        <p className="text-xs text-muted-foreground">
                          Est. finish:{' '}
                          <span className="font-medium text-foreground">
                            {formatEstimatedFinishDate(estimatedFinishDate)}
                          </span>
                          {planStatus ? (
                            <>
                              {' | '}
                              <span
                                className={
                                  planFinishIsLate
                                    ? 'font-medium text-warning-soft'
                                    : 'font-medium text-foreground'
                                }
                              >
                                {planStatus}
                              </span>
                            </>
                          ) : null}
                        </p>
                      ) : null}
                      {goalFinishLabel || latestAcceptableLabel ? (
                        <Accordion type="single" collapsible>
                          <AccordionItem value="plan-dates" className="border-none">
                            <AccordionTrigger className="py-1 px-0 text-[10px] font-medium text-muted-foreground hover:no-underline">
                              Goal and latest
                            </AccordionTrigger>
                            <AccordionContent className="space-y-1 pb-1 pt-0">
                              {goalFinishLabel ? (
                                <div className="flex items-center justify-between text-xs">
                                  <span className="text-muted-foreground">Goal finish</span>
                                  <span className="font-medium text-foreground">{goalFinishLabel}</span>
                                </div>
                              ) : null}
                              {latestAcceptableLabel ? (
                                <div className="flex items-center justify-between text-xs">
                                  <span className="text-muted-foreground">Latest acceptable</span>
                                  <span className="font-medium text-foreground">{latestAcceptableLabel}</span>
                                </div>
                              ) : null}
                            </AccordionContent>
                          </AccordionItem>
                        </Accordion>
                      ) : null}
                    </div>
                  ) : null}
                  <div className="grid grid-cols-2 gap-2">
                    {onShowVideosClick ? (
                      <Button
                        type="button"
                        variant="default"
                        size="sm"
                        className="col-span-2 w-full justify-center gap-2 min-h-11 h-11 text-xs font-medium"
                        onClick={onShowVideosClick}
                      >
                        <Video className="h-4 w-4 shrink-0" />
                        Guide Videos
                      </Button>
                    ) : null}
                    <Button variant="outline" size="sm" className="justify-start min-h-11 h-11 text-xs" onClick={() => window.dispatchEvent(new CustomEvent('openProjectScheduler'))}>
                      <CalendarIcon className="mr-2 h-4 w-4" />
                      Schedule
                    </Button>
                    <Button variant="outline" size="sm" className="justify-start min-h-11 h-11 text-xs" onClick={() => launchActionKey('shopping-checklist')}>
                      <ShoppingCart className="mr-2 h-4 w-4" />
                      Shopping
                    </Button>
                    <Button variant="outline" size="sm" className="justify-start min-h-11 h-11 text-xs" onClick={() => launchActionKey('risk-management')}>
                      <Crosshair className="mr-2 h-4 w-4" />
                      Risk Radar
                    </Button>
                    <Button variant="outline" size="sm" className="justify-start min-h-11 h-11 text-xs" onClick={() => launchActionKey('quality-check')}>
                      <ClipboardCheck className="mr-2 h-4 w-4" />
                      Quality
                    </Button>
                    <Button variant="outline" size="sm" className="justify-start min-h-11 h-11 text-xs" onClick={() => launchActionKey('project-budgeting')}>
                      <DollarSign className="mr-2 h-4 w-4" />
                      Budget
                    </Button>
                    <Button variant="outline" size="sm" className="justify-start min-h-11 h-11 text-xs" onClick={() => launchActionKey('communication-plan')}>
                      <MessageCircle className="mr-2 h-4 w-4" />
                      Comms
                    </Button>
                    {onKeysToSuccessClick ? (
                      <Button variant="outline" size="sm" className="justify-start min-h-11 h-11 text-xs" onClick={onKeysToSuccessClick}>
                        <Key className="mr-2 h-4 w-4" />
                        Priorities
                      </Button>
                    ) : null}
                    {onUnplannedWorkClick && isKickoffComplete ? (
                      <Button variant="outline" size="sm" className="justify-start min-h-11 h-11 text-xs" onClick={onUnplannedWorkClick}>
                        <Settings className="mr-2 h-4 w-4" />
                        Course Correct
                      </Button>
                    ) : null}
                    {onNotesClick ? (
                      <Button variant="outline" size="sm" className="justify-start min-h-11 h-11 text-xs" onClick={onNotesClick}>
                        <FileText className="mr-2 h-4 w-4" />
                        Notes
                      </Button>
                    ) : null}
                    {onProgressViewsClick ? (
                      <Button variant="outline" size="sm" className="justify-start min-h-11 h-11 text-xs" onClick={onProgressViewsClick}>
                        <BarChart3 className="mr-2 h-4 w-4" />
                        Progress
                      </Button>
                    ) : null}
                    {onExpertHelpClick ? (
                      <Button variant="outline" size="sm" className="justify-start min-h-11 h-11 text-xs" onClick={onExpertHelpClick}>
                        <MessageCircle className="mr-2 h-4 w-4" />
                        Experts
                      </Button>
                    ) : null}
                  </div>
                  {stepApps.length > 0 && (
                    <div className="space-y-2 border-t pt-3">
                      <Label className="text-xs font-medium">Apps for this step</Label>
                      <div className="grid grid-cols-1 gap-2">
                        {stepApps.map((app: any, index: number) => {
                          const actionKey = typeof app.actionKey === 'string' && app.actionKey.trim() !== ''
                            ? app.actionKey
                            : typeof app.id === 'string'
                              ? app.id.replace(/^app-/, '')
                              : '';
                          return (
                            <Button
                              key={`${app.id || app.appName}-${index}`}
                              variant="secondary"
                              size="sm"
                              className="justify-start min-h-11 h-11 text-xs"
                              onClick={() => {
                                if (actionKey) launchActionKey(actionKey);
                              }}
                              disabled={!actionKey}
                            >
                              <Sparkles className="mr-2 h-4 w-4" />
                              {app.appName || actionKey || 'Open app'}
                            </Button>
                          );
                        })}
                      </div>
                    </div>
                  )}
                </CardContent>
              </CollapsibleContent>
            </Card>
          </Collapsible>

          {/* Materials - Hide for ordering steps */}
          {currentStep.materials && currentStep.materials.length > 0 && 
            !(currentStep.step === 'Tool & Material Ordering' || 
              currentStep.phaseName === 'Ordering' || 
              currentStep.id === 'ordering-step-1') && (
            <Collapsible
              open={expandedSections.has('materials')}
              onOpenChange={() => toggleSection('materials')}
            >
              <Card className="gradient-card">
                <CollapsibleTrigger asChild>
                  <CardHeader className="cursor-pointer hover:bg-muted/5 transition-fast pb-2 sm:pb-3 p-3 sm:p-4">
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-1.5 sm:gap-2 min-w-0">
                        <CardTitle className="text-sm sm:text-base">Materials</CardTitle>
                        <Badge variant="secondary" className="text-[10px] sm:text-xs flex-shrink-0">
                          {currentStep.materials.length}
                        </Badge>
                      </div>
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={(e) => {
                          e.stopPropagation();
                          setShowMaterials(!showMaterials);
                        }}
                        className="p-1 h-7 w-7 sm:h-8 sm:w-8 flex-shrink-0"
                      >
                        {showMaterials ? <EyeOff className="h-3.5 w-3.5 sm:h-4 sm:w-4" /> : <Eye className="h-3.5 w-3.5 sm:h-4 sm:w-4" />}
                      </Button>
                    </div>
                  </CardHeader>
                </CollapsibleTrigger>
                {showMaterials && (
                  <CollapsibleContent>
                    <CardContent className="space-y-2 sm:space-y-3 pt-0 p-3 sm:p-4">
                      {currentStep.materials.map((material: any) => {
                        const isChecked = checkedMaterials[currentStep.id]?.has(material.id) || false;
                        return (
                          <div key={material.id} className="flex items-start gap-2 sm:gap-3 p-2 sm:p-3 bg-background/50 rounded-lg">
                            <Checkbox
                              checked={isChecked}
                              onCheckedChange={() => onToggleMaterial(currentStep.id, material.id)}
                              className="mt-0.5 flex-shrink-0"
                            />
                            <div className="flex-1 min-w-0">
                              <p className={`font-medium text-xs sm:text-sm break-words ${isChecked ? 'line-through text-muted-foreground' : 'text-card-foreground'}`}>
                                {material.name}
                              </p>
                              {material.description && (
                                <p className="text-[10px] sm:text-xs text-muted-foreground mt-0.5 sm:mt-1 break-words">
                                  {material.description}
                                </p>
                              )}
              {material.alternates && material.alternates.length > 0 && (
                <Badge variant="outline" className="text-[10px] sm:text-xs mt-1">+{material.alternates.length} alternatives</Badge>
              )}
                            </div>
                          </div>
                        );
                      })}
                    </CardContent>
                  </CollapsibleContent>
                )}
              </Card>
            </Collapsible>
          )}

          {/* Tools - Hide for ordering steps */}
          {currentStep.tools && currentStep.tools.length > 0 && 
            !(currentStep.step === 'Tool & Material Ordering' || 
              currentStep.phaseName === 'Ordering' || 
              currentStep.id === 'ordering-step-1') && (
            <Collapsible
              open={expandedSections.has('tools')}
              onOpenChange={() => toggleSection('tools')}
            >
              <Card className="gradient-card">
                <CollapsibleTrigger asChild>
                  <CardHeader className="cursor-pointer hover:bg-muted/5 transition-fast pb-2 sm:pb-3 p-3 sm:p-4">
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-1.5 sm:gap-2 min-w-0">
                        <CardTitle className="text-sm sm:text-base">Tools</CardTitle>
                        <Badge variant="secondary" className="text-[10px] sm:text-xs flex-shrink-0">
                          {currentStep.tools.length}
                        </Badge>
                      </div>
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={(e) => {
                          e.stopPropagation();
                          setShowTools(!showTools);
                        }}
                        className="p-1 h-7 w-7 sm:h-8 sm:w-8 flex-shrink-0"
                      >
                        {showTools ? <EyeOff className="h-3.5 w-3.5 sm:h-4 sm:w-4" /> : <Eye className="h-3.5 w-3.5 sm:h-4 sm:w-4" />}
                      </Button>
                    </div>
                  </CardHeader>
                </CollapsibleTrigger>
                {showTools && (
                  <CollapsibleContent>
                    <CardContent className="space-y-2 sm:space-y-3 pt-0 p-3 sm:p-4">
                      {currentStep.tools.map((tool: any) => {
                        const isChecked = checkedTools[currentStep.id]?.has(tool.id) || false;
                        return (
                          <div key={tool.id} className="flex items-start gap-2 sm:gap-3 p-2 sm:p-3 bg-background/50 rounded-lg">
                            <Checkbox
                              checked={isChecked}
                              onCheckedChange={() => onToggleTool(currentStep.id, tool.id)}
                              className="mt-0.5 flex-shrink-0"
                            />
                            <div className="flex-1 min-w-0">
                              <div className="flex items-center gap-2">
                                <p className={`font-medium text-xs sm:text-sm break-words flex-1 min-w-0 ${isChecked ? 'line-through text-muted-foreground' : 'text-card-foreground'}`}>
                                  {tool.name}
                                </p>
                                {onToolInstructions && (
                                  <Button
                                    type="button"
                                    variant="ghost"
                                    size="sm"
                                    className="h-7 w-7 p-0 shrink-0"
                                    title="View instructions"
                                    onClick={() => onToolInstructions(tool.id, tool.name)}
                                  >
                                    <BookOpen className="w-4 h-4" />
                                  </Button>
                                )}
                              </div>
                              {tool.description && (
                                <p className="text-[10px] sm:text-xs text-muted-foreground mt-0.5 sm:mt-1 break-words">
                                  {tool.description}
                                </p>
                              )}
                              {tool.alternates && tool.alternates.length > 0 && (
                                <Badge variant="outline" className="text-[10px] sm:text-xs mt-1">+{tool.alternates.length} alternatives</Badge>
                              )}
                            </div>
                          </div>
                        );
                      })}
                    </CardContent>
                  </CollapsibleContent>
                )}
              </Card>
            </Collapsible>
          )}
        </div>
      </div>

      {/* Navigation */}
      <div className="flex-shrink-0 bg-card/95 backdrop-blur-sm border-t border-border p-2 sm:p-3 md:p-4">
        <div className="flex items-center justify-between gap-2 sm:gap-4">
          <Button
            variant="outline"
            onClick={onPrevious}
            disabled={!canMovePrevious}
            className="flex-1 text-xs sm:text-sm h-11 sm:h-10"
          >
            <ChevronLeft className="h-3.5 w-3.5 sm:h-4 sm:w-4 mr-1 sm:mr-2" />
            <span className="hidden sm:inline">Previous</span>
            <span className="sm:hidden">Prev</span>
          </Button>
          
          <div className="text-center flex-shrink-0 px-1 sm:px-2">
            <p className="text-[10px] sm:text-xs text-muted-foreground">
              {currentStepIndex + 1} / {totalSteps}
            </p>
          </div>
          
          <Button
            variant="default"
            onClick={onNext}
            disabled={!canMoveNext}
            className="flex-1 text-xs sm:text-sm h-11 sm:h-10"
          >
            <span className="hidden sm:inline">Next</span>
            <span className="sm:hidden">Next</span>
            <ChevronRight className="h-3.5 w-3.5 sm:h-4 sm:w-4 ml-1 sm:ml-2" />
          </Button>
        </div>
      </div>

      <AppearanceSettingsDialog open={isAppearanceOpen} onOpenChange={setIsAppearanceOpen} />
    </div>
  );
}

interface StepsListProps {
  allSteps: any[];
  currentStepIndex: number;
  completedSteps: Set<string>;
  onNavigateToStep: (index: number) => void;
}

function StepsList({ allSteps, currentStepIndex, completedSteps, onNavigateToStep }: StepsListProps) {
  const phases = allSteps.reduce((acc: Record<string, any[]>, step: any, index: number) => {
    const phaseName = step.phaseName || 'Unknown Phase';
    if (!acc[phaseName]) {
      acc[phaseName] = [];
    }
    acc[phaseName].push({ ...step, originalIndex: index });
    return acc;
  }, {} as Record<string, any[]>);

  return (
    <div className="h-full flex flex-col">
      <div className="p-3 sm:p-4 border-b border-border">
        <h2 className="font-semibold text-base sm:text-lg">Project Steps</h2>
      </div>
      <ScrollArea className="flex-1">
        <div className="p-3 sm:p-4 space-y-3 sm:space-y-4">
          {Object.entries(phases).map(([phaseName, phaseSteps]: [string, any[]]) => (
            <div key={phaseName}>
              <h3 className="font-medium text-xs sm:text-sm text-muted-foreground mb-1.5 sm:mb-2 uppercase tracking-wide">
                {phaseName}
              </h3>
              <div className="space-y-1">
                {phaseSteps.map((step) => {
                  const isCompleted = isStepCompleted(completedSteps, step.id, step.spaceId);
                  const isCurrent = step.originalIndex === currentStepIndex;
                  
                  return (
                    <Button
                      key={step.originalIndex}
                      variant={isCurrent ? "secondary" : "ghost"}
                      onClick={() => onNavigateToStep(step.originalIndex)}
                      className={`w-full justify-start h-auto p-2 sm:p-3 text-left ${
                        isCurrent ? 'bg-primary/10 text-primary' : ''
                      }`}
                    >
                      <div className="flex items-start gap-1.5 sm:gap-2 w-full">
                        {isCompleted ? (
                          <CheckCircle className="h-3.5 w-3.5 sm:h-4 sm:w-4 text-success mt-0.5 flex-shrink-0" />
                        ) : isCurrent ? (
                          <Clock className="h-3.5 w-3.5 sm:h-4 sm:w-4 text-primary mt-0.5 flex-shrink-0" />
                        ) : (
                          <Circle className="h-3.5 w-3.5 sm:h-4 sm:w-4 text-muted-foreground mt-0.5 flex-shrink-0" />
                        )}
                        <div className="flex-1 min-w-0">
                          <p className={`text-xs sm:text-sm font-medium leading-tight break-words ${
                            isCompleted ? 'line-through text-muted-foreground' : ''
                          }`}>
                            {step.step}
                          </p>
                          <p className="text-[10px] sm:text-xs text-muted-foreground mt-0.5 sm:mt-1">
                            Step {step.originalIndex + 1}
                          </p>
                        </div>
                      </div>
                    </Button>
                  );
                })}
              </div>
            </div>
          ))}
        </div>
      </ScrollArea>
    </div>
  );
}