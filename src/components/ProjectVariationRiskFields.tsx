import { useEffect, useState } from 'react';
import { supabase } from '@/integrations/supabase/client';
import { Label } from '@/components/ui/label';
import { Checkbox } from '@/components/ui/checkbox';
import { Input } from '@/components/ui/input';
import { Button } from '@/components/ui/button';
import { useToast } from '@/hooks/use-toast';
import { cn } from '@/lib/utils';

type ProfileVariation = {
  live_in_during_project: boolean | null;
  occupants_at_risk: boolean | null;
  temporary_kitchen_bath: boolean | null;
  dust_containment_planned: boolean | null;
  helper_count: number | null;
  work_solo: boolean | null;
  contingency_percent: number | null;
  finance_constraint: boolean | null;
};

type RunVariation = {
  concealed_conditions_likelihood: number | null;
  moisture_substrate_concern: boolean | null;
  access_constrained: boolean | null;
  permit_required: boolean | null;
  outdoor_season_conflict: boolean | null;
  inspection_lag_days: number | null;
  long_lead_item_count: number | null;
  material_readiness_ratio: number | null;
  trade_lead_time_days: number | null;
  ppe_ventilation_ready: boolean | null;
};

interface ProjectVariationRiskFieldsProps {
  userId: string;
  projectRunId: string;
  onSaved?: () => void;
}

function BoolField({
  id,
  label,
  value,
  onChange,
}: {
  id: string;
  label: string;
  value: boolean | null;
  onChange: (v: boolean) => void;
}) {
  return (
    <label htmlFor={id} className="flex min-w-0 items-center gap-2 text-sm">
      <Checkbox
        id={id}
        checked={value === true}
        onCheckedChange={(checked) => onChange(checked === true)}
      />
      <span className="leading-snug">{label}</span>
    </label>
  );
}

function SlimNumberField({
  id,
  label,
  value,
  onChange,
  min,
  max,
  step,
  inputClassName,
}: {
  id: string;
  label: string;
  value: number | null;
  onChange: (v: number | null) => void;
  min?: number;
  max?: number;
  step?: number;
  inputClassName?: string;
}) {
  return (
    <div className="flex min-w-0 items-center gap-2">
      <Label htmlFor={id} className="shrink-0 text-sm font-normal text-muted-foreground">
        {label}
      </Label>
      <Input
        id={id}
        type="number"
        min={min}
        max={max}
        step={step}
        value={value ?? ''}
        onChange={(e) => onChange(e.target.value === '' ? null : Number(e.target.value))}
        className={cn('h-8 w-16 shrink-0 px-2 text-sm', inputClassName)}
      />
    </div>
  );
}

