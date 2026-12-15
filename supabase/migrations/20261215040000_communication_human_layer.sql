-- Communication Plan human layer: schedule-linked disruptions + selective risk shares.
-- ASCII only. No em dashes.
-- RLS: new table via plan -> project_runs.user_id = auth.uid().

ALTER TABLE public.communication_disruption_windows
  ADD COLUMN IF NOT EXISTS schedule_event_id text;

ALTER TABLE public.communication_disruption_windows
  ADD COLUMN IF NOT EXISTS notified_at timestamptz;

COMMENT ON COLUMN public.communication_disruption_windows.schedule_event_id IS
  'Soft link to project_runs.schedule_events.events[].id; Schedule remains source of timing.';

COMMENT ON COLUMN public.communication_disruption_windows.notified_at IS
  'Set when the disruption heads-up was sent, copied, or marked shared.';

CREATE TABLE IF NOT EXISTS public.communication_risk_shares (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  plan_id uuid NOT NULL REFERENCES public.project_communication_plans (id) ON DELETE CASCADE,
  risk_id uuid NOT NULL REFERENCES public.project_run_risks (id) ON DELETE CASCADE,
  stakeholder_id uuid NOT NULL REFERENCES public.communication_stakeholders (id) ON DELETE CASCADE,
  share_level text NOT NULL DEFAULT 'heads_up',
  shared_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT communication_risk_shares_level_check
    CHECK (share_level IN ('heads_up', 'ask_guidance')),
  CONSTRAINT communication_risk_shares_unique
    UNIQUE (plan_id, risk_id, stakeholder_id)
);

CREATE INDEX IF NOT EXISTS communication_risk_shares_plan_id_idx
  ON public.communication_risk_shares (plan_id);

CREATE INDEX IF NOT EXISTS communication_risk_shares_risk_id_idx
  ON public.communication_risk_shares (risk_id);

CREATE INDEX IF NOT EXISTS communication_risk_shares_stakeholder_id_idx
  ON public.communication_risk_shares (stakeholder_id);

COMMENT ON TABLE public.communication_risk_shares IS
  'Opt-in risk communication: specific risk to specific person. Never a full register broadcast.';

ALTER TABLE public.communication_risk_shares ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS communication_risk_shares_select_own ON public.communication_risk_shares;
CREATE POLICY communication_risk_shares_select_own
  ON public.communication_risk_shares
  FOR SELECT
  TO authenticated
  USING (
    EXISTS (
      SELECT 1
      FROM public.project_communication_plans p
      JOIN public.project_runs r ON r.id = p.project_run_id
      WHERE p.id = communication_risk_shares.plan_id
        AND r.user_id = auth.uid()
    )
  );

DROP POLICY IF EXISTS communication_risk_shares_insert_own ON public.communication_risk_shares;
CREATE POLICY communication_risk_shares_insert_own
  ON public.communication_risk_shares
  FOR INSERT
  TO authenticated
  WITH CHECK (
    EXISTS (
      SELECT 1
      FROM public.project_communication_plans p
      JOIN public.project_runs r ON r.id = p.project_run_id
      WHERE p.id = communication_risk_shares.plan_id
        AND r.user_id = auth.uid()
    )
  );

DROP POLICY IF EXISTS communication_risk_shares_update_own ON public.communication_risk_shares;
CREATE POLICY communication_risk_shares_update_own
  ON public.communication_risk_shares
  FOR UPDATE
  TO authenticated
  USING (
    EXISTS (
      SELECT 1
      FROM public.project_communication_plans p
      JOIN public.project_runs r ON r.id = p.project_run_id
      WHERE p.id = communication_risk_shares.plan_id
        AND r.user_id = auth.uid()
    )
  )
  WITH CHECK (
    EXISTS (
      SELECT 1
      FROM public.project_communication_plans p
      JOIN public.project_runs r ON r.id = p.project_run_id
      WHERE p.id = communication_risk_shares.plan_id
        AND r.user_id = auth.uid()
    )
  );

DROP POLICY IF EXISTS communication_risk_shares_delete_own ON public.communication_risk_shares;
CREATE POLICY communication_risk_shares_delete_own
  ON public.communication_risk_shares
  FOR DELETE
  TO authenticated
  USING (
    EXISTS (
      SELECT 1
      FROM public.project_communication_plans p
      JOIN public.project_runs r ON r.id = p.project_run_id
      WHERE p.id = communication_risk_shares.plan_id
        AND r.user_id = auth.uid()
    )
  );
