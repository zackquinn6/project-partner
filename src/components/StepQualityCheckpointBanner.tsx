import { useEffect, useState } from 'react';
import type { Output, WorkflowStep } from '@/interfaces/Project';
import {
  parseQualityGoalColumn,
  DEFAULT_QUALITY_GOAL,
  qualityGoalLabel,
  type QualityGoal,
} from '@/utils/qualityGoal';
import {
  acceptanceGoalForSpace,
  loadRunSpaceConcerns,
} from '@/utils/spaceQualityConcern';
import { resolveOutputAllowance } from '@/utils/outputAllowances';

type StepQualityCheckpointBannerProps = {
  step: WorkflowStep | null | undefined;
  projectRunId: string | null | undefined;
  runGoalRaw: unknown;
  spaceId?: string | null;
};

export function StepQualityCheckpointBanner({
  step,
  projectRunId,
  runGoalRaw,
  spaceId,
}: StepQualityCheckpointBannerProps) {
  const [goal, setGoal] = useState<QualityGoal>(
    () => parseQualityGoalColumn(runGoalRaw) ?? DEFAULT_QUALITY_GOAL,
  );
  const [loadError, setLoadError] = useState<string | null>(null);

  const runGoal = parseQualityGoalColumn(runGoalRaw) ?? DEFAULT_QUALITY_GOAL;

  useEffect(() => {
    let cancelled = false;
    setLoadError(null);
    if (!projectRunId || !spaceId) {
      setGoal(runGoal);
      return;
    }
    void loadRunSpaceConcerns(projectRunId)
      .then((spaces) => {
        if (cancelled) return;
        const space = spaces.find((row) => row.id === spaceId);
        setGoal(acceptanceGoalForSpace(runGoal, space?.quality_concern));
      })
      .catch((e) => {
        console.error(e);
        if (!cancelled) {
          setLoadError(
            e instanceof Error ? e.message : 'Space finish standard could not be loaded.',
          );
        }
      });
    return () => {
      cancelled = true;
    };
  }, [projectRunId, spaceId, runGoal]);

  if (!step) return null;

  const lastChance = step.lastChanceToFix === true;
  const outputs = Array.isArray(step.outputs) ? step.outputs : [];
  const allowanceLines = outputs
    .map((output: Output) => {
      const resolved = resolveOutputAllowance(output, goal, {
        requireByQuality: lastChance || Boolean(output.allowancesByQuality),
      });
      return { output, resolved };
    })
    .filter(
      (row) =>
        row.resolved.status === 'resolved' ||
        row.resolved.status === 'legacy' ||
        row.resolved.status === 'missing',
    );

  if (!lastChance && allowanceLines.length === 0 && !loadError) return null;

  return (
    <div className="rounded-md border border-border bg-muted/30 p-3 space-y-2">
      {lastChance ? (
        <p className="text-sm font-medium">
          Last chance to fix this before the work sets. Check against the{' '}
          {qualityGoalLabel(goal)} allowance now.
        </p>
      ) : null}
      {loadError ? <p className="text-sm text-destructive">{loadError}</p> : null}
      {allowanceLines.map(({ output, resolved }) => (
        <div key={output.id}>
          <p className="text-xs font-medium text-muted-foreground">{output.name}</p>
          {resolved.status === 'missing' ? (
            <p className="text-sm text-destructive">{resolved.error}</p>
          ) : (
            <p className="text-sm">
              {resolved.status === 'resolved' || resolved.status === 'legacy'
                ? resolved.text
                : null}
            </p>
          )}
        </div>
      ))}
    </div>
  );
}
