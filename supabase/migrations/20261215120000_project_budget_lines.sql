-- Catalog + run budget lines (risk-style hydrate).
-- ASCII only. No em dashes.
-- RLS enabled with policies in this same migration.

CREATE TABLE IF NOT EXISTS public.project_budget_lines (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  project_id uuid NOT NULL REFERENCES public.projects (id) ON DELETE CASCADE,
  line_title text NOT NULL,
  line_description text,
  category text NOT NULL DEFAULT 'material',
  display_order integer NOT NULL DEFAULT 0,
  phase_id text,
  section_label text,
  material_id uuid,
  cost_unit text NOT NULL DEFAULT 'per_unit',
  unit_cost_min numeric NOT NULL DEFAULT 0,
  unit_cost_max numeric NOT NULL DEFAULT 0,
  unit_cost_economy numeric NOT NULL DEFAULT 0,
  unit_cost_mid numeric NOT NULL DEFAULT 0,
  unit_cost_premium numeric NOT NULL DEFAULT 0,
  scales_with_project boolean NOT NULL DEFAULT true,
  quantity_per_scaling_unit numeric NOT NULL DEFAULT 1,
  base_quantity numeric NOT NULL DEFAULT 1,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT project_budget_lines_category_check
    CHECK (category IN ('material', 'labor', 'tools', 'tool-rentals', 'other')),
  CONSTRAINT project_budget_lines_cost_order_check
    CHECK (
      unit_cost_min <= unit_cost_economy
      AND unit_cost_economy <= unit_cost_mid
      AND unit_cost_mid <= unit_cost_premium
      AND unit_cost_premium <= unit_cost_max
    )
);

CREATE INDEX IF NOT EXISTS project_budget_lines_project_id_idx
  ON public.project_budget_lines (project_id);

CREATE INDEX IF NOT EXISTS project_budget_lines_display_order_idx
  ON public.project_budget_lines (project_id, display_order);

COMMENT ON TABLE public.project_budget_lines IS
  'Catalog-authored budget plan lines with unit-cost ranges and material grade tiers.';

CREATE TABLE IF NOT EXISTS public.project_run_budget_lines (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  project_run_id uuid NOT NULL REFERENCES public.project_runs (id) ON DELETE CASCADE,
  template_budget_line_id uuid REFERENCES public.project_budget_lines (id) ON DELETE SET NULL,
  line_title text NOT NULL,
  line_description text,
  category text NOT NULL DEFAULT 'material',
  display_order integer NOT NULL DEFAULT 0,
  phase_id text,
  section_label text,
  material_id uuid,
  cost_unit text NOT NULL DEFAULT 'per_unit',
  unit_cost_min numeric NOT NULL DEFAULT 0,
  unit_cost_max numeric NOT NULL DEFAULT 0,
  unit_cost_economy numeric NOT NULL DEFAULT 0,
  unit_cost_mid numeric NOT NULL DEFAULT 0,
  unit_cost_premium numeric NOT NULL DEFAULT 0,
  scales_with_project boolean NOT NULL DEFAULT true,
  quantity_per_scaling_unit numeric NOT NULL DEFAULT 1,
  base_quantity numeric NOT NULL DEFAULT 1,
  selected_quality_tier text NOT NULL DEFAULT 'mid',
  tier_overridden boolean NOT NULL DEFAULT false,
  selected_unit_cost numeric NOT NULL DEFAULT 0,
  quantity numeric NOT NULL DEFAULT 1,
  quantity_overridden boolean NOT NULL DEFAULT false,
  calculated_amount numeric NOT NULL DEFAULT 0,
  source_kind text NOT NULL DEFAULT 'template',
  contingency_percent numeric,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT project_run_budget_lines_category_check
    CHECK (category IN ('material', 'labor', 'tools', 'tool-rentals', 'other')),
  CONSTRAINT project_run_budget_lines_tier_check
    CHECK (selected_quality_tier IN ('economy', 'mid', 'premium')),
  CONSTRAINT project_run_budget_lines_source_check
    CHECK (source_kind IN ('template', 'user', 'risk_contingency', 'profile_contingency'))
);

CREATE INDEX IF NOT EXISTS project_run_budget_lines_run_id_idx
  ON public.project_run_budget_lines (project_run_id);

CREATE INDEX IF NOT EXISTS project_run_budget_lines_template_id_idx
  ON public.project_run_budget_lines (template_budget_line_id);

CREATE UNIQUE INDEX IF NOT EXISTS project_run_budget_lines_run_template_unique
  ON public.project_run_budget_lines (project_run_id, template_budget_line_id)
  WHERE template_budget_line_id IS NOT NULL;

