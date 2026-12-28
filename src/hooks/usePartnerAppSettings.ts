import { useState, useEffect, useMemo } from 'react';
import { supabase } from '@/integrations/supabase/client';

export type PartnerAppVisibilityFlags = {
  partnerAppsEnabled: boolean;
  expertSupportEnabled: boolean;
  toolRentalsEnabled: boolean;
  wasteRemovalEnabled: boolean;
};

/** Pure visibility: master partner switch AND the per-tool flag. */
export function isExpertSupportVisible(flags: PartnerAppVisibilityFlags): boolean {
  return flags.partnerAppsEnabled && flags.expertSupportEnabled;
}

export function isToolRentalsVisible(flags: PartnerAppVisibilityFlags): boolean {
  return flags.partnerAppsEnabled && flags.toolRentalsEnabled;
}

/** Partner setting only; callers still require isAdmin for the future-state shell. */
export function isWasteRemovalVisible(flags: PartnerAppVisibilityFlags): boolean {
  return flags.partnerAppsEnabled && flags.wasteRemovalEnabled;
}

export function usePartnerAppSettings() {
  const [partnerAppsEnabled, setPartnerAppsEnabled] = useState(true);
  const [expertSupportEnabled, setExpertSupportEnabled] = useState(true);
  const [toolRentalsEnabled, setToolRentalsEnabled] = useState(false);
  // Future-state shell: stay off until an admin explicitly enables it.
  const [wasteRemovalEnabled, setWasteRemovalEnabled] = useState(false);
  const [loading, setLoading] = useState(true);

  const fetchSettings = async () => {
    try {
      const keys = [
        'partner_apps_enabled',
        'expert_support_enabled',
        'tool_rentals_enabled',
        'waste_removal_enabled',
      ];
      const { data, error } = await supabase
        .from('app_settings')
        .select('setting_key, setting_value')
        .in('setting_key', keys);

      if (error) throw error;

      const map = new Map((data ?? []).map(row => [row.setting_key, row.setting_value as { enabled?: boolean }]));
      setPartnerAppsEnabled(map.get('partner_apps_enabled')?.enabled ?? true);
      setExpertSupportEnabled(map.get('expert_support_enabled')?.enabled ?? true);
      setToolRentalsEnabled(map.get('tool_rentals_enabled')?.enabled === true);
      setWasteRemovalEnabled(map.get('waste_removal_enabled')?.enabled === true);
    } catch {
      setPartnerAppsEnabled(true);
      setExpertSupportEnabled(true);
      setToolRentalsEnabled(false);
      setWasteRemovalEnabled(false);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchSettings();

    const channel = supabase
      .channel('partner-app-settings')
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'app_settings'
        },
        (payload) => {
          const key = (payload.new as { setting_key?: string })?.setting_key;
          if (
            key === 'partner_apps_enabled' ||
            key === 'expert_support_enabled' ||
            key === 'tool_rentals_enabled' ||
            key === 'waste_removal_enabled'
          ) fetchSettings();
        }
      )
      .subscribe();

    return () => { supabase.removeChannel(channel); };
  }, []);

  const flags = useMemo(
    (): PartnerAppVisibilityFlags => ({
      partnerAppsEnabled,
      expertSupportEnabled,
      toolRentalsEnabled,
      wasteRemovalEnabled,
    }),
    [partnerAppsEnabled, expertSupportEnabled, toolRentalsEnabled, wasteRemovalEnabled]
  );

  return {
    partnerAppsEnabled,
    expertSupportEnabled,
    toolRentalsEnabled,
    wasteRemovalEnabled,
    isExpertSupportVisible: isExpertSupportVisible(flags),
    isToolRentalsVisible: isToolRentalsVisible(flags),
    isWasteRemovalVisible: isWasteRemovalVisible(flags),
    loading,
    refetch: fetchSettings
  };
}
