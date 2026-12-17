CREATE POLICY "New feature requests start as submitted"
ON public.feature_requests AS RESTRICTIVE
FOR INSERT TO public
WITH CHECK (status IS NOT DISTINCT FROM 'submitted'::text);