import React from 'react';
import { toast } from 'sonner';
import { EditableTable, type EditableColumn, type EditableRowEdit, type EditableValues } from '@/components/EditableTable';
import { useAuth } from '@/contexts/AuthContext';
import { useProject } from '@/contexts/ProjectContext';
import type { Phase } from '@/interfaces/Project';
import type { ProjectRun } from '@/interfaces/ProjectRun';
import {
  addCustomWork,
  customStepHours,
  customWorkRowId,
  customWorkRows,
  editCustomWork,
  removeCustomWork,
  type CustomWorkChange,
  type CustomWorkEntry,
  type CustomWorkRow,
} from '@/utils/customWork';
import { parseCustomizationDecisions } from '@/utils/customizationDecisions';
import { enforceStandardPhaseOrdering } from '@/utils/phaseOrderingUtils';
import { appendSinglePlanningChangeEvent } from '@/utils/planningChangeTracking';

const columns: EditableColumn<CustomWorkRow>[] = [
  {
    id: 'phase',
    header: 'Phase',
    type: 'text',
    required: true,
    value: (row) => row.phase.name,
    className: 'min-w-[10rem]',
  },
  {
    id: 'operation',
    header: 'Operation',
    type: 'text',
    required: true,
    value: (row) => row.operation.name,
    className: 'min-w-[10rem]',
  },
  {
    id: 'step',
    header: 'Step',
    type: 'text',
    required: true,
    value: (row) => row.step.step,
    className: 'min-w-[14rem]',
  },
  {
    id: 'hours',
    header: 'Hours',
    type: 'number',
    min: 0,
    value: (row) => customStepHours(row.step),
    className: 'min-w-[5rem]',
  },
];

export function CustomWorkTable({ projectRun }: { projectRun: ProjectRun }) {
  const { user } = useAuth();
  const { updateProjectRun } = useProject();

  const save = async (change: (phases: Phase[]) => Phase[], summary: string) => {
    // Scope keeps its own list of custom phases and adds back any that are missing from the run.
    const inScope = Array.isArray(
      parseCustomizationDecisions(projectRun.customization_decisions).customUnplannedWork
    );
    await updateProjectRun((current) => {
      const phases = enforceStandardPhaseOrdering(change(current.phases));
      return {
        ...current,
        phases,
        ...(inScope
          ? {
              customization_decisions: {
                ...parseCustomizationDecisions(current.customization_decisions),
                customUnplannedWork: phases.filter((phase) => phase.isCustom === true),
              } as ProjectRun['customization_decisions'],
            }
          : {}),
      };
    });
    // A change to the scope list is already logged by the run update.
    if (inScope) return;
    await appendSinglePlanningChangeEvent({
      projectRunId: projectRun.id,
      userId: user?.id,
      planningCompletedAt: projectRun.planningCompletedAt,
      event: { planning_tool: 'scope', change_summary: summary, change_detail: { kind: 'custom_work' } },
    });
  };

  const saveEdits = async (edits: EditableRowEdit<CustomWorkRow>[]) => {
    const change = (phases: Phase[]) =>
      edits.reduce((next, { row, values }) => editCustomWork(next, row, values as CustomWorkChange), phases);
    try {
      change(projectRun.phases);
    } catch (error) {
      toast.error((error as Error).message);
      return;
    }
    await save(change, 'Custom work updated.');
  };

  const addRows = async (rows: EditableValues[]) => {
    const entries = rows.map((row) => ({ ...row, hours: row.hours ?? null }) as unknown as CustomWorkEntry);
    let phases: Phase[];
    try {
      phases = addCustomWork(projectRun.phases, entries);
    } catch (error) {
      toast.error((error as Error).message);
      throw error;
    }
    const added = customWorkRows(phases).length - customWorkRows(projectRun.phases).length;
    await save(
      (current) => addCustomWork(current, entries),
      added === 1 ? `Custom work added: ${entries[0].step}.` : `${added} custom steps added.`
    );
  };

  return (
    <EditableTable
      label="Custom work"
      columns={columns}
      rows={customWorkRows(projectRun.phases)}
      getRowId={customWorkRowId}
      onEdit={saveEdits}
      onAdd={addRows}
      addLabel="Add step"
      canDelete={() => true}
      onDelete={(row) =>
        save((phases) => removeCustomWork(phases, row), `Custom work removed: ${row.step.step}.`)
      }
    />
  );
}