export function ProjectVariationRiskFields({
  userId,
  projectRunId,
  onSaved,
}: ProjectVariationRiskFieldsProps) {
  const { toast } = useToast();
  const [profile, setProfile] = useState<ProfileVariation>({
    live_in_during_project: null,
    occupants_at_risk: null,
    temporary_kitchen_bath: null,
    dust_containment_planned: null,
    helper_count: null,
    work_solo: null,
    contingency_percent: null,
    finance_constraint: null,
  });
  const [run, setRun] = useState<RunVariation>({
    concealed_conditions_likelihood: null,
    moisture_substrate_concern: null,
    access_constrained: null,
    permit_required: null,
    outdoor_season_conflict: null,
    inspection_lag_days: null,
    long_lead_item_count: null,
    material_readiness_ratio: null,
    trade_lead_time_days: null,
    ppe_ventilation_ready: null,
  });
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    (async () => {
      const [profileRes, runRes] = await Promise.all([
        supabase
          .from('user_profiles')
          .select(
            'live_in_during_project, occupants_at_risk, temporary_kitchen_bath, dust_containment_planned, helper_count, work_solo, contingency_percent, finance_constraint'
          )
          .eq('user_id', userId)
          .maybeSingle(),
        supabase
          .from('project_runs')
          .select(
            'concealed_conditions_likelihood, moisture_substrate_concern, access_constrained, permit_required, outdoor_season_conflict, inspection_lag_days, long_lead_item_count, material_readiness_ratio, trade_lead_time_days, ppe_ventilation_ready'
          )
          .eq('id', projectRunId)
          .maybeSingle(),
      ]);
      if (profileRes.data) {
        setProfile({
          live_in_during_project: profileRes.data.live_in_during_project,
          occupants_at_risk: profileRes.data.occupants_at_risk,
          temporary_kitchen_bath: profileRes.data.temporary_kitchen_bath,
          dust_containment_planned: profileRes.data.dust_containment_planned,
          helper_count: profileRes.data.helper_count,
          work_solo: profileRes.data.work_solo,
          contingency_percent: profileRes.data.contingency_percent,
          finance_constraint: profileRes.data.finance_constraint,
        });
      }
      if (runRes.data) {
        setRun({
          concealed_conditions_likelihood: runRes.data.concealed_conditions_likelihood,
          moisture_substrate_concern: runRes.data.moisture_substrate_concern,
          access_constrained: runRes.data.access_constrained,
          permit_required: runRes.data.permit_required,
          outdoor_season_conflict: runRes.data.outdoor_season_conflict,
          inspection_lag_days: runRes.data.inspection_lag_days,
          long_lead_item_count: runRes.data.long_lead_item_count,
          material_readiness_ratio: runRes.data.material_readiness_ratio,
          trade_lead_time_days: runRes.data.trade_lead_time_days,
          ppe_ventilation_ready: runRes.data.ppe_ventilation_ready,
        });
      }
    })();
  }, [userId, projectRunId]);

  const handleSave = async () => {
    setSaving(true);
    try {
      const { error: profileErr } = await supabase
        .from('user_profiles')
        .update({
          live_in_during_project: profile.live_in_during_project,
          occupants_at_risk: profile.occupants_at_risk,
          temporary_kitchen_bath: profile.temporary_kitchen_bath,
          dust_containment_planned: profile.dust_containment_planned,
          helper_count: profile.helper_count,
          work_solo: profile.work_solo,
          contingency_percent: profile.contingency_percent,
          finance_constraint: profile.finance_constraint,
        })
        .eq('user_id', userId);
      if (profileErr) throw new Error(profileErr.message);

      const { error: runErr } = await supabase
        .from('project_runs')
        .update({
          concealed_conditions_likelihood: run.concealed_conditions_likelihood,
          moisture_substrate_concern: run.moisture_substrate_concern,
          access_constrained: run.access_constrained,
          permit_required: run.permit_required,
          outdoor_season_conflict: run.outdoor_season_conflict,
          inspection_lag_days: run.inspection_lag_days,
          long_lead_item_count: run.long_lead_item_count,
          material_readiness_ratio: run.material_readiness_ratio,
          trade_lead_time_days: run.trade_lead_time_days,
          ppe_ventilation_ready: run.ppe_ventilation_ready,
        })
        .eq('id', projectRunId);
      if (runErr) throw new Error(runErr.message);

      onSaved?.();
    } catch (e) {
      toast({
        title: 'Could not save project context',
        description: e instanceof Error ? e.message : 'Unknown error',
        variant: 'destructive',
      });
      throw e;
    } finally {
      setSaving(false);
    }
  };

  useEffect(() => {
    (window as unknown as { __projectContextSave?: () => Promise<void> }).__projectContextSave =
      handleSave;
    return () => {
      delete (window as unknown as { __projectContextSave?: () => Promise<void> }).__projectContextSave;
    };
  }, [handleSave]);

  return (
    <div className="space-y-4">
      <p className="text-sm text-muted-foreground">
        The more you plan - the lower the risk
      </p>

      <div className="space-y-2">
        <p className="text-sm font-medium">Living and household</p>
        <div className="grid gap-x-4 gap-y-2 sm:grid-cols-2">
          <BoolField
            id="live-in"
            label="Living in the home during the project"
            value={profile.live_in_during_project}
            onChange={(v) => setProfile((p) => ({ ...p, live_in_during_project: v }))}
          />
          <BoolField
            id="occupants"
            label="Kids, pets, or respiratory sensitivity present"
            value={profile.occupants_at_risk}
            onChange={(v) => setProfile((p) => ({ ...p, occupants_at_risk: v }))}
          />
          <BoolField
            id="temp-kitchen"
            label="Relying on temporary kitchen or bath"
            value={profile.temporary_kitchen_bath}
            onChange={(v) => setProfile((p) => ({ ...p, temporary_kitchen_bath: v }))}
          />
          <BoolField
            id="dust"
            label="Dust containment planned"
            value={profile.dust_containment_planned}
            onChange={(v) => setProfile((p) => ({ ...p, dust_containment_planned: v }))}
          />
        </div>
      </div>

      <div className="space-y-2">
        <p className="text-sm font-medium">Site and schedule</p>
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
          <SlimNumberField
            id="concealed"
            label="Chance of hidden damage (0 none, 10 certain)"
            min={0}
            max={10}
            value={run.concealed_conditions_likelihood}
            onChange={(v) => setRun((r) => ({ ...r, concealed_conditions_likelihood: v }))}
          />
          <SlimNumberField
            id="inspection"
            label="Wait for an inspection (days)"
            min={0}
            value={run.inspection_lag_days}
            onChange={(v) => setRun((r) => ({ ...r, inspection_lag_days: v }))}
          />
        </div>
        <div className="grid gap-x-4 gap-y-2 sm:grid-cols-2">
          <BoolField
            id="moisture"
            label="Moisture or substrate concern"
            value={run.moisture_substrate_concern}
            onChange={(v) => setRun((r) => ({ ...r, moisture_substrate_concern: v }))}
          />
          <BoolField
            id="access"
            label="Access / parking / haul path constrained"
            value={run.access_constrained}
            onChange={(v) => setRun((r) => ({ ...r, access_constrained: v }))}
          />
          <BoolField
            id="permit"
            label="Permit required"
            value={run.permit_required}
            onChange={(v) => setRun((r) => ({ ...r, permit_required: v }))}
          />
          <BoolField
            id="season"
            label="Outdoor work conflicts with season"
            value={run.outdoor_season_conflict}
            onChange={(v) => setRun((r) => ({ ...r, outdoor_season_conflict: v }))}
          />
        </div>
      </div>

      <div className="space-y-2">
        <p className="text-sm font-medium">Budget, supply, helpers</p>
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
          <SlimNumberField
            id="contingency"
            label="Contingency %"
            min={0}
            max={100}
            value={profile.contingency_percent}
            onChange={(v) => setProfile((p) => ({ ...p, contingency_percent: v }))}
          />
          <SlimNumberField
            id="long-lead"
            label="Items with a long delivery wait"
            min={0}
            value={run.long_lead_item_count}
            onChange={(v) => setRun((r) => ({ ...r, long_lead_item_count: v }))}
          />
          <SlimNumberField
            id="materials"
            label="Share of materials on hand (0 none, 1 all)"
            min={0}
            max={1}
            step={0.1}
            inputClassName="w-20"
            value={run.material_readiness_ratio}
            onChange={(v) => setRun((r) => ({ ...r, material_readiness_ratio: v }))}
          />
          <SlimNumberField
            id="helpers"
            label="Helpers"
            min={0}
            value={profile.helper_count}
            onChange={(v) => setProfile((p) => ({ ...p, helper_count: v }))}
          />
          <SlimNumberField
            id="trade"
            label="Wait for a hired pro (days)"
            min={0}
            value={run.trade_lead_time_days}
            onChange={(v) => setRun((r) => ({ ...r, trade_lead_time_days: v }))}
          />
        </div>
        <div className="grid gap-x-4 gap-y-2 sm:grid-cols-2">
          <BoolField
            id="finance"
            label="Finance constrained"
            value={profile.finance_constraint}
            onChange={(v) => setProfile((p) => ({ ...p, finance_constraint: v }))}
          />
          <BoolField
            id="solo"
            label="Working solo"
            value={profile.work_solo}
            onChange={(v) => setProfile((p) => ({ ...p, work_solo: v }))}
          />
          <BoolField
            id="ppe"
            label="PPE and ventilation ready"
            value={run.ppe_ventilation_ready}
            onChange={(v) => setRun((r) => ({ ...r, ppe_ventilation_ready: v }))}
          />
        </div>
      </div>

      <Button type="button" onClick={() => void handleSave()} disabled={saving} className="w-full">
        {saving ? 'Saving…' : 'Save project context'}
      </Button>
    </div>
  );
}
