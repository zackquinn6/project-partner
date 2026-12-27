import React, { useEffect, useMemo, useState } from 'react';
import type { Phase } from '@/interfaces/Project';
import {
  qualityGoalBelow,
  qualityGoalLabel,
  type QualityGoal,
} from '@/utils/qualityGoal';
import {
  contributingQualityProjectIds,
  levelForGoal,
  loadProjectQualityLevelBundles,
  type ProjectQualityLevelsBundle,
} from '@/utils/projectQualityLevels';
import { computeQualityRungCost, type QualityRungCost } from '@/utils/qualityRungCost';
import { usableFinishPhotoUrls } from '@/utils/finishPhotoUrls';
import { useAuth } from '@/contexts/AuthContext';
import { cn } from '@/lib/utils';

type QualityGoalImpactPanelProps = {
  draftGoal: QualityGoal;
  hostProjectId: string | null | undefined;
  phases: Phase[] | null | undefined;
  /** When set, prefer frozen project_run_quality_levels over live catalog rows. */
  projectRunId?: string | null;
  className?: string;
};

export function QualityGoalImpactPanel({
  draftGoal,
  hostProjectId,
  phases,
  projectRunId,
  className,
}: QualityGoalImpactPanelProps) {
  const { user } = useAuth();
  const [bundles, setBundles] = useState<ProjectQualityLevelsBundle[]>([]);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [rungCost, setRungCost] = useState<QualityRungCost | null>(null);
  const [rungCostError, setRungCostError] = useState<string | null>(null);

  const projectIds = useMemo(
    () => contributingQualityProjectIds(hostProjectId, phases),
    [hostProjectId, phases],
  );

  useEffect(() => {
    let cancelled = false;
    setRungCost(null);
    setRungCostError(null);
    if (!qualityGoalBelow(draftGoal)) return;
    void computeQualityRungCost({
      phases,
      draftGoal,
      projectRunId,
      userId: user?.id,
    })
      .then((cost) => {
        if (!cancelled) setRungCost(cost);
      })
      .catch((e) => {
        console.error(e);
        if (!cancelled) {
          setRungCostError(
            e instanceof Error ? e.message : 'Cost of this quality level could not be computed.',
          );
        }
      });
    return () => {
      cancelled = true;
    };
  }, [draftGoal, phases, projectRunId, user?.id]);

  useEffect(() => {
    let cancelled = false;
    if (projectIds.length === 0 && !projectRunId) {
      setBundles([]);
      setLoadError(null);
      return;
    }

    setLoading(true);
    setLoadError(null);
    void loadProjectQualityLevelBundles(projectIds, { projectRunId })
      .then((rows) => {
        if (!cancelled) setBundles(rows);
      })
      .catch((e) => {
        console.error(e);
        if (!cancelled) {
          setLoadError('Quality impact content could not be loaded.');
          setBundles([]);
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [projectIds.join('|'), projectRunId]);

  const lowerGoal = qualityGoalBelow(draftGoal);
  const draftLabel = qualityGoalLabel(draftGoal);

  return (
    <div className={cn('space-y-4 rounded-md border border-border bg-muted/30 p-3', className)}>
      <div>
        <p className="text-sm font-medium">What {draftLabel} means</p>
        <p className="text-xs text-muted-foreground">
          Outcome and process for this choice
          {lowerGoal ? `, compared with ${qualityGoalLabel(lowerGoal)}` : ''}.
        </p>
      </div>

      {loading ? (
        <p className="text-sm text-muted-foreground">Loading impact details…</p>
      ) : null}
      {loadError ? <p className="text-sm text-destructive">{loadError}</p> : null}

      {!loading && !loadError && bundles.length === 0 ? (
        <p className="text-sm text-muted-foreground">
          No quality-impact content is authored for the projects in this run yet.
        </p>
      ) : null}

      {bundles.map((bundle) => {
        const level = levelForGoal(bundle, draftGoal);
        const lowerLevel = lowerGoal ? levelForGoal(bundle, lowerGoal) : undefined;
        const missing = !level && bundle.levels.length === 0;

        return (
          <div key={bundle.projectId} className="space-y-2 border-t border-border pt-3 first:border-t-0 first:pt-0">
            <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
              {bundle.projectName}
            </p>
            {missing ? (
              <p className="text-sm text-muted-foreground">
                No quality levels authored for this source project.
              </p>
            ) : null}
            {level ? (
              <div className="space-y-2">
                <div>
                  <p className="text-xs font-medium text-muted-foreground">Outcome</p>
                  <p className="text-sm">{level.outcome_summary}</p>
                </div>
                <div>
                  <p className="text-xs font-medium text-muted-foreground">Process</p>
                  <p className="text-sm">{level.process_summary}</p>
                </div>
                {level.vs_lower_summary ? (
                  <div>
                    <p className="text-xs font-medium text-muted-foreground">
                      vs {lowerGoal ? qualityGoalLabel(lowerGoal) : 'lower'}
                    </p>
                    <p className="text-sm">{level.vs_lower_summary}</p>
                  </div>
                ) : null}
                {lowerLevel && draftGoal !== 'good' ? (
                  <div className="rounded-md bg-background/80 p-2">
                    <p className="text-xs font-medium text-muted-foreground">
                      If you choose {qualityGoalLabel(lowerGoal!)} instead
                    </p>
                    <p className="text-sm">{lowerLevel.outcome_summary}</p>
                    {usableFinishPhotoUrls(lowerLevel.example_image_urls)[0] ? (
                      <img
                        src={usableFinishPhotoUrls(lowerLevel.example_image_urls)[0]}
                        alt=""
                        className="mt-2 max-h-32 w-full rounded object-cover"
                      />
                    ) : (
                      <p className="mt-2 text-xs text-destructive">
                        Finish photos for {qualityGoalLabel(lowerGoal!)} are missing.
                      </p>
                    )}
                  </div>
                ) : null}
                {usableFinishPhotoUrls(level.example_image_urls).length > 0 ? (
                  <div className="flex flex-wrap gap-2">
                    {usableFinishPhotoUrls(level.example_image_urls).map((url) => (
                      <img
                        key={url}
                        src={url}
                        alt=""
                        className="h-24 w-32 rounded object-cover"
                      />
                    ))}
                  </div>
                ) : (
                  <p className="text-xs text-destructive">
                    Finish photos for {draftLabel} are missing.
                  </p>
                )}
              </div>
            ) : !missing ? (
              <p className="text-sm text-muted-foreground">
                No {draftLabel} row for this source.
              </p>
            ) : null}
          </div>
        );
      })}

      {lowerGoal ? (
        <div className="border-t border-border pt-3 space-y-2">
          <p className="text-xs font-medium text-muted-foreground">
            Cost of {draftLabel} vs {qualityGoalLabel(lowerGoal)}
          </p>
          {rungCostError ? (
            <p className="text-sm text-destructive">{rungCostError}</p>
          ) : null}
          {rungCost ? (
            <div className="space-y-1 text-sm">
              <p>{rungCost.hours.toFixed(1)} extra hours</p>
              {rungCost.dollarsError ? (
                <p className="text-destructive">{rungCost.dollarsError}</p>
              ) : rungCost.dollars == null ? (
                <p className="text-destructive">Extra material cost could not be computed.</p>
              ) : (
                <p>${rungCost.dollars.toFixed(2)} extra materials</p>
              )}
              {rungCost.difficultyNotes.map((note) => (
                <p key={note}>{note}</p>
              ))}
              {rungCost.extraStepTitles.length > 0 ? (
                <ul className="mt-1 list-disc space-y-1 pl-5">
                  {rungCost.extraStepTitles.map((title) => (
                    <li key={title}>{title}</li>
                  ))}
                </ul>
              ) : (
                <p>No extra steps versus {qualityGoalLabel(lowerGoal)}.</p>
              )}
            </div>
          ) : !rungCostError ? (
            <p className="text-sm text-muted-foreground">Computing hours, materials, and difficulty…</p>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
