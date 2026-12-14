-- Schema: structured Match challenge items (title + learn-more detail).
-- ASCII only. No em dashes.
-- RLS: column on existing projects / project_runs tables (existing policies apply).

ALTER TABLE public.projects
  ADD COLUMN IF NOT EXISTS project_challenge_items jsonb;

ALTER TABLE public.project_runs
  ADD COLUMN IF NOT EXISTS project_challenge_items jsonb;

ALTER TABLE public.projects
  DROP CONSTRAINT IF EXISTS projects_project_challenge_items_is_array;

ALTER TABLE public.projects
  ADD CONSTRAINT projects_project_challenge_items_is_array
  CHECK (project_challenge_items IS NULL OR jsonb_typeof(project_challenge_items) = 'array');

ALTER TABLE public.project_runs
  DROP CONSTRAINT IF EXISTS project_runs_project_challenge_items_is_array;

ALTER TABLE public.project_runs
  ADD CONSTRAINT project_runs_project_challenge_items_is_array
  CHECK (project_challenge_items IS NULL OR jsonb_typeof(project_challenge_items) = 'array');

COMMENT ON COLUMN public.projects.project_challenge_items IS
  'Match challenge bullets: jsonb array of {id, title, detail, display_order}. Null or empty means no Match bullets.';

COMMENT ON COLUMN public.project_runs.project_challenge_items IS
  'Snapshot of template project_challenge_items at run create.';
