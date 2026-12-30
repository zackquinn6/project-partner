import React, { useEffect, useRef, useState } from 'react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { EditableTable, type EditableColumn, type EditableRowEdit } from '@/components/EditableTable';
import { useProject } from '@/contexts/ProjectContext';
import { supabase } from '@/integrations/supabase/client';
import type { WorkflowStep } from '@/interfaces/Project';
import type { ProjectRun } from '@/interfaces/ProjectRun';
import { reportUserFacingError } from '@/utils/errorReporting';
import { getStepCompletionKey, isStepCompleted } from '@/utils/projectUtils';

export interface ProgressStep {
  id: string;
  step: string;
  description?: string;
  stepType?: WorkflowStep['stepType'];
  phaseName?: string;
  operationName?: string;
  spaceId?: string;
  spaceName?: string;
}

interface ProgressStepsTableProps {
  projectRun: ProjectRun;
  steps: ProgressStep[];
  spaces: Array<{ id: string }>;
  completedSteps: Set<string>;
  currentStep: { id: string; spaceId?: string } | undefined;
  onStepClick: (stepIndex: number) => void;
  /** Runs the workflow's own completion checks. False when a check still blocks the step. */
  onCompleteStep: (stepIndex: number) => Promise<boolean>;
}

const keyOf = (step: ProgressStep) => getStepCompletionKey(step.id, step.spaceId);

