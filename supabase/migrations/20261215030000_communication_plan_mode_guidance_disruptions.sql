-- Communication Plan: modes, stakeholder purpose, disruption windows.
-- ASCII only. No em dashes.
-- RLS: new table policies via plan -> project_runs.user_id = auth.uid().

ALTER TABLE public.project_communication_plans
  ADD COLUMN IF NOT EXISTS communication_mode text;

UPDATE public.project_communication_plans
SET communication_mode = 'reminders'
WHERE communication_mode IS NULL;

ALTER TABLE public.project_communication_plans
  ALTER COLUMN communication_mode SET DEFAULT 'reminders';

ALTER TABLE public.project_communication_plans
  ALTER COLUMN communication_mode SET NOT NULL;

ALTER TABLE public.project_communication_plans
  DROP CONSTRAINT IF EXISTS project_communication_plans_communication_mode_check;

ALTER TABLE public.project_communication_plans
  ADD CONSTRAINT project_communication_plans_communication_mode_check
  CHECK (communication_mode IN ('reminders', 'automated'));

COMMENT ON COLUMN public.project_communication_plans.communication_mode IS
  'reminders: individual comms only; automated: schedules and progress triggers active.';

ALTER TABLE public.communication_stakeholders
  ADD COLUMN IF NOT EXISTS purpose text;

UPDATE public.communication_stakeholders
SET purpose = 'keep_informed'
WHERE purpose IS NULL;

ALTER TABLE public.communication_stakeholders
  ALTER COLUMN purpose SET DEFAULT 'keep_informed';

ALTER TABLE public.communication_stakeholders
  ALTER COLUMN purpose SET NOT NULL;

ALTER TABLE public.communication_stakeholders
  DROP CONSTRAINT IF EXISTS communication_stakeholders_purpose_check;

ALTER TABLE public.communication_stakeholders
  ADD CONSTRAINT communication_stakeholders_purpose_check
  CHECK (purpose IN ('keep_informed', 'ask_guidance'));

COMMENT ON COLUMN public.communication_stakeholders.purpose IS
  'keep_informed: one-way updates; ask_guidance: people who can review progress and advise.';

CREATE TABLE IF NOT EXISTS public.communication_disruption_windows (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  plan_id uuid NOT NULL REFERENCES public.project_communication_plans (id) ON DELETE CASCADE,
  disruption_type text NOT NULL,
  window_start timestamptz NOT NULL,
  window_end timestamptz NOT NULL,
  notes text,
  linked_risk_id uuid REFERENCES public.project_run_risks (id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT communication_disruption_windows_type_check
    CHECK (disruption_type IN ('loud_noise', 'loss_of_water', 'loss_of_facilities')),
  CONSTRAINT communication_disruption_windows_range_check
    CHECK (window_end >= window_start)
);

CREATE INDEX IF NOT EXISTS communication_disruption_windows_plan_id_idx
  ON public.communication_disruption_windows (plan_id);

CREATE INDEX IF NOT EXISTS communication_disruption_windows_linked_risk_id_idx
  ON public.communication_disruption_windows (linked_risk_id);

COMMENT ON TABLE public.communication_disruption_windows IS
  'Scheduled living-disruption windows for heads-up drafts and optional risk links.';

ALTER TABLE public.communication_disruption_windows ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS communication_disruption_windows_select_own ON public.communication_disruption_windows;
CREATE POLICY communication_disruption_windows_select_own
  ON public.communication_disruption_windows
  FOR SELECT
  TO authenticated
  USING (
    EXISTS (
      SELECT 1
      FROM public.project_communication_plans p
      JOIN public.project_runs r ON r.id = p.project_run_id
      WHERE p.id = communication_disruption_windows.plan_id
        AND r.user_id = auth.uid()
    )
  );

DROP POLICY IF EXISTS communication_disruption_windows_insert_own ON public.communication_disruption_windows;
CREATE POLICY communication_disruption_windows_insert_own
  ON public.communication_disruption_windows
  FOR INSERT
  TO authenticated
  WITH CHECK (
    EXISTS (
      SELECT 1
      FROM public.project_communication_plans p
      JOIN public.project_runs r ON r.id = p.project_run_id
      WHERE p.id = communication_disruption_windows.plan_id
        AND r.user_id = auth.uid()
    )
  );

DROP POLICY IF EXISTS communication_disruption_windows_update_own ON public.communication_disruption_windows;
CREATE POLICY communication_disruption_windows_update_own
  ON public.communication_disruption_windows
  FOR UPDATE
  TO authenticated
  USING (
    EXISTS (
      SELECT 1
      FROM public.project_communication_plans p
      JOIN public.project_runs r ON r.id = p.project_run_id
      WHERE p.id = communication_disruption_windows.plan_id
        AND r.user_id = auth.uid()
    )
  )
  WITH CHECK (
    EXISTS (
      SELECT 1
      FROM public.project_communication_plans p
      JOIN public.project_runs r ON r.id = p.project_run_id
      WHERE p.id = communication_disruption_windows.plan_id
        AND r.user_id = auth.uid()
    )
  );

DROP POLICY IF EXISTS communication_disruption_windows_delete_own ON public.communication_disruption_windows;
CREATE POLICY communication_disruption_windows_delete_own
  ON public.communication_disruption_windows
  FOR DELETE
  TO authenticated
  USING (
    EXISTS (
      SELECT 1
      FROM public.project_communication_plans p
      JOIN public.project_runs r ON r.id = p.project_run_id
      WHERE p.id = communication_disruption_windows.plan_id
        AND r.user_id = auth.uid()
    )
  );
