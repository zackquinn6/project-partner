import { useEffect, useMemo, useState } from 'react';
import { Label } from '@/components/ui/label';
import { RadioGroup, RadioGroupItem } from '@/components/ui/radio-group';
import { cn } from '@/lib/utils';
import {
  QUALITY_GOAL_OPTIONS,
  qualityGoalLabel,
  type QualityGoal,
} from '@/utils/qualityGoal';
import {
  contributingQualityProjectIds,
  levelForGoal,
  loadProjectQualityLevelBundles,
  type ProjectQualityLevelsBundle,
} from '@/utils/projectQualityLevels';
import { usableFinishPhotoUrls } from '@/utils/finishPhotoUrls';
import {
  loadRunSpaceConcerns,
  saveSpaceQualityConcern,
  spaceConcernRequiresHigherRunGoal,
  type RunSpaceConcern,
} from '@/utils/spaceQualityConcern';
import type { Phase } from '@/interfaces/Project';
import { toast } from 'sonner';

type SpaceQualityConcernPanelProps = {
  projectRunId: string;
  hostProjectId: string | null | undefined;
  phases: Phase[] | null | undefined;
  runGoal: QualityGoal;
};

export function SpaceQualityConcernPanel({
  projectRunId,
  hostProjectId,
  phases,
  runGoal,
}: SpaceQualityConcernPanelProps) {
  const [spaces, setSpaces] = useState<RunSpaceConcern[]>([]);
  const [bundles, setBundles] = useState<ProjectQualityLevelsBundle[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [savingId, setSavingId] = useState<string | null>(null);

  const projectIds = useMemo(
    () => contributingQualityProjectIds(hostProjectId, phases),
    [hostProjectId, phases],
  );

  useEffect(() => {
    let cancelled = false;
    setError(null);
    void Promise.all([
      loadRunSpaceConcerns(projectRunId),
      loadProjectQualityLevelBundles(projectIds, { projectRunId }),
    ])
      .then(([spaceRows, levelRows]) => {
        if (cancelled) return;
        setSpaces(spaceRows);
        setBundles(levelRows);
      })
      .catch((e) => {
        console.error(e);
        if (!cancelled) {
          setError(e instanceof Error ? e.message : 'Space finish standards could not be loaded.');
          setSpaces([]);
          setBundles([]);
        }
      });
    return () => {
      cancelled = true;
    };
  }, [projectRunId, projectIds.join('|')]);

  const requiredGoal = spaceConcernRequiresHigherRunGoal(runGoal, spaces);
  const hostBundle = bundles.find((b) => b.projectId === hostProjectId) ?? bundles[0];

  const photosFor = (goal: QualityGoal): string[] => {
    const urls: string[] = [];
    for (const bundle of bundles) {
      const level = levelForGoal(bundle, goal);
      urls.push(...usableFinishPhotoUrls(level?.example_image_urls));
    }
    return urls;
  };

  const onConcern = async (spaceId: string, value: string) => {
    const option = QUALITY_GOAL_OPTIONS.find((o) => o.value === value);
    if (!option) return;
    setSavingId(spaceId);
    try {
      await saveSpaceQualityConcern(spaceId, option.value);
      setSpaces((prev) =>
        prev.map((space) =>
          space.id === spaceId ? { ...space, quality_concern: option.value } : space,
        ),
      );
    } catch (e) {
      console.error(e);
      toast.error('Failed to save the finish standard for this space');
    } finally {
      setSavingId(null);
    }
  };

  if (error) {
    return <p className="text-sm text-destructive">{error}</p>;
  }

  if (spaces.length === 0) {
    return (
      <p className="text-sm text-muted-foreground">
        This run has no spaces yet. Add spaces in Scope before setting a finish standard per room.
      </p>
    );
  }

  return (
    <div className="space-y-4">
      <div>
        <p className="text-sm font-medium">Finish that would bother you in a year</p>
        <p className="text-xs text-muted-foreground">
          Each space can use a lower bar than the run. A tighter bar requires raising the run quality goal.
        </p>
      </div>

      {requiredGoal ? (
        <p className="text-sm text-destructive">
          A space asks for {qualityGoalLabel(requiredGoal)}. Raise the run quality goal to{' '}
          {qualityGoalLabel(requiredGoal)} before work uses that bar.
        </p>
      ) : null}

      {spaces.map((space) => (
        <div key={space.id} className="space-y-3 rounded-md border bg-muted/20 p-3">
          <p className="text-sm font-medium">{space.space_name}</p>
          <RadioGroup
            value={space.quality_concern ?? ''}
            onValueChange={(value) => void onConcern(space.id, value)}
            disabled={savingId === space.id}
            className="grid gap-2"
          >
            {QUALITY_GOAL_OPTIONS.map((option) => {
              const photos = photosFor(option.value);
              return (
                <Label
                  key={option.value}
                  htmlFor={`space-concern-${space.id}-${option.value}`}
                  className={cn(
                    'flex cursor-pointer flex-col gap-2 rounded-md border p-2',
                    space.quality_concern === option.value
                      ? 'border-primary bg-primary/10'
                      : 'border-border bg-background',
                  )}
                >
                  <span className="flex items-center gap-2 text-sm font-medium">
                    <RadioGroupItem
                      value={option.value}
                      id={`space-concern-${space.id}-${option.value}`}
                    />
                    {option.label}
                  </span>
                  {photos.length > 0 ? (
                    <div className="flex flex-wrap gap-2">
                      {photos.map((url) => (
                        <img
                          key={url}
                          src={url}
                          alt=""
                          className="h-20 w-28 rounded object-cover"
                        />
                      ))}
                    </div>
                  ) : (
                    <p className="text-xs text-destructive">
                      Finish photos for {option.label} are missing
                      {hostBundle ? ` on ${hostBundle.projectName}` : ''}.
                    </p>
                  )}
                </Label>
              );
            })}
          </RadioGroup>
        </div>
      ))}
    </div>
  );
}
