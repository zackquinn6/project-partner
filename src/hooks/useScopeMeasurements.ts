import { useCallback, useEffect, useRef, useState } from 'react';
import { supabase } from '@/integrations/supabase/client';
import type { Phase } from '@/interfaces/Project';
import {
  normalizeMeasurementUnit,
  sizingRecord,
  type MeasurementSpace,
} from '@/utils/scopeMeasurements';

function loadErrorMessage(error: unknown): string {
  if (error instanceof Error && error.message) return error.message;
  if (error && typeof error === 'object' && 'message' in error) {
    const message = (error as { message?: unknown }).message;
    if (typeof message === 'string' && message.trim() !== '') return message;
  }
  throw error instanceof Error ? error : new Error(String(error));
}

export async function fetchMeasurementSpaces(projectRunId: string): Promise<MeasurementSpace[]> {
  const { data, error } = await supabase
    .from('project_run_spaces')
    .select('id, space_name, scale_value, scale_unit, sizing_by_unit')
    .eq('project_run_id', projectRunId)
    .order('priority', { ascending: true, nullsFirst: false } as any);
  if (error) throw error;
  return data;
}

/** Measurement inputs use the phase names already stored on the run. */
export async function fetchMeasurementLabels(
  _phases: readonly Phase[]
): Promise<Record<string, string>> {
  return {};
}

export interface ScopeMeasurementsController {
  spaces: MeasurementSpace[];
  labels: Record<string, string>;
  loading: boolean;
  error: string | null;
  save: (spaceId: string, unit: string, value: number | null) => Promise<void>;
  flush: () => Promise<void>;
  reload: () => Promise<void>;
}

export function useScopeMeasurements(input: {
  projectRunId: string | undefined;
  enabled: boolean;
  phases: readonly Phase[];
  projectUnit: string | null;
  spaceIds: string;
}): ScopeMeasurementsController {
  const { projectRunId, enabled, phases, projectUnit, spaceIds } = input;
  const [spaces, setSpaces] = useState<MeasurementSpace[]>([]);
  const [labels, setLabels] = useState<Record<string, string>>({});
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const queue = useRef<Promise<void>>(Promise.resolve());
  const writeError = useRef<unknown>(null);
  const phaseKey = phases.map((p) => `${p.id}:${p.sourcePhaseId ?? ''}`).join(',');

  const reload = useCallback(async () => {
    if (!projectRunId) return;
    try {
      await queue.current;
      const [rows, nextLabels] = await Promise.all([
        fetchMeasurementSpaces(projectRunId),
        fetchMeasurementLabels(phases),
      ]);
      setSpaces(rows);
      setLabels(nextLabels);
      setError(null);
    } catch (e) {
      setError(loadErrorMessage(e));
    } finally {
      setLoading(false);
    }
  }, [projectRunId, phases]);

  useEffect(() => {
    if (!enabled || !projectRunId) return;
    setLoading(true);
    void reload();
  }, [enabled, projectRunId, reload, spaceIds, phaseKey]);

  const save = useCallback(
    (spaceId: string, unit: string, value: number | null): Promise<void> => {
      const normalized = normalizeMeasurementUnit(unit);
      const apply = (space: MeasurementSpace): MeasurementSpace => {
        const sizing = sizingRecord(space.sizing_by_unit);
        // Preserve a legacy primary measurement before writing another unit.
        if (
          Object.keys(sizing).length === 0 &&
          space.scale_unit &&
          space.scale_value != null
        ) {
          sizing[`per ${normalizeMeasurementUnit(space.scale_unit)}`] = space.scale_value;
        }
        for (const key of Object.keys(sizing)) {
          if (normalizeMeasurementUnit(key) === normalized) delete sizing[key];
        }
        if (value !== null) sizing[`per ${normalized}`] = value;

        const next: MeasurementSpace = { ...space, sizing_by_unit: sizing };
        if (projectUnit && normalizeMeasurementUnit(projectUnit) === normalized) {
          next.scale_value = value;
          next.scale_unit = `per ${normalized}`;
        } else if (space.scale_unit && normalizeMeasurementUnit(space.scale_unit) === normalized) {
          next.scale_value = value;
        }
        return next;
      };

      setSpaces((prev) => prev.map((s) => (s.id === spaceId ? apply(s) : s)));

      const task = queue.current.then(async () => {
        const { data, error: readError } = await supabase
          .from('project_run_spaces')
          .select('id, space_name, scale_value, scale_unit, sizing_by_unit')
          .eq('id', spaceId)
          .single();
        if (readError) throw readError;
        const next = apply(data);
        const { error: updateError } = await supabase
          .from('project_run_spaces')
          .update({
            sizing_by_unit: next.sizing_by_unit as any,
            scale_value: next.scale_value,
            scale_unit: next.scale_unit,
          })
          .eq('id', spaceId);
        if (updateError) throw updateError;
        writeError.current = null;
      });
      queue.current = task.catch((e) => {
        writeError.current = e;
        setError(loadErrorMessage(e));
      });
      return task;
    },
    [projectUnit]
  );

  const flush = useCallback(async () => {
    await queue.current;
    if (writeError.current) throw writeError.current;
  }, []);

  return { spaces, labels, loading, error, save, flush, reload };
}
