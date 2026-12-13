-- Fix PAC quality-goal snapshot (and workflow RPC): migration
-- 20261205140616 revoked EXECUTE from authenticated on client-called
-- SECURITY DEFINER functions. Both already enforce caller ownership /
-- project visibility inside the function body.

REVOKE EXECUTE ON FUNCTION public.copy_project_quality_levels_to_run(uuid)
  FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.copy_project_quality_levels_to_run(uuid)
  TO authenticated, service_role;

REVOKE EXECUTE ON FUNCTION public.get_project_workflow_with_standards(uuid)
  FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_project_workflow_with_standards(uuid)
  TO authenticated, service_role;
