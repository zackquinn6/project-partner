import { useEffect, useState } from 'react';
import { supabase } from '@/integrations/supabase/client';
import {
  parseQualityGoalColumn,
  DEFAULT_QUALITY_GOAL,
  qualityGoalLabel,
} from '@/utils/qualityGoal';
import {
  contributingQualityProjectIds,
  levelForGoal,
  loadProjectQualityLevelBundles,
} from '@/utils/projectQualityLevels';
import { usableFinishPhotoUrls } from '@/utils/finishPhotoUrls';
import type { Phase } from '@/interfaces/Project';
import type { ProjectRun } from '@/interfaces/ProjectRun';

type PhotoRow = {
  id: string;
  photo_url: string;
  photo_role: string | null;
  caption: string | null;
};

async function signedUrl(path: string): Promise<string> {
  if (path.startsWith('http://') || path.startsWith('https://')) return path;
  const { data, error } = await supabase.storage
    .from('project-photos')
    .createSignedUrl(path, 3600);
  if (error || !data?.signedUrl) {
    throw error ?? new Error('Could not load a project photo.');
  }
  return data.signedUrl;
}

export function ProjectCloseComparison({ projectRun }: { projectRun: ProjectRun }) {
  const [beforeUrl, setBeforeUrl] = useState<string | null>(null);
  const [afterUrl, setAfterUrl] = useState<string | null>(null);
  const [exampleUrls, setExampleUrls] = useState<string[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [missing, setMissing] = useState<string[]>([]);

  const runGoal =
    parseQualityGoalColumn(projectRun.initial_quality_goal) ?? DEFAULT_QUALITY_GOAL;

  useEffect(() => {
    let cancelled = false;
    setError(null);
    setMissing([]);
    void (async () => {
      const { data, error: photoError } = await supabase
        .from('project_run_photos')
        .select('id, photo_url, photo_role, caption')
        .eq('project_run_id', projectRun.id)
        .in('photo_role', ['before', 'after']);
      if (photoError) throw new Error(photoError.message);
      const rows = (data || []) as PhotoRow[];
      const before = rows.find((row) => row.photo_role === 'before');
      const after = rows.find((row) => row.photo_role === 'after');
      const gaps: string[] = [];
      if (!before) gaps.push('before');
      if (!after) gaps.push('after');

      const phases = (Array.isArray(projectRun.phases) ? projectRun.phases : []) as Phase[];
      const ids = contributingQualityProjectIds(projectRun.projectId, phases);
      const bundles = await loadProjectQualityLevelBundles(ids, {
        projectRunId: projectRun.id,
      });
      const examples: string[] = [];
      for (const bundle of bundles) {
        const level = levelForGoal(bundle, runGoal);
        examples.push(...usableFinishPhotoUrls(level?.example_image_urls));
      }

      const nextBefore = before ? await signedUrl(before.photo_url) : null;
      const nextAfter = after ? await signedUrl(after.photo_url) : null;
      if (cancelled) return;
      setBeforeUrl(nextBefore);
      setAfterUrl(nextAfter);
      setExampleUrls(examples);
      setMissing(gaps);
    })().catch((e) => {
      console.error(e);
      if (!cancelled) {
        setError(e instanceof Error ? e.message : 'Close photos could not be loaded.');
      }
    });
    return () => {
      cancelled = true;
    };
  }, [projectRun.id, projectRun.projectId, projectRun.phases, runGoal]);

  return (
    <div className="space-y-4">
      <div>
        <p className="text-sm font-medium">
          Before and after, against the {qualityGoalLabel(runGoal)} finish
        </p>
      </div>
      {error ? <p className="text-sm text-destructive">{error}</p> : null}
      {missing.length > 0 ? (
        <p className="text-sm text-destructive">
          {missing.includes('before') && missing.includes('after')
            ? 'Before and after photos are missing. Tag one photo as Before at the first work step and one as After here.'
            : missing.includes('before')
              ? 'A Before photo is missing. Tag a photo from the first work step as Before.'
              : 'An After photo is missing. Tag a photo of the finished work as After.'}
        </p>
      ) : null}
      <div className="grid gap-3 sm:grid-cols-2">
        <div>
          <p className="text-xs font-medium text-muted-foreground mb-1">Before</p>
          {beforeUrl ? (
            <img src={beforeUrl} alt="" className="w-full rounded object-cover max-h-56" />
          ) : (
            <p className="text-sm text-muted-foreground">No before photo</p>
          )}
        </div>
        <div>
          <p className="text-xs font-medium text-muted-foreground mb-1">After</p>
          {afterUrl ? (
            <img src={afterUrl} alt="" className="w-full rounded object-cover max-h-56" />
          ) : (
            <p className="text-sm text-muted-foreground">No after photo</p>
          )}
        </div>
      </div>
      {exampleUrls.length > 0 ? (
        <div>
          <p className="text-xs font-medium text-muted-foreground mb-1">
            Chosen finish examples
          </p>
          <div className="flex flex-wrap gap-2">
            {exampleUrls.map((url) => (
              <img key={url} src={url} alt="" className="h-24 w-32 rounded object-cover" />
            ))}
          </div>
        </div>
      ) : (
        <p className="text-sm text-destructive">
          Finish example photos for {qualityGoalLabel(runGoal)} are missing.
        </p>
      )}
    </div>
  );
}
