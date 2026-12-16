-- Schema: Scope custom-work example starters (title + detail).
-- ASCII only. No em dashes.
-- RLS: column on existing projects / project_runs tables (existing policies apply).

ALTER TABLE public.projects
  ADD COLUMN IF NOT EXISTS custom_work_examples jsonb;

ALTER TABLE public.project_runs
  ADD COLUMN IF NOT EXISTS custom_work_examples jsonb;

ALTER TABLE public.projects
  DROP CONSTRAINT IF EXISTS projects_custom_work_examples_is_array;

ALTER TABLE public.projects
  ADD CONSTRAINT projects_custom_work_examples_is_array
  CHECK (custom_work_examples IS NULL OR jsonb_typeof(custom_work_examples) = 'array');

ALTER TABLE public.project_runs
  DROP CONSTRAINT IF EXISTS project_runs_custom_work_examples_is_array;

ALTER TABLE public.project_runs
  ADD CONSTRAINT project_runs_custom_work_examples_is_array
  CHECK (custom_work_examples IS NULL OR jsonb_typeof(custom_work_examples) = 'array');

COMMENT ON COLUMN public.projects.custom_work_examples IS
  'Scope custom-work starters: jsonb array of {id, title, detail, display_order}. Null or empty means no examples.';

COMMENT ON COLUMN public.project_runs.custom_work_examples IS
  'Snapshot of template custom_work_examples at run create.';
