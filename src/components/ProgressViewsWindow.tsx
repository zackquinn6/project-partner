import React, { useEffect, useMemo, useState } from 'react';
import {
  Dialog,
  DialogContent,
  DialogTitle,
  DialogDescription,
} from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group';
import { BarChart3, CheckCircle, ChevronRight, LayoutGrid, Workflow } from 'lucide-react';
import { ProgressStepsTable, type ProgressStep as StepLike } from '@/components/ProgressStepsTable';
import { TableViewSwitch } from '@/components/TableViewSwitch';
import { useTableView } from '@/hooks/useTableView';
import type { Phase } from '@/interfaces/Project';
import type { ProjectRun } from '@/interfaces/ProjectRun';
import { isStepCompleted } from '@/utils/projectUtils';

interface ProgressViewsWindowProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  projectRun: ProjectRun | null;
  spaces: Array<{ id: string }>;
  /** Runs the workflow's completion checks. False when a check still blocks the step. */
  onCompleteStep: (stepIndex: number) => Promise<boolean>;
  allSteps: StepLike[];
  completedSteps: Set<string>;
  currentStep: { id: string; spaceId?: string } | undefined;
  onStepClick: (stepIndex: number) => void;
  /** Workflow phases (template snapshot) for process map; optional when empty. */
  workflowPhases?: Phase[];
}

type ProcessMapGranularity = 'phases' | 'operations';

function ProcessMapPanel({ workflowPhases }: { workflowPhases: Phase[] }) {
  const [granularity, setGranularity] = useState<ProcessMapGranularity>('phases');

  const phaseNodes = useMemo(
    () =>
      workflowPhases.map((phase) => ({
        id: phase.id,
        label: phase.name,
      })),
    [workflowPhases]
  );

  const operationNodes = useMemo(() => {
    const out: { id: string; label: string; phaseName: string }[] = [];
    for (const phase of workflowPhases) {
      for (const op of phase.operations || []) {
        out.push({
          id: op.id,
          label: op.name,
          phaseName: phase.name,
        });
      }
    }
    return out;
  }, [workflowPhases]);

  if (workflowPhases.length === 0) {
    return (
      <p className="text-sm text-muted-foreground py-8 text-center">
        No workflow phases loaded for this project run.
      </p>
    );
  }

  const nodes = granularity === 'phases' ? phaseNodes : operationNodes;

  return (
    <div className="space-y-4">
      <div className="flex sm:justify-end">
        <ToggleGroup
          type="single"
          value={granularity}
          onValueChange={(v) => v && setGranularity(v as ProcessMapGranularity)}
          className="justify-start sm:justify-end"
        >
          <ToggleGroupItem value="phases" aria-label="Show phases" className="px-3 text-xs">
            Phases
          </ToggleGroupItem>
          <ToggleGroupItem value="operations" aria-label="Show operations" className="px-3 text-xs">
            Operations
          </ToggleGroupItem>
        </ToggleGroup>
      </div>

      <div className="rounded-lg border bg-muted/20 p-4 overflow-x-auto">
        <div className="flex items-stretch gap-0 min-w-min py-2">
          {nodes.map((node, index) => (
            <React.Fragment key={node.id}>
              {index > 0 && (
                <div className="flex items-center justify-center px-1 sm:px-2 flex-shrink-0">
                  <ChevronRight className="h-5 w-5 text-muted-foreground/60" aria-hidden />
                </div>
              )}
              <div className="flex flex-col items-center gap-2 flex-shrink-0 w-[140px] sm:w-[160px]">
                <div
                  className="w-full rounded-full border-2 border-primary/25 bg-background px-3 py-3 text-center shadow-sm ring-1 ring-border/60"
                  title={node.label}
                >
                  {granularity === 'operations' && 'phaseName' in node && (
                    <p className="text-[10px] uppercase tracking-wide text-muted-foreground truncate mb-1">
                      {(node as { phaseName: string }).phaseName}
                    </p>
                  )}
                  <p className="text-xs sm:text-sm font-semibold leading-snug line-clamp-3">{node.label}</p>
                </div>
              </div>
            </React.Fragment>
          ))}
        </div>
      </div>

    </div>
  );
}

