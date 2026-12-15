-- RLS policies (e.g. project_run_assumptions_select_own) call public.is_caller_admin().
-- That helper was revoked from authenticated so clients could not RPC it, which also
-- blocks policy evaluation and surfaces as: permission denied for function is_caller_admin.
-- Grant EXECUTE to authenticated only; the function is SECURITY DEFINER and returns a boolean.
-- anon stays denied.

GRANT EXECUTE ON FUNCTION public.is_caller_admin() TO authenticated;
