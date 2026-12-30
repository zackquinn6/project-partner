import React from 'react';
import { format } from 'date-fns';
import { EditableTable, type EditableColumn, type EditableRowEdit } from '@/components/EditableTable';
import type { Phase } from '@/interfaces/Project';
import type { ProjectSchedulingTask } from '@/utils/buildSchedulingTasks';
import { getStepCompletionKey } from '@/utils/projectUtils';
import {
  isEditableScheduleEvent,
  scheduleEventHours,
  type ScheduleEvent,
} from '@/utils/scheduleEventEdits';

const roundHours = (hours: number) => Math.round(hours * 100) / 100;

export function PlannedHoursTable({
  tasks,
  phases,
  spaces,
  overrides,
  onEdit,
}: {
  tasks: ProjectSchedulingTask[];
  phases: Phase[];
  spaces: Array<{ id: string; space_name: string }>;
  overrides: Record<string, number> | undefined;
  onEdit: (edits: EditableRowEdit<ProjectSchedulingTask>[]) => Promise<void>;
}) {
  const phaseNames = new Map(phases.map((phase) => [phase.id, phase.name]));
  const stepNames = new Map(
    phases.flatMap((phase) =>
      phase.operations.flatMap((operation) => operation.steps.map((step) => [step.id, step.step] as const))
    )
  );
  const spaceNames = new Map(spaces.map((space) => [space.id, space.space_name]));

  const columns: EditableColumn<ProjectSchedulingTask>[] = [
    {
      id: 'phase',
      header: 'Phase',
      type: 'text',
      value: (task) => phaseNames.get(task.phaseId!) ?? null,
      editable: () => false,
      className: 'min-w-[9rem]',
    },
    {
      id: 'step',
      header: 'Step',
      type: 'text',
      value: (task) => stepNames.get(task.stepId!) ?? null,
      editable: () => false,
      className: 'min-w-[16rem]',
    },
    {
      id: 'space',
      header: 'Space',
      type: 'text',
      value: (task) => spaceNames.get(task.metadata.spaceId!) ?? null,
      editable: () => false,
      className: 'min-w-[8rem]',
    },
    {
      id: 'hours',
      header: 'Planned hours',
      type: 'number',
      min: 0,
      value: (task) => roundHours(task.estimatedHours),
      overridden: (task) =>
        overrides?.[getStepCompletionKey(task.stepId!, task.metadata.spaceId)] !== undefined,
      className: 'min-w-[7rem]',
    },
    {
      id: 'workers',
      header: 'Workers',
      type: 'number',
      value: (task) => task.metadata.workersNeeded ?? null,
      editable: () => false,
      className: 'min-w-[5rem]',
    },
  ];

  return (
    <EditableTable
      label="Planned hours"
      columns={columns}
      rows={tasks}
      getRowId={(task) => task.id}
      onEdit={onEdit}
    />
  );
}

export function ScheduleEventsTable({
  events,
  workers,
  onEdit,
}: {
  events: ScheduleEvent[];
  workers: Array<{ id: string; name: string }>;
  onEdit: (edits: EditableRowEdit<ScheduleEvent>[]) => Promise<void>;
}) {
  const rows = [...events].sort((a, b) => (a.startTime ?? a.date).localeCompare(b.startTime ?? b.date));
  const hasLockedRows = events.some((event) => !isEditableScheduleEvent(event));

  const columns: EditableColumn<ScheduleEvent>[] = [
    {
      id: 'task',
      header: 'Task',
      type: 'text',
      value: (event) => event.notes,
      editable: () => false,
      className: 'min-w-[16rem]',
    },
    {
      id: 'date',
      header: 'Date',
      type: 'date',
      required: true,
      value: (event) => event.date,
      editable: isEditableScheduleEvent,
    },
    {
      id: 'start',
      header: 'Start',
      type: 'time',
      required: true,
      value: (event) => (event.startTime ? format(new Date(event.startTime), 'HH:mm') : null),
      editable: isEditableScheduleEvent,
    },
    {
      id: 'endDate',
      header: 'End date',
      type: 'date',
      required: true,
      value: (event) => (event.endTime ? format(new Date(event.endTime), 'yyyy-MM-dd') : null),
      editable: isEditableScheduleEvent,
    },
    {
      id: 'end',
      header: 'End',
      type: 'time',
      required: true,
      value: (event) => (event.endTime ? format(new Date(event.endTime), 'HH:mm') : null),
      editable: isEditableScheduleEvent,
    },
    {
      id: 'workerId',
      header: 'Worker',
      type: 'select',
      required: true,
      options: workers.map((worker) => ({ value: worker.id, label: worker.name })),
      value: (event) => event.assignedTo ?? null,
      editable: (event) => isEditableScheduleEvent(event) && !event.isWait,
      className: 'min-w-[8rem]',
    },
    {
      id: 'hours',
      header: 'Hours',
      type: 'number',
      min: 0,
      required: true,
      value: (event) =>
        isEditableScheduleEvent(event) && !event.isWait ? roundHours(scheduleEventHours(event)) : null,
      editable: (event) => isEditableScheduleEvent(event) && !event.isWait,
      className: 'min-w-[5rem]',
    },
    {
      id: 'pinned',
      header: 'Pinned',
      type: 'checkbox',
      value: (event) => event.pinned === true,
      editable: isEditableScheduleEvent,
      overridden: (event) => event.pinned === true,
    },
  ];

  return (
    <div className="space-y-2">
      <p className="text-xs text-muted-foreground">
        {hasLockedRows
          ? 'This schedule was saved before its rows could be edited. Generate it again to change dates here.'
          : 'Pinned rows stay put when the schedule updates on its own. Generating a new schedule clears them.'}
      </p>
      <EditableTable
        label="Schedule"
        columns={columns}
        rows={rows}
        getRowId={(event) => event.id}
        onEdit={onEdit}
      />
    </div>
  );
}