COMMENT ON TABLE public.project_run_budget_lines IS
  'Run budget plan lines hydrated from catalog (or user/risk-added). Calculated target source of truth.';

ALTER TABLE public.project_budget_lines ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.project_run_budget_lines ENABLE ROW LEVEL SECURITY;

-- Catalog lines: readable by authenticated members; writes for admins / project owners.
DROP POLICY IF EXISTS project_budget_lines_select_authenticated ON public.project_budget_lines;
CREATE POLICY project_budget_lines_select_authenticated
  ON public.project_budget_lines
  FOR SELECT
  TO authenticated
  USING (true);

DROP POLICY IF EXISTS project_budget_lines_insert_admin_or_owner ON public.project_budget_lines;
CREATE POLICY project_budget_lines_insert_admin_or_owner
  ON public.project_budget_lines
  FOR INSERT
  TO authenticated
  WITH CHECK (
    coalesce(public.is_caller_admin(), false)
    OR EXISTS (
      SELECT 1
      FROM public.project_owners po
      WHERE po.project_id = project_budget_lines.project_id
        AND po.user_id = auth.uid()
    )
  );

DROP POLICY IF EXISTS project_budget_lines_update_admin_or_owner ON public.project_budget_lines;
CREATE POLICY project_budget_lines_update_admin_or_owner
  ON public.project_budget_lines
  FOR UPDATE
  TO authenticated
  USING (
    coalesce(public.is_caller_admin(), false)
    OR EXISTS (
      SELECT 1
      FROM public.project_owners po
      WHERE po.project_id = project_budget_lines.project_id
        AND po.user_id = auth.uid()
    )
  )
  WITH CHECK (
    coalesce(public.is_caller_admin(), false)
    OR EXISTS (
      SELECT 1
      FROM public.project_owners po
      WHERE po.project_id = project_budget_lines.project_id
        AND po.user_id = auth.uid()
    )
  );

DROP POLICY IF EXISTS project_budget_lines_delete_admin_or_owner ON public.project_budget_lines;
CREATE POLICY project_budget_lines_delete_admin_or_owner
  ON public.project_budget_lines
  FOR DELETE
  TO authenticated
  USING (
    coalesce(public.is_caller_admin(), false)
    OR EXISTS (
      SELECT 1
      FROM public.project_owners po
      WHERE po.project_id = project_budget_lines.project_id
        AND po.user_id = auth.uid()
    )
  );

-- Run lines: owner of the project run (or admin).
DROP POLICY IF EXISTS project_run_budget_lines_select_own ON public.project_run_budget_lines;
CREATE POLICY project_run_budget_lines_select_own
  ON public.project_run_budget_lines
  FOR SELECT
  TO authenticated
  USING (
    coalesce(public.is_caller_admin(), false)
    OR EXISTS (
      SELECT 1
      FROM public.project_runs r
      WHERE r.id = project_run_budget_lines.project_run_id
        AND r.user_id = auth.uid()
    )
  );

DROP POLICY IF EXISTS project_run_budget_lines_insert_own ON public.project_run_budget_lines;
CREATE POLICY project_run_budget_lines_insert_own
  ON public.project_run_budget_lines
  FOR INSERT
  TO authenticated
  WITH CHECK (
    coalesce(public.is_caller_admin(), false)
    OR EXISTS (
      SELECT 1
      FROM public.project_runs r
      WHERE r.id = project_run_budget_lines.project_run_id
        AND r.user_id = auth.uid()
    )
  );

DROP POLICY IF EXISTS project_run_budget_lines_update_own ON public.project_run_budget_lines;
CREATE POLICY project_run_budget_lines_update_own
  ON public.project_run_budget_lines
  FOR UPDATE
  TO authenticated
  USING (
    coalesce(public.is_caller_admin(), false)
    OR EXISTS (
      SELECT 1
      FROM public.project_runs r
      WHERE r.id = project_run_budget_lines.project_run_id
        AND r.user_id = auth.uid()
    )
  )
  WITH CHECK (
    coalesce(public.is_caller_admin(), false)
    OR EXISTS (
      SELECT 1
      FROM public.project_runs r
      WHERE r.id = project_run_budget_lines.project_run_id
        AND r.user_id = auth.uid()
    )
  );

DROP POLICY IF EXISTS project_run_budget_lines_delete_own ON public.project_run_budget_lines;
CREATE POLICY project_run_budget_lines_delete_own
  ON public.project_run_budget_lines
  FOR DELETE
  TO authenticated
  USING (
    coalesce(public.is_caller_admin(), false)
    OR EXISTS (
      SELECT 1
      FROM public.project_runs r
      WHERE r.id = project_run_budget_lines.project_run_id
        AND r.user_id = auth.uid()
    )
  );
