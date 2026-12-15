-- Admin toggle: require QC photos on standard phases (Kickoff, Plan, Ordering, Close).
-- Default off: standard phases are exempt when per-step photos are enabled on a run.
INSERT INTO public.app_settings (setting_key, setting_value)
VALUES ('qc_require_photos_standard_phases', '{"enabled": false}'::jsonb)
ON CONFLICT (setting_key) DO NOTHING;
