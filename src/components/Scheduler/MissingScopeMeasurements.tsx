import { useEffect, useMemo, useState } from 'react';
import type { ProjectRun } from '@/interfaces/ProjectRun';
import { fetchMeasurementLabels } from '@/hooks/useScopeMeasurements';
import { parseCustomizationDecisions } from '@/utils/customizationDecisions';
import { parsePhasesJson } from '@/utils/workflowDecisionDetails';
import {
  findMissingScopeMeasurements,
  savedRunScopeMeasurements,
  type MeasurementSpace,
  type MissingScopeMeasurement,
  type ScopeMeasurementTarget,
} from '@/utils/scopeMeasurements';

export function MissingScopeMeasurements({
  projectRun,
  spaces,
  projectUnit,
  onOpenMeasurement,
}: {
  projectRun: ProjectRun;
  spaces: readonly MeasurementSpace[];
  projectUnit: string | null;
  onOpenMeasurement: (target: ScopeMeasurementTarget) => void;
}) {
  const phases = useMemo(() => parsePhasesJson(projectRun.phases), [projectRun.phases]);
  const [labels, setLabels] = useState<Record<string, string> | null>(null);
  const [labelError, setLabelError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    setLabels(null);
    setLabelError(null);
    void fetchMeasurementLabels(phases)
      .then((next) => {
        if (!cancelled) setLabels(next);
      })
      .catch((e) => {
        if (!cancelled) setLabelError(e instanceof Error ? e.message : String(e));
      });
    return () => {
      cancelled = true;
    };
  }, [phases]);

  const result = useMemo((): { missing: MissingScopeMeasurement[]; error: string | null } => {
    if (labelError) return { missing: [], error: labelError };
    if (labels === null) return { missing: [], error: null };
    try {
      const customization = parseCustomizationDecisions(projectRun.customization_decisions);
      return {
        missing: findMissingScopeMeasurements(spaces, (spaceId) =>
          savedRunScopeMeasurements(phases, projectUnit, customization, spaceId, labels)
        ),
        error: null,
      };
    } catch (e) {
      return { missing: [], error: e instanceof Error ? e.message : String(e) };
    }
  }, [labelError, labels, phases, projectRun.customization_decisions, projectUnit, spaces]);

  const error = result.error;
  if (error) {
    return <p role="alert" className="px-4 py-2 text-sm text-destructive md:px-6">{error}</p>;
  }
  if (labels === null || result.missing.length === 0) return null;

  return (
    <div className="mx-4 my-2 rounded-md border border-warning bg-warning-soft/10 px-3 py-2 text-sm md:mx-6">
      <ul className="space-y-1">
        {result.missing.map((m) => (
          <li key={`${m.spaceId}:${m.unit}`}>
            <button
              type="button"
              className="text-left text-primary underline underline-offset-2"
              onClick={() => onOpenMeasurement({ spaceId: m.spaceId, unit: m.unit })}
            >
              {m.spaceName ? `${m.spaceName}: ` : ''}
              {m.label} ({m.unit}) is missing
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}
