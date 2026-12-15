import { useState, useEffect, useCallback } from 'react';
import { supabase } from '@/integrations/supabase/client';

const SETTING_KEY = 'qc_require_photos_standard_phases';
const FETCH_TIMEOUT_MS = 5000;

export function useQcAdminSettings() {
  const [requirePhotosOnStandardPhases, setRequirePhotosOnStandardPhases] = useState(false);
  const [loading, setLoading] = useState(true);

  const fetchSettings = useCallback(async () => {
    const controller = new AbortController();
    const timeoutId = window.setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS);

    try {
      const { data, error } = await supabase
        .from('app_settings')
        .select('setting_value')
        .eq('setting_key', SETTING_KEY)
        .abortSignal(controller.signal)
        .maybeSingle();

      if (error) {
        setRequirePhotosOnStandardPhases(false);
        return;
      }

      const enabledFlag = (data?.setting_value as { enabled?: boolean } | null)?.enabled;
      setRequirePhotosOnStandardPhases(enabledFlag === true);
    } catch {
      setRequirePhotosOnStandardPhases(false);
    } finally {
      window.clearTimeout(timeoutId);
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    setLoading(true);
    void fetchSettings();

    const channel = supabase
      .channel('qc-admin-settings-changes')
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'app_settings',
          filter: `setting_key=eq.${SETTING_KEY}`,
        },
        () => {
          void fetchSettings();
        }
      )
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, [fetchSettings]);

  return {
    requirePhotosOnStandardPhases,
    loading,
    refetch: fetchSettings,
  };
}
