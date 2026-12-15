ALTER POLICY project_budget_lines_select_authenticated
ON public.project_budget_lines
USING (
  auth.uid() IS NOT NULL
  AND public.can_caller_read_template_risk_authoring(project_id)
);