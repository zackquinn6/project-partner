import React, { useState, useEffect } from 'react';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { CheckCircle2 } from 'lucide-react';
import { supabase } from '@/integrations/supabase/client';
import { toast } from 'sonner';

interface ProjectRunSpace {
  id: string;
  space_name: string;
  space_type: string;
  scale_value: number | null;
  scale_unit: string | null;
  is_from_home: boolean;
}

interface ScaledStepProgressDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  projectRunId: string;
  stepId: string;
  stepTitle: string;
  scalingUnit?: string; // Project scaling unit (e.g., 'per square foot', 'per item')
  onProgressComplete: () => void;
}

export const ScaledStepProgressDialog: React.FC<ScaledStepProgressDialogProps> = ({
  open,
  onOpenChange,
  projectRunId,
  stepId,
  stepTitle,
  scalingUnit = 'per item',
  onProgressComplete
}) => {
  const [spaces, setSpaces] = useState<ProjectRunSpace[]>([]);
  const [progressData, setProgressData] = useState<Map<string, number>>(new Map());
  const [completedAmounts, setCompletedAmounts] = useState<Map<string, number>>(new Map());
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (open && projectRunId) {
      void loadSpacesAndProgress();
    }
  }, [open, projectRunId, stepId]);

  const loadSpacesAndProgress = async () => {
    setLoading(true);
    try {
      const { data: spacesData, error: spacesError } = await supabase
        .from('project_run_spaces')
        .select('id, space_name, space_type, scale_value, scale_unit, is_from_home')
        .eq('project_run_id', projectRunId)
        .order('priority', { ascending: true, nullsFirst: false })
        .order('space_name');

      if (spacesError) throw spacesError;

      const { data: existingProgress, error: progressError } = await supabase
        .from('scaled_step_progress')
        .select('space_id, progress_percentage')
        .eq('project_run_id', projectRunId)
        .eq('step_id', stepId);

      if (progressError) throw progressError;

      const loadedSpaces: ProjectRunSpace[] = (spacesData ?? []).map((space) => ({
        id: space.id,
        space_name: space.space_name,
        space_type: space.space_type ?? 'custom',
        scale_value: space.scale_value,
        scale_unit: space.scale_unit,
        is_from_home: space.is_from_home ?? false,
      }));
      setSpaces(loadedSpaces);

      const progressMap = new Map<string, number>();
      const amountsMap = new Map<string, number>();
      for (const space of loadedSpaces) {
        const existing = existingProgress?.find((p) => p.space_id === space.id);
        const percentage = existing?.progress_percentage ?? 0;
        progressMap.set(space.id, percentage);

        if (space.scale_value != null && percentage > 0) {
          amountsMap.set(space.id, (space.scale_value * percentage) / 100);
        } else {
          amountsMap.set(space.id, 0);
        }
      }
      setProgressData(progressMap);
      setCompletedAmounts(amountsMap);
    } catch (error) {
      console.error('Error loading spaces and progress:', error);
      toast.error('Failed to load space data');
    } finally {
      setLoading(false);
    }
  };

  // Get display name for scaling unit
  const getScalingUnitDisplay = () => {
    switch (scalingUnit) {
      case 'per square feet':
      case 'per square foot': return 'Square Feet';
      case 'per 10x10 room': return 'Rooms (10x10)';
      case 'per linear feet':
      case 'per linear foot': return 'Linear Feet';
      case 'per cubic yard': return 'Cubic Yards';
      case 'per item': return 'Items';
      default: return 'Units';
    }
  };

  const handleAmountChange = (spaceId: string, amount: number) => {
    const space = spaces.find(s => s.id === spaceId);
    if (!space || space.scale_value == null) {
      return;
    }

    const percentage = Math.min(100, Math.max(0, (amount / space.scale_value) * 100));

    setCompletedAmounts(prev => new Map(prev).set(spaceId, amount));
    setProgressData(prev => new Map(prev).set(spaceId, percentage));
  };

  const handleReportProgress = async () => {
    setSaving(true);
    try {
      const progressRecords = Array.from(progressData.entries()).map(([spaceId, percentage]) => ({
        project_run_id: projectRunId,
        step_id: stepId,
        space_id: spaceId,
        progress_percentage: Math.round(percentage),
        updated_at: new Date().toISOString(),
      }));

      const { error } = await supabase
        .from('scaled_step_progress')
        .upsert(progressRecords, {
          onConflict: 'project_run_id,step_id,space_id'
        });

      if (error) throw error;

      const allComplete = Array.from(progressData.values()).every(p => p === 100);

      if (allComplete) {
        onProgressComplete();
        onOpenChange(false);
      } else {
        onOpenChange(false);
      }
    } catch (error) {
      console.error('Error saving progress:', error);
      toast.error('Failed to save progress');
    } finally {
      setSaving(false);
    }
  };

  const allSpacesComplete = spaces.length > 0 &&
    spaces.every(space => progressData.get(space.id) === 100);

  if (loading) {
    return (
      <Dialog open={open} onOpenChange={onOpenChange}>
        <DialogContent className="max-w-2xl">
          <DialogHeader>
            <DialogTitle>Loading...</DialogTitle>
          </DialogHeader>
          <div className="py-8 text-center text-muted-foreground">
            Loading space data...
          </div>
        </DialogContent>
      </Dialog>
    );
  }

  if (spaces.length === 0) {
    return (
      <Dialog open={open} onOpenChange={onOpenChange}>
        <DialogContent className="max-w-2xl">
          <DialogHeader>
            <DialogTitle>No Spaces Defined</DialogTitle>
          </DialogHeader>
          <div className="py-8 text-center">
            <p className="text-muted-foreground mb-4">
              No spaces have been defined for this project. Please add spaces in Scope during the Planning phase.
            </p>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => onOpenChange(false)}>
              Close
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    );
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[90dvh] max-w-[calc(100vw-1.5rem)] overflow-y-auto sm:max-w-3xl">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            Report Progress: {stepTitle}
          </DialogTitle>
          <p className="text-sm text-muted-foreground mt-2">
            Enter the completed amount for each space in {getScalingUnitDisplay().toLowerCase()}. The step will be marked complete when all spaces reach 100%.
          </p>
        </DialogHeader>

        <div className="my-4">
          {allSpacesComplete && (
            <div className="flex items-center gap-2 p-3 bg-success/10 rounded-lg border border-success/40">
              <CheckCircle2 className="w-5 h-5 text-success" />
              <span className="text-sm font-medium text-success">
                All spaces complete! This step will be marked as done.
              </span>
            </div>
          )}

          <ul className="mt-4 divide-y rounded-lg border">
            {spaces.map((space) => (
              <li
                key={space.id}
                className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-4 gap-y-2 p-3 sm:grid-cols-[minmax(0,1fr)_12rem_3.5rem]"
              >
                <div className="min-w-0">
                  <p className="break-words font-medium">{space.space_name}</p>
                  <p className="text-sm text-muted-foreground">
                    {space.scale_value != null
                      ? `${space.scale_value.toLocaleString()} ${getScalingUnitDisplay().toLowerCase()} total`
                      : 'No size set in Scope'}
                  </p>
                </div>
                <span className="text-right text-sm font-medium tabular-nums sm:order-last">
                  {progressData.get(space.id)?.toFixed(0)}%
                </span>
                <Input
                  type="number"
                  inputMode="decimal"
                  min="0"
                  max={space.scale_value ?? undefined}
                  step="0.01"
                  value={completedAmounts.get(space.id) || ''}
                  disabled={space.scale_value == null}
                  onChange={(e) =>
                    handleAmountChange(space.id, e.target.value === '' ? 0 : Number(e.target.value))
                  }
                  className="col-span-2 h-11 sm:col-span-1 sm:h-10"
                  placeholder="0"
                  aria-label={`${getScalingUnitDisplay()} completed in ${space.space_name}`}
                />
              </li>
            ))}
          </ul>
        </div>

        <DialogFooter className="flex gap-2">
          <Button
            variant="outline"
            onClick={() => onOpenChange(false)}
            disabled={saving}
          >
            Cancel
          </Button>
          <Button
            onClick={handleReportProgress}
            disabled={saving}
          >
            {saving ? 'Saving...' : 'Report Progress'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
};
