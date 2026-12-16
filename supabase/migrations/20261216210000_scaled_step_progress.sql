-- Ensure scaled_step_progress exists for per-space progress reporting.
-- ASCII only. No em dashes.
-- Root cause: Report Progress queries this table; it was missing or had broken admin RLS.

CREATE TABLE IF NOT EXISTS public.scaled_step_progress (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  project_run_id uuid NOT NULL REFERENCES public.project_runs(id) ON DELETE CASCADE,
  step_id text NOT NULL,
  space_id uuid NOT NULL REFERENCES public.project_run_spaces(id) ON DELETE CASCADE,
  progress_percentage integer NOT NULL DEFAULT 0
    CHECK (progress_percentage >= 0 AND progress_percentage <= 100),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (project_run_id, step_id, space_id)
);

CREATE INDEX IF NOT EXISTS idx_scaled_step_progress_project_run_id
  ON public.scaled_step_progress (project_run_id);
CREATE INDEX IF NOT EXISTS idx_scaled_step_progress_step_id
  ON public.scaled_step_progress (step_id);
CREATE INDEX IF NOT EXISTS idx_scaled_step_progress_space_id
  ON public.scaled_step_progress (space_id);

ALTER TABLE public.scaled_step_progress ENABLE ROW LEVEL SECURITY;

-- Drop legacy policies (including any that call removed is_admin(uuid)).
DROP POLICY IF EXISTS "Users can view their own step progress" ON public.scaled_step_progress;
DROP POLICY IF EXISTS "Users can insert their own step progress" ON public.scaled_step_progress;
DROP POLICY IF EXISTS "Users can update their own step progress" ON public.scaled_step_progress;
DROP POLICY IF EXISTS "Users can delete their own step progress" ON public.scaled_step_progress;
DROP POLICY IF EXISTS "Admins can manage all step progress" ON public.scaled_step_progress;
DROP POLICY IF EXISTS scaled_step_progress_select_own ON public.scaled_step_progress;
DROP POLICY IF EXISTS scaled_step_progress_insert_own ON public.scaled_step_progress;
DROP POLICY IF EXISTS scaled_step_progress_update_own ON public.scaled_step_progress;
DROP POLICY IF EXISTS scaled_step_progress_delete_own ON public.scaled_step_progress;
DROP POLICY IF EXISTS scaled_step_progress_admin_all ON public.scaled_step_progress;

CREATE POLICY scaled_step_progress_select_own
  ON public.scaled_step_progress
  FOR SELECT
  TO authenticated
  USING (
    EXISTS (
      SELECT 1
      FROM public.project_runs pr
      WHERE pr.id = scaled_step_progress.project_run_id
        AND pr.user_id = auth.uid()
    )
    OR coalesce(public.is_caller_admin(), false)
  );

CREATE POLICY scaled_step_progress_insert_own
  ON public.scaled_step_progress
  FOR INSERT
  TO authenticated
  WITH CHECK (
    EXISTS (
      SELECT 1
      FROM public.project_runs pr
      WHERE pr.id = scaled_step_progress.project_run_id
        AND pr.user_id = auth.uid()
    )
    OR coalesce(public.is_caller_admin(), false)
  );

CREATE POLICY scaled_step_progress_update_own
  ON public.scaled_step_progress
  FOR UPDATE
  TO authenticated
  USING (
    EXISTS (
      SELECT 1
      FROM public.project_runs pr
      WHERE pr.id = scaled_step_progress.project_run_id
        AND pr.user_id = auth.uid()
    )
    OR coalesce(public.is_caller_admin(), false)
  )
  WITH CHECK (
    EXISTS (
      SELECT 1
      FROM public.project_runs pr
      WHERE pr.id = scaled_step_progress.project_run_id
        AND pr.user_id = auth.uid()
    )
    OR coalesce(public.is_caller_admin(), false)
  );

CREATE POLICY scaled_step_progress_delete_own
  ON public.scaled_step_progress
  FOR DELETE
  TO authenticated
  USING (
    EXISTS (
      SELECT 1
      FROM public.project_runs pr
      WHERE pr.id = scaled_step_progress.project_run_id
        AND pr.user_id = auth.uid()
    )
    OR coalesce(public.is_caller_admin(), false)
  );

GRANT SELECT, INSERT, UPDATE, DELETE ON public.scaled_step_progress TO authenticated;

COMMENT ON TABLE public.scaled_step_progress IS
  'Per-space progress percentages for scaled workflow steps (Report Progress).';
