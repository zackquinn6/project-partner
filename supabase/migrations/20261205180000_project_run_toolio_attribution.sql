-- Run ↔ Toolio rental order attribution: handoffs, order links, admin served stats.
-- RLS enabled with policies in this same migration.

CREATE TABLE IF NOT EXISTS public.project_run_toolio_handoffs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  token text NOT NULL UNIQUE,
  project_run_id uuid NOT NULL REFERENCES public.project_runs (id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES auth.users (id) ON DELETE CASCADE,
  family_public_key text,
  created_at timestamptz NOT NULL DEFAULT now(),
  expires_at timestamptz NOT NULL,
  consumed_at timestamptz
);

CREATE INDEX IF NOT EXISTS project_run_toolio_handoffs_run_idx
  ON public.project_run_toolio_handoffs (project_run_id);

CREATE INDEX IF NOT EXISTS project_run_toolio_handoffs_user_idx
  ON public.project_run_toolio_handoffs (user_id);

ALTER TABLE public.project_run_toolio_handoffs ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS project_run_toolio_handoffs_select_own ON public.project_run_toolio_handoffs;
CREATE POLICY project_run_toolio_handoffs_select_own ON public.project_run_toolio_handoffs
  FOR SELECT TO authenticated
  USING (user_id = auth.uid() OR public.is_caller_admin());

DROP POLICY IF EXISTS project_run_toolio_handoffs_insert_own ON public.project_run_toolio_handoffs;
CREATE POLICY project_run_toolio_handoffs_insert_own ON public.project_run_toolio_handoffs
  FOR INSERT TO authenticated
  WITH CHECK (
    user_id = auth.uid()
    AND EXISTS (
      SELECT 1 FROM public.project_runs pr
      WHERE pr.id = project_run_id AND pr.user_id = auth.uid()
    )
  );

CREATE TABLE IF NOT EXISTS public.project_run_toolio_orders (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  project_run_id uuid NOT NULL REFERENCES public.project_runs (id) ON DELETE CASCADE,
  toolio_order_id text NOT NULL UNIQUE,
  handoff_id uuid REFERENCES public.project_run_toolio_handoffs (id) ON DELETE SET NULL,
  status text NOT NULL CHECK (status IN ('placed', 'fulfilled', 'cancelled')),
  placed_at timestamptz NOT NULL,
  updated_at timestamptz NOT NULL DEFAULT now(),
  raw_summary jsonb
);

CREATE INDEX IF NOT EXISTS project_run_toolio_orders_run_idx
  ON public.project_run_toolio_orders (project_run_id);

CREATE INDEX IF NOT EXISTS project_run_toolio_orders_status_idx
  ON public.project_run_toolio_orders (status);

ALTER TABLE public.project_run_toolio_orders ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS project_run_toolio_orders_select_own ON public.project_run_toolio_orders;
CREATE POLICY project_run_toolio_orders_select_own ON public.project_run_toolio_orders
  FOR SELECT TO authenticated
  USING (
    public.is_caller_admin()
    OR EXISTS (
      SELECT 1 FROM public.project_runs pr
      WHERE pr.id = project_run_id AND pr.user_id = auth.uid()
    )
  );

-- Inserts/updates only via service_role (Toolio callback through project-partner-vocab).

CREATE OR REPLACE FUNCTION public.toolio_served_run_stats(p_from timestamptz, p_to timestamptz)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  exec_count bigint;
  served_count bigint;
BEGIN
  IF auth.uid() IS NULL OR NOT public.is_caller_admin() THEN
    RAISE EXCEPTION 'Admin access required';
  END IF;
  IF p_from IS NULL OR p_to IS NULL OR p_from >= p_to THEN
    RAISE EXCEPTION 'p_from must be before p_to';
  END IF;

  SELECT count(*)::bigint INTO exec_count
  FROM public.project_runs
  WHERE created_at >= p_from AND created_at < p_to;

  SELECT count(DISTINCT pr.id)::bigint INTO served_count
  FROM public.project_runs pr
  WHERE pr.created_at >= p_from
    AND pr.created_at < p_to
    AND EXISTS (
      SELECT 1
      FROM public.project_run_toolio_orders o
      WHERE o.project_run_id = pr.id
        AND o.status IN ('placed', 'fulfilled')
    );

  RETURN jsonb_build_object(
    'executions', exec_count,
    'served_by_toolio', served_count,
    'from', p_from,
    'to', p_to
  );
END;
$$;

REVOKE ALL ON FUNCTION public.toolio_served_run_stats(timestamptz, timestamptz) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.toolio_served_run_stats(timestamptz, timestamptz) TO authenticated, service_role;
