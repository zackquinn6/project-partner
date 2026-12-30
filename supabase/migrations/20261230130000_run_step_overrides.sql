-- Homeowner entries for one project run. Existing project_runs row level security covers these columns.

ALTER TABLE public.project_runs
  ADD COLUMN IF NOT EXISTS step_hours_overrides jsonb,
  ADD COLUMN IF NOT EXISTS step_completion_percentages jsonb,
  ADD COLUMN IF NOT EXISTS output_check_results jsonb;

COMMENT ON COLUMN public.project_runs.step_hours_overrides IS
  'Planned hours set by the homeowner. Keys are step id, or step id:space id when work repeats per space. A missing key uses the calculated hours.';

COMMENT ON COLUMN public.project_runs.step_completion_percentages IS
  'Percent complete (0-100) by step id for steps in progress. A missing key means no percent was reported.';

COMMENT ON COLUMN public.project_runs.output_check_results IS
  'Measured value and notes for quality outputs. Keys are step id, space id or global, and output id, joined with colons.';
