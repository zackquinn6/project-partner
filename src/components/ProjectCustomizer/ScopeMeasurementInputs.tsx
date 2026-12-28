import React, { useEffect, useState } from 'react';
import { Input } from '../ui/input';
import { Label } from '../ui/label';
import { toast } from '@/components/ui/use-toast';
import type { ScopeMeasurementsController } from '@/hooks/useScopeMeasurements';
import {
  normalizeMeasurementUnit,
  readSpaceMeasurement,
  scopeMeasurementInputId,
  type ScopeMeasurement,
} from '@/utils/scopeMeasurements';

interface Props {
  spaceId: string;
  spaceName: string;
  measurements: readonly ScopeMeasurement[];
  controller: ScopeMeasurementsController;
  projectUnit: string | null;
  location: 'scope' | 'spaces';
  onPrimarySaved?: (spaceId: string, unit: string, value: number | null) => void;
}

function MeasurementInput({
  id,
  ariaLabel,
  value,
  disabled,
  onSave,
}: {
  id: string;
  ariaLabel: string;
  value: number | null;
  disabled: boolean;
  onSave: (value: number | null) => void;
}) {
  const [draft, setDraft] = useState<string | null>(null);

  useEffect(() => {
    setDraft(null);
  }, [id]);

  return (
    <Input
      id={id}
      type="text"
      inputMode="decimal"
      required
      aria-label={ariaLabel}
      aria-invalid={!disabled && value === null}
      disabled={disabled}
      value={draft !== null ? draft : value === null ? '' : String(value)}
      onChange={(e) => {
        const raw = e.target.value;
        if (raw !== '' && !(raw.length <= 6 && /^\d*\.?\d*$/.test(raw))) return;
        setDraft(raw);
        const parsed = Number(raw);
        onSave(raw !== '' && Number.isFinite(parsed) && parsed > 0 ? parsed : null);
      }}
      onBlur={() => setDraft(null)}
      className="w-24 h-8 text-sm text-center"
      maxLength={6}
    />
  );
}

export function ScopeMeasurementInputs({
  spaceId,
  spaceName,
  measurements,
  controller,
  projectUnit,
  location,
  onPrimarySaved,
}: Props) {
  if (measurements.length === 0) return null;
  const space = controller.spaces.find((s) => s.id === spaceId);

  return (
    <div className="space-y-2">
      {controller.error && (
        <p role="alert" className="text-xs text-destructive">{controller.error}</p>
      )}
      <div className="grid gap-3 sm:grid-cols-2">
        {measurements.map((measurement) => {
          const baseId = scopeMeasurementInputId(spaceId, measurement.unit);
          const id = location === 'scope' ? baseId : `${baseId}-spaces`;
          const value = space ? readSpaceMeasurement(space, measurement.unit) : null;
          return (
            <div key={measurement.unit}>
              <Label htmlFor={id} className="text-xs font-medium mb-1 block">
                {measurement.label} *
              </Label>
              <div className="flex items-center gap-2">
                <MeasurementInput
                  id={id}
                  ariaLabel={`${spaceName}: ${measurement.label} (${measurement.unit})`}
                  value={value}
                  disabled={!space || controller.loading}
                  onSave={(next) => {
                    void controller
                      .save(spaceId, measurement.unit, next)
                      .then(() => {
                        if (
                          onPrimarySaved &&
                          projectUnit &&
                          normalizeMeasurementUnit(projectUnit) === measurement.unit
                        ) {
                          onPrimarySaved(spaceId, measurement.unit, next);
                        }
                      })
                      .catch((error) => {
                        console.error('Error updating measurement:', error);
                        toast({
                          title: 'Could not save measurement',
                          description: error?.message ? String(error.message) : String(error),
                          variant: 'destructive',
                        });
                      });
                  }}
                />
                <span className="text-xs text-muted-foreground">{measurement.unit}</span>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