export function ProgressViewsWindow({
  open,
  onOpenChange,
  projectRun,
  spaces,
  onCompleteStep,
  allSteps,
  completedSteps,
  currentStep,
  onStepClick,
  workflowPhases = [],
}: ProgressViewsWindowProps) {
  const [mainTab, setMainTab] = useState('gantt');
  const [view, setView] = useTableView(open);

  useEffect(() => {
    if (open) setMainTab('gantt');
  }, [open]);

  const totalSteps = allSteps.length;
  const completedCount = useMemo(
    () => allSteps.filter((s) => isStepCompleted(completedSteps, s.id, s.spaceId)).length,
    [allSteps, completedSteps]
  );

  const kanbanColumns = useMemo(() => {
    const notStarted: StepLike[] = [];
    const inProgress: StepLike[] = [];
    const done: StepLike[] = [];
    allSteps.forEach((step) => {
      if (isStepCompleted(completedSteps, step.id, step.spaceId)) {
        done.push(step);
      } else if (step.id === currentStep?.id && step.spaceId === currentStep.spaceId) {
        inProgress.push(step);
      } else {
        notStarted.push(step);
      }
    });
    return { notStarted, inProgress, done };
  }, [allSteps, completedSteps, currentStep]);

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="flex h-[100dvh] max-h-[100dvh] w-full max-w-full flex-col overflow-hidden rounded-none p-0 md:h-[90vh] md:max-h-[90vh] md:w-[90vw] md:max-w-[90vw] md:rounded-lg [&>button]:hidden">
        <DialogTitle className="sr-only">Progress views</DialogTitle>
        <DialogDescription className="sr-only">
          Gantt, Kanban, and process map views of project progress
        </DialogDescription>

        <div className="flex flex-col gap-3 border-b px-4 py-3 sm:flex-row sm:items-center sm:justify-between">
          <h2 className="text-lg font-semibold">Progress views</h2>
          <div className="flex items-center gap-2 self-start sm:self-auto">
            {projectRun ? <TableViewSwitch view={view} onViewChange={setView} /> : null}
            <Button
              variant="outline"
              size="sm"
              onClick={() => onOpenChange(false)}
              className="min-h-11 md:h-8 px-3 text-xs"
            >
              Close
            </Button>
          </div>
        </div>

        {view === 'table' && projectRun ? (
          <div className="min-h-0 flex-1 overflow-auto p-4">
            <ProgressStepsTable
              projectRun={projectRun}
              steps={allSteps}
              spaces={spaces}
              completedSteps={completedSteps}
              currentStep={currentStep}
              onStepClick={onStepClick}
              onCompleteStep={onCompleteStep}
            />
          </div>
        ) : (
        <Tabs value={mainTab} onValueChange={setMainTab} className="flex flex-1 flex-col min-h-0 overflow-hidden">
          <div className="border-b px-4">
            <TabsList className="h-auto w-full justify-start gap-1 bg-transparent p-0 py-2 flex-wrap">
              <TabsTrigger value="gantt" className="gap-1.5 data-[state=active]:bg-muted">
                <BarChart3 className="h-4 w-4" />
                Gantt
              </TabsTrigger>
              <TabsTrigger value="kanban" className="gap-1.5 data-[state=active]:bg-muted">
                <LayoutGrid className="h-4 w-4" />
                Kanban
              </TabsTrigger>
              <TabsTrigger value="processmap" className="gap-1.5 data-[state=active]:bg-muted">
                <Workflow className="h-4 w-4" />
                Process Map
              </TabsTrigger>
            </TabsList>
          </div>

          <div className="flex-1 overflow-auto p-4 min-h-0">
            <TabsContent value="gantt" className="mt-0 space-y-1 h-full">
              <p className="text-sm text-muted-foreground mb-3">
                {completedCount} of {totalSteps} steps complete
              </p>
              <div className="space-y-2">
                {allSteps.map((step, index) => {
                  const isComplete = isStepCompleted(completedSteps, step.id, step.spaceId);
                  const isCurrent =
                    step.id === currentStep?.id && step.spaceId === currentStep.spaceId;
                  return (
                    <div key={index} className="flex flex-col gap-1 md:flex-row md:items-center md:gap-3 group">
                      <div className="w-full min-w-0 truncate md:w-48 md:flex-shrink-0 text-sm" title={step.step}>
                        {step.step}
                      </div>
                      <div className="flex-1 h-8 bg-muted rounded-md overflow-hidden flex">
                        <div
                          className={`h-full transition-all ${
                            isComplete
                              ? 'bg-success'
                              : isCurrent
                                ? 'bg-primary'
                                : 'bg-muted-foreground/20'
                          }`}
                          style={{
                            width: isComplete ? '100%' : isCurrent ? '50%' : '0%',
                          }}
                        />
                      </div>
                      {isComplete && (
                        <CheckCircle className="h-4 w-4 text-success flex-shrink-0" />
                      )}
                      {onStepClick && (
                        <Button
                          variant="ghost"
                          size="sm"
                          className="text-xs md:opacity-0 md:group-hover:opacity-100 md:focus-visible:opacity-100"
                          onClick={() => onStepClick(index)}
                        >
                          Go
                        </Button>
                      )}
                    </div>
                  );
                })}
              </div>
            </TabsContent>

            <TabsContent value="kanban" className="mt-0 h-full">
              <div className="grid grid-cols-1 md:grid-cols-3 gap-4 min-h-0 md:min-h-[400px]">
                <Card className="flex flex-col">
                  <CardHeader className="py-3 px-4 border-b">
                    <CardTitle className="text-sm font-medium">
                      Not started ({kanbanColumns.notStarted.length})
                    </CardTitle>
                  </CardHeader>
                  <CardContent className="flex-1 overflow-auto p-2 space-y-2">
                    {kanbanColumns.notStarted.map((step) => {
                      const stepIndex = allSteps.indexOf(step);
                      return (
                        <Card
                          key={stepIndex}
                          className="p-3 cursor-pointer hover:bg-muted/50 transition-colors"
                          onClick={() => onStepClick?.(stepIndex)}
                        >
                          <p className="text-sm font-medium truncate">{step.step}</p>
                        </Card>
                      );
                    })}
                  </CardContent>
                </Card>
                <Card className="flex flex-col border-primary/50">
                  <CardHeader className="py-3 px-4 border-b">
                    <CardTitle className="text-sm font-medium">
                      In progress ({kanbanColumns.inProgress.length})
                    </CardTitle>
                  </CardHeader>
                  <CardContent className="flex-1 overflow-auto p-2 space-y-2">
                    {kanbanColumns.inProgress.map((step) => {
                      const stepIndex = allSteps.indexOf(step);
                      return (
                        <Card
                          key={stepIndex}
                          className="p-3 cursor-pointer bg-primary/5 border-primary/30 hover:bg-primary/10"
                          onClick={() => onStepClick?.(stepIndex)}
                        >
                          <p className="text-sm font-medium truncate">{step.step}</p>
                        </Card>
                      );
                    })}
                  </CardContent>
                </Card>
                <Card className="flex flex-col">
                  <CardHeader className="py-3 px-4 border-b">
                    <CardTitle className="text-sm font-medium flex items-center gap-1.5">
                      <CheckCircle className="h-4 w-4 text-success" />
                      Done ({kanbanColumns.done.length})
                    </CardTitle>
                  </CardHeader>
                  <CardContent className="flex-1 overflow-auto p-2 space-y-2">
                    {kanbanColumns.done.map((step) => {
                      const stepIndex = allSteps.indexOf(step);
                      return (
                        <Card
                          key={stepIndex}
                          className="p-3 cursor-pointer hover:bg-muted/50 opacity-90"
                          onClick={() => onStepClick?.(stepIndex)}
                        >
                          <p className="text-sm font-medium truncate">{step.step}</p>
                        </Card>
                      );
                    })}
                  </CardContent>
                </Card>
              </div>
            </TabsContent>

            <TabsContent value="processmap" className="mt-0 h-full">
              <ProcessMapPanel workflowPhases={workflowPhases} />
            </TabsContent>
          </div>
        </Tabs>
        )}
      </DialogContent>
    </Dialog>
  );
}
