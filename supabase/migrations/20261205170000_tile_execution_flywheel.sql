-- Tile-first execution flywheel: actuals, aggregates (P50/P80/SoK), schedule snapshots, learning proposals.
-- RLS enabled with policies in this same migration.

-- Normalized step actuals from completed Tile runtimes
CREATE TABLE IF NOT EXISTS public.tile_step_duration_actuals (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  project_run_id uuid NOT NULL REFERENCES public.project_runs (id) ON DELETE CASCADE,
  template_project_id uuid NOT NULL REFERENCES public.projects (id) ON DELETE CASCADE,
  template_step_id text NOT NULL,
  user_id uuid NOT NULL REFERENCES auth.users (id) ON DELETE CASCADE,
  actual_hours double precision NOT NULL CHECK (actual_hours > 0),
  normalized_hours double precision NOT NULL CHECK (normalized_hours > 0),
  scale_value double precision NOT NULL DEFAULT 1,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS tile_step_duration_actuals_template_step_idx
  ON public.tile_step_duration_actuals (template_project_id, template_step_id);

CREATE INDEX IF NOT EXISTS tile_step_duration_actuals_run_idx
  ON public.tile_step_duration_actuals (project_run_id);

ALTER TABLE public.tile_step_duration_actuals ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS tile_step_duration_actuals_select_own ON public.tile_step_duration_actuals;
CREATE POLICY tile_step_duration_actuals_select_own ON public.tile_step_duration_actuals
  FOR SELECT TO authenticated
  USING (user_id = auth.uid() OR public.is_caller_admin());

DROP POLICY IF EXISTS tile_step_duration_actuals_insert_own ON public.tile_step_duration_actuals;
CREATE POLICY tile_step_duration_actuals_insert_own ON public.tile_step_duration_actuals
  FOR INSERT TO authenticated
  WITH CHECK (
    user_id = auth.uid()
    AND EXISTS (
      SELECT 1 FROM public.project_runs pr
      WHERE pr.id = project_run_id AND pr.user_id = auth.uid()
    )
  );

DROP POLICY IF EXISTS tile_step_duration_actuals_admin_all ON public.tile_step_duration_actuals;
CREATE POLICY tile_step_duration_actuals_admin_all ON public.tile_step_duration_actuals
  FOR ALL TO authenticated
  USING (public.is_caller_admin())
  WITH CHECK (public.is_caller_admin());

-- Aggregate P20/P50/P80 + SoK per Tile template step (catalog-readable for scheduling blend)
CREATE TABLE IF NOT EXISTS public.tile_step_duration_stats (
  template_project_id uuid NOT NULL REFERENCES public.projects (id) ON DELETE CASCADE,
  template_step_id text NOT NULL,
  sample_size integer NOT NULL DEFAULT 0,
  p20_hours double precision,
  p50_hours double precision,
  p80_hours double precision,
  p90_hours double precision,
  sok_level text NOT NULL DEFAULT 'low' CHECK (sok_level IN ('low', 'medium', 'high')),
  sok_weight double precision NOT NULL DEFAULT 0,
  rework_count integer NOT NULL DEFAULT 0,
  stuck_count integer NOT NULL DEFAULT 0,
  completion_count integer NOT NULL DEFAULT 0,
  proposed_low double precision,
  proposed_medium double precision,
  proposed_high double precision,
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (template_project_id, template_step_id)
);

ALTER TABLE public.tile_step_duration_stats ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS tile_step_duration_stats_select_auth ON public.tile_step_duration_stats;
CREATE POLICY tile_step_duration_stats_select_auth ON public.tile_step_duration_stats
  FOR SELECT TO authenticated
  USING (true);

DROP POLICY IF EXISTS tile_step_duration_stats_write_auth ON public.tile_step_duration_stats;
CREATE POLICY tile_step_duration_stats_write_auth ON public.tile_step_duration_stats
  FOR ALL TO authenticated
  USING (public.is_caller_admin() OR auth.uid() IS NOT NULL)
  WITH CHECK (public.is_caller_admin() OR auth.uid() IS NOT NULL);

-- Plan-vs-blend snapshots at schedule generate time (Tile runs)
CREATE TABLE IF NOT EXISTS public.tile_schedule_estimate_snapshots (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  project_run_id uuid NOT NULL REFERENCES public.project_runs (id) ON DELETE CASCADE,
  template_project_id uuid NOT NULL REFERENCES public.projects (id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES auth.users (id) ON DELETE CASCADE,
  source text NOT NULL CHECK (source IN ('manual', 'auto_regen', 'slip')),
  schedule_tempo text,
  estimates jsonb NOT NULL DEFAULT '[]'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS tile_schedule_estimate_snapshots_run_idx
  ON public.tile_schedule_estimate_snapshots (project_run_id);

ALTER TABLE public.tile_schedule_estimate_snapshots ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS tile_schedule_estimate_snapshots_select_own ON public.tile_schedule_estimate_snapshots;
CREATE POLICY tile_schedule_estimate_snapshots_select_own ON public.tile_schedule_estimate_snapshots
  FOR SELECT TO authenticated
  USING (user_id = auth.uid() OR public.is_caller_admin());

DROP POLICY IF EXISTS tile_schedule_estimate_snapshots_insert_own ON public.tile_schedule_estimate_snapshots;
CREATE POLICY tile_schedule_estimate_snapshots_insert_own ON public.tile_schedule_estimate_snapshots
  FOR INSERT TO authenticated
  WITH CHECK (
    user_id = auth.uid()
    AND EXISTS (
      SELECT 1 FROM public.project_runs pr
      WHERE pr.id = project_run_id AND pr.user_id = auth.uid()
    )
  );

DROP POLICY IF EXISTS tile_schedule_estimate_snapshots_admin_all ON public.tile_schedule_estimate_snapshots;
CREATE POLICY tile_schedule_estimate_snapshots_admin_all ON public.tile_schedule_estimate_snapshots
  FOR ALL TO authenticated
  USING (public.is_caller_admin())
  WITH CHECK (public.is_caller_admin());

-- Author-gated actuarial / duration proposals (Tile)
CREATE TABLE IF NOT EXISTS public.tile_learning_proposals (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  template_project_id uuid NOT NULL REFERENCES public.projects (id) ON DELETE CASCADE,
  template_step_id text NOT NULL,
  proposal_kind text NOT NULL CHECK (proposal_kind IN ('duration_buckets', 'occurrence', 'rework_coverage', 'assumption')),
  payload jsonb NOT NULL DEFAULT '{}'::jsonb,
  sok_level text NOT NULL DEFAULT 'low',
  sample_size integer NOT NULL DEFAULT 0,
  status text NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'accepted', 'rejected')),
  decided_by uuid REFERENCES auth.users (id),
  decided_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS tile_learning_proposals_open_idx
  ON public.tile_learning_proposals (template_project_id, status)
  WHERE status = 'open';

ALTER TABLE public.tile_learning_proposals ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS tile_learning_proposals_select_auth ON public.tile_learning_proposals;
CREATE POLICY tile_learning_proposals_select_auth ON public.tile_learning_proposals
  FOR SELECT TO authenticated
  USING (true);

DROP POLICY IF EXISTS tile_learning_proposals_admin_write ON public.tile_learning_proposals;
CREATE POLICY tile_learning_proposals_admin_write ON public.tile_learning_proposals
  FOR ALL TO authenticated
  USING (public.is_caller_admin())
  WITH CHECK (public.is_caller_admin());

-- Authenticated users may insert/update open proposals when refreshing stats from their runs
DROP POLICY IF EXISTS tile_learning_proposals_insert_auth ON public.tile_learning_proposals;
CREATE POLICY tile_learning_proposals_insert_auth ON public.tile_learning_proposals
  FOR INSERT TO authenticated
  WITH CHECK (auth.uid() IS NOT NULL AND status = 'open');

DROP POLICY IF EXISTS tile_learning_proposals_update_open_auth ON public.tile_learning_proposals;
CREATE POLICY tile_learning_proposals_update_open_auth ON public.tile_learning_proposals
  FOR UPDATE TO authenticated
  USING (status = 'open' AND (public.is_caller_admin() OR auth.uid() IS NOT NULL))
  WITH CHECK (status IN ('open', 'accepted', 'rejected'));
