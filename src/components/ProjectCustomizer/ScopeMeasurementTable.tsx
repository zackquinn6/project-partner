import React from 'react';
import { toast } from '@/components/ui/use-toast';
import { EditableTable, type EditableColumn, type EditableRowEdit } from '@/components/EditableTable';
import type { ScopeMeasurementsController } from '@/hooks/useScopeMeasurements';
import {
  normalizeMeasurementUnit,
  readSpaceMeasurement,
  type ScopeMeasurement,
} from '@/utils/scopeMeasurements';

interface MeasuredSpace {
  id: string;
  space_name: string;
}

interface ScopeMeasurementTableProps {
  spaces: MeasuredSpace[];
  measurementsBySpace: Record<string, ScopeMeasurement[]>;
  controller: ScopeMeasurementsController;
  projectUnit: string;
  onPrimarySaved: (values: Map<string, number | null>, unit: string) => void;
}

export function ScopeMeasurementTable({
  spaces,
  measurementsBySpace,
  controller,
  projectUnit,
  onPrimarySaved,
}: ScopeMeasurementTableProps) {
  const units = new Map<string, ScopeMeasurement>();
  for (const space of spaces) {
    for (const measurement of measurementsBySpace[space.id]) {
      if (!units.has(measurement.unit)) units.set(measurement.unit, measurement);
    }
  }
  const stored = new Map(controller.spaces.map((space) => [space.id, space]));

  const columns: EditableColumn<MeasuredSpace>[] = [
    {
      id: 'space',
      header: 'Space',
      type: 'text',
      value: (space) => space.space_name,
      editable: () => false,
      className: 'min-w-[10rem]',
    },
    ...[...units.values()].map<EditableColumn<MeasuredSpace>>((measurement) => ({
      id: measurement.unit,
      header: `${measurement.label} (${measurement.unit})`,
      type: 'number',
      min: 0,
      value: (space) => {
        const saved = stored.get(space.id);
        return saved ? readSpaceMeasurement(saved, measurement.unit) : null;
      },
      editable: (space) =>
        stored.has(space.id) &&
        measurementsBySpace[space.id].some((item) => item.unit === measurement.unit),
      className: 'min-w-[8rem]',
    })),
  ];

  const saveEdits = async (edits: EditableRowEdit<MeasuredSpace>[]) => {
    const primaryUnit = normalizeMeasurementUnit(projectUnit);
    const primary = new Map<string, number | null>();
    try {
      for (const { row, values } of edits) {
        for (const [unit, entered] of Object.entries(values)) {
          // A size of zero is not a measurement, so it clears the cell.
          const value = typeof entered === 'number' && entered > 0 ? entered : null;
          await controller.save(row.id, unit, value);
          if (unit === primaryUnit) primary.set(row.id, value);
        }
      }
    } catch (error) {
      console.error('Error updating measurement:', error);
      toast({
        title: 'Could not save measurement',
        description: error instanceof Error ? error.message : String(error),
        variant: 'destructive',
      });
    }
    if (primary.size > 0) onPrimarySaved(primary, primaryUnit);
  };

  return (
    <EditableTable
      label="Space measurements"
      columns={columns}
      rows={spaces}
      getRowId={(space) => space.id}
      onEdit={saveEdits}
    />
  );
}
