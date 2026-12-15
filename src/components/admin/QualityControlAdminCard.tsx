import React, { useState } from 'react';
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/card';
import { Switch } from '@/components/ui/switch';
import { Label } from '@/components/ui/label';
import { supabase } from '@/integrations/supabase/client';
import { toast } from 'sonner';
import { useQcAdminSettings } from '@/hooks/useQcAdminSettings';

export const QualityControlAdminCard: React.FC = () => {
  const { requirePhotosOnStandardPhases, loading, refetch } = useQcAdminSettings();
  const [updating, setUpdating] = useState(false);

  const updateSetting = async (enabled: boolean) => {
    setUpdating(true);
    try {
      const { error } = await supabase.from('app_settings').upsert(
        {
          setting_key: 'qc_require_photos_standard_phases',
          setting_value: { enabled },
          updated_at: new Date().toISOString(),
        },
        { onConflict: 'setting_key' }
      );

      if (error) throw error;

      await refetch();
      toast.success(
        `Require photos for standard phases ${enabled ? 'enabled' : 'disabled'}`
      );
    } catch (err) {
      console.error('Error updating QC admin setting:', err);
      toast.error('Failed to update setting');
    } finally {
      setUpdating(false);
    }
  };

  return (
    <Card>
      <CardHeader>
        <CardTitle>Quality control</CardTitle>
        <CardDescription>
          Site-wide rules for when per-step photo requirements apply.
        </CardDescription>
      </CardHeader>
      <CardContent>
        <div className="flex items-center justify-between gap-4">
          <Label htmlFor="qc-require-photos-standard" className="flex-1">
            <div className="font-medium">Require photos for standard phases</div>
            <div className="text-sm text-muted-foreground">
              When off, Kickoff, Plan, Ordering, and Close can complete without photos while
              per-step photos stay required on custom phases.
            </div>
          </Label>
          <Switch
            id="qc-require-photos-standard"
            checked={requirePhotosOnStandardPhases}
            onCheckedChange={updateSetting}
            disabled={loading || updating}
          />
        </div>
      </CardContent>
    </Card>
  );
};