export function ProgressStepsTable({
  projectRun,
  steps,
  spaces,
  completedSteps,
  currentStep,
  onStepClick,
  onCompleteStep,
}: ProgressStepsTableProps) {
  const { updateProjectRun } = useProject();
  const [notes, setNotes] = useState<Record<string, string> | null>(null);
  /** Percent by step id and space id, for work measured by space. */
  const [scaledProgress, setScaledProgress] = useState<Map<string, number>>(new Map());
  // Completing one step re-renders the workflow, and the next completion has to see that result.
  const onCompleteStepRef = useRef(onCompleteStep);
  onCompleteStepRef.current = onCompleteStep;

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      try {
        const [runResult, progressResult] = await Promise.all([
          supabase.from('project_runs').select('notes_data').eq('id', projectRun.id).single(),
          supabase
            .from('scaled_step_progress')
            .select('step_id, space_id, progress_percentage')
            .eq('project_run_id', projectRun.id),
        ]);
        if (runResult.error) throw runResult.error;
        if (progressResult.error) throw progressResult.error;
        if (cancelled) return;
        setNotes(runResult.data.notes_data as Record<string, string>);
        setScaledProgress(
          new Map(
            progressResult.data.map((row) => [
              getStepCompletionKey(row.step_id, row.space_id),
              row.progress_percentage,
            ])
          )
        );
      } catch (error) {
        await reportUserFacingError({
          source: 'project_workflow',
          operation: 'load_progress_table',
          projectRunId: projectRun.id,
          error,
          userMessage: 'Step progress and notes could not be loaded.',
          notificationTitle: 'Progress table not loaded',
        });
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [projectRun.id]);

  /** The space a step is measured in. A run with one space does not repeat steps per space. */
  const measuredSpaceId = (step: ProgressStep): string | undefined => {
    if (step.stepType !== 'scaled') return undefined;
    return step.spaceId ?? (spaces.length === 1 ? spaces[0].id : undefined);
  };

  const isComplete = (step: ProgressStep) => isStepCompleted(completedSteps, step.id, step.spaceId);

  const percentOf = (step: ProgressStep): number | null => {
    if (isComplete(step)) return 100;
    const spaceId = measuredSpaceId(step);
    const measured = spaceId ? scaledProgress.get(getStepCompletionKey(step.id, spaceId)) : undefined;
    return measured ?? projectRun.stepCompletionPercentages?.[keyOf(step)] ?? null;
  };

  const saveEdits = async (edits: EditableRowEdit<ProgressStep>[]) => {
    const percents: Record<string, number> = {};
    const hours: Record<string, number | null> = {};
    const nextNotes: Record<string, string | null> = {};
    const measured: Array<{ step_id: string; space_id: string; progress_percentage: number }> = [];
    const toComplete: ProgressStep[] = [];

    for (const { row, values } of edits) {
      if ('hours' in values) hours[keyOf(row)] = values.hours as number | null;
      if ('notes' in values) nextNotes[row.id] = values.notes as string | null;
      if (typeof values.percent === 'number') {
        const percent = Math.round(values.percent);
        if (percent === 100) {
          toComplete.push(row);
          continue;
        }
        percents[keyOf(row)] = percent;
        const spaceId = measuredSpaceId(row);
        if (spaceId) measured.push({ step_id: row.id, space_id: spaceId, progress_percentage: percent });
      }
    }

    if (Object.keys(percents).length > 0 || Object.keys(hours).length > 0) {
      await updateProjectRun((current) => {
        const steps = { ...current.time_tracking?.steps };
        for (const [key, value] of Object.entries(hours)) {
          const { totalTime: _previous, ...tracked } = steps[key] ?? {};
          steps[key] = value == null ? tracked : { ...tracked, totalTime: Math.round(value * 60) };
        }
        return {
          ...current,
          ...(Object.keys(percents).length > 0
            ? { stepCompletionPercentages: { ...current.stepCompletionPercentages, ...percents } }
            : {}),
          ...(Object.keys(hours).length > 0
            ? { time_tracking: { ...current.time_tracking, steps } }
            : {}),
        };
      });
    }

    try {
      if (measured.length > 0) await saveMeasured(measured);
      if (Object.keys(nextNotes).length > 0) {
        // Notes are also written from the step itself, so merge into what is stored now.
        const { data, error: readError } = await supabase
          .from('project_runs')
          .select('notes_data')
          .eq('id', projectRun.id)
          .single();
        if (readError) throw readError;
        const merged = { ...(data.notes_data as Record<string, string>) };
        for (const [stepId, note] of Object.entries(nextNotes)) {
          if (note == null) delete merged[stepId];
          else merged[stepId] = note;
        }
        const { error } = await supabase
          .from('project_runs')
          .update({ notes_data: merged })
          .eq('id', projectRun.id);
        if (error) throw error;
        setNotes(merged);
      }
    } catch (error) {
      await reportUserFacingError({
        source: 'project_workflow',
        operation: 'save_progress_table',
        projectRunId: projectRun.id,
        error,
        userMessage: 'Some progress or notes were not saved. The table shows what was saved.',
        notificationTitle: 'Progress not saved',
      });
    }

    const blocked: ProgressStep[] = [];
    for (const step of toComplete) {
      if (!(await onCompleteStepRef.current(steps.indexOf(step)))) {
        blocked.push(step);
        continue;
      }
      const spaceId = measuredSpaceId(step);
      if (!spaceId) continue;
      try {
        await saveMeasured([{ step_id: step.id, space_id: spaceId, progress_percentage: 100 }]);
      } catch (error) {
        await reportUserFacingError({
          source: 'project_workflow',
          operation: 'save_scaled_step_complete',
          projectRunId: projectRun.id,
          stepId: step.id,
          error,
          userMessage: 'The step is complete, but its progress by space was not updated.',
          notificationTitle: 'Space progress not saved',
        });
      }
    }
    if (blocked.length > 0) {
      toast.warning(
        blocked.length === 1
          ? `"${blocked[0].step}" is not complete yet`
          : `${blocked.length} steps are not complete yet`,
        { description: 'Required outputs, photos, or sign-offs are still open. Finish them on the step.' }
      );
      onStepClick(steps.indexOf(blocked[0]));
    }
  };

  const saveMeasured = async (
    rows: Array<{ step_id: string; space_id: string; progress_percentage: number }>
  ) => {
    const { error } = await supabase.from('scaled_step_progress').upsert(
      rows.map((row) => ({
        ...row,
        project_run_id: projectRun.id,
        updated_at: new Date().toISOString(),
      })),
      { onConflict: 'project_run_id,step_id,space_id' }
    );
    if (error) throw error;
    setScaledProgress((current) => {
      const next = new Map(current);
      for (const row of rows) {
        next.set(getStepCompletionKey(row.step_id, row.space_id), row.progress_percentage);
      }
      return next;
    });
  };

  const columns: EditableColumn<ProgressStep>[] = [
    {
      id: 'phase',
      header: 'Phase',
      type: 'text',
      value: (step) => step.phaseName ?? null,
      editable: () => false,
      className: 'min-w-[9rem]',
    },
    {
      id: 'operation',
      header: 'Operation',
      type: 'text',
      value: (step) => step.operationName ?? null,
      editable: () => false,
      className: 'min-w-[9rem]',
    },
    {
      id: 'step',
      header: 'Step',
      type: 'text',
      value: (step) => step.step,
      editable: () => false,
      className: 'min-w-[14rem]',
    },
    {
      id: 'space',
      header: 'Space',
      type: 'text',
      value: (step) => step.spaceName ?? null,
      editable: () => false,
      className: 'min-w-[7rem]',
    },
    {
      id: 'status',
      header: 'Status',
      type: 'text',
      value: (step) => {
        if (isComplete(step)) return 'Complete';
        const isCurrent = step.id === currentStep?.id && step.spaceId === currentStep.spaceId;
        return isCurrent || percentOf(step) ? 'In progress' : 'Not started';
      },
      editable: () => false,
      className: 'min-w-[6rem]',
    },
    {
      id: 'percent',
      header: 'Percent',
      type: 'number',
      min: 0,
      max: 100,
      required: true,
      value: percentOf,
      editable: (step) => !isComplete(step),
      className: 'min-w-[5rem]',
    },
    {
      id: 'hours',
      header: 'Actual hours',
      type: 'number',
      min: 0,
      value: (step) => {
        const minutes = projectRun.time_tracking?.steps?.[keyOf(step)]?.totalTime;
        return minutes == null ? null : Math.round((minutes / 60) * 100) / 100;
      },
      className: 'min-w-[6rem]',
    },
    {
      id: 'notes',
      header: 'Notes',
      type: 'text',
      value: (step) => notes?.[step.id] ?? null,
      // A one-line cell would flatten a longer note, so those stay in Notes.
      editable: (step) => !notes?.[step.id]?.includes('\n'),
      className: 'min-w-[14rem]',
    },
  ];

  if (!notes) return <p className="py-8 text-sm text-muted-foreground">Loading steps.</p>;

  return (
    <EditableTable
      label="Step progress"
      columns={columns}
      rows={steps}
      getRowId={keyOf}
      onEdit={saveEdits}
      renderRowAction={(step) => (
        <Button
          type="button"
          variant="ghost"
          size="sm"
          className="h-7 px-2 text-xs"
          aria-label={`Go to ${step.step}`}
          onClick={() => onStepClick(steps.indexOf(step))}
        >
          Go
        </Button>
      )}
    />
  );
}
