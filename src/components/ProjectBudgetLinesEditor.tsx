import React, { useCallback, useEffect, useState } from 'react';
import { ResponsiveDialog } from '@/components/ResponsiveDialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Switch } from '@/components/ui/switch';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Trash2, Save } from 'lucide-react';
import { supabase } from '@/integrations/supabase/client';
import { useToast } from '@/hooks/use-toast';
import { reportUserFacingError } from '@/utils/errorReporting';
import {
  BUDGET_MATERIAL_TIER_OPTIONS,
  deriveTierFromMinMax,
  type BudgetLineCategory,
} from '@/utils/projectBudget';
import type { Database } from '@/integrations/supabase/types';

type TemplateBudgetLine = Database['public']['Tables']['project_budget_lines']['Row'];

interface ProjectBudgetLinesEditorProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  projectId: string;
  projectDisplayName?: string;
}

const CATEGORIES: BudgetLineCategory[] = [
  'material',
  'labor',
  'tools',
  'tool-rentals',
  'other',
];

const emptyDraft = () => ({
  line_title: '',
  line_description: '',
  category: 'material' as BudgetLineCategory,
  cost_unit: 'per_sqft',
  unit_cost_min: 1,
  unit_cost_max: 20,
  unit_cost_economy: 1,
  unit_cost_mid: 10.5,
  unit_cost_premium: 20,
  scales_with_project: true,
  quantity_per_scaling_unit: 1,
  base_quantity: 1,
  section_label: '',
});

export const ProjectBudgetLinesEditor: React.FC<ProjectBudgetLinesEditorProps> = ({
  open,
  onOpenChange,
  projectId,
  projectDisplayName,
}) => {
  const { toast } = useToast();
  const [lines, setLines] = useState<TemplateBudgetLine[]>([]);
  const [draft, setDraft] = useState(emptyDraft());
  const [editingId, setEditingId] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const loadLines = useCallback(async () => {
    if (!projectId) return;
    setLoading(true);
    try {
      const { data, error } = await supabase
        .from('project_budget_lines')
        .select('*')
        .eq('project_id', projectId)
        .order('display_order', { ascending: true });
      if (error) throw error;
      setLines(data ?? []);
    } catch (error) {
      await reportUserFacingError({
        source: 'budget_lines_editor',
        operation: 'load_template_budget_lines',
        projectId,
        error,
        userMessage: 'Could not load budget lines.',
        notificationTitle: 'Budget lines load failed',
      });
    } finally {
      setLoading(false);
    }
  }, [projectId]);

  useEffect(() => {
    if (open) void loadLines();
  }, [open, loadLines]);

  const applyMinMaxDerive = (min: number, max: number) => {
    const derived = deriveTierFromMinMax(min, max);
    setDraft((prev) => ({
      ...prev,
      unit_cost_min: min,
      unit_cost_max: max,
      ...derived,
    }));
  };

  const resetDraft = () => {
    setDraft(emptyDraft());
    setEditingId(null);
  };

  const startEdit = (line: TemplateBudgetLine) => {
    setEditingId(line.id);
    setDraft({
      line_title: line.line_title,
      line_description: line.line_description ?? '',
      category: line.category as BudgetLineCategory,
      cost_unit: line.cost_unit,
      unit_cost_min: Number(line.unit_cost_min),
      unit_cost_max: Number(line.unit_cost_max),
      unit_cost_economy: Number(line.unit_cost_economy),
      unit_cost_mid: Number(line.unit_cost_mid),
      unit_cost_premium: Number(line.unit_cost_premium),
      scales_with_project: line.scales_with_project,
      quantity_per_scaling_unit: Number(line.quantity_per_scaling_unit),
      base_quantity: Number(line.base_quantity),
      section_label: line.section_label ?? '',
    });
  };

  const saveLine = async () => {
    if (!draft.line_title.trim()) {
      toast({
        title: 'Title required',
        description: 'Enter a budget line title.',
        variant: 'destructive',
      });
      return;
    }

    const payload = {
      project_id: projectId,
      line_title: draft.line_title.trim(),
      line_description: draft.line_description.trim() || null,
      category: draft.category,
      cost_unit: draft.cost_unit.trim() || 'per_unit',
      unit_cost_min: draft.unit_cost_min,
      unit_cost_max: draft.unit_cost_max,
      unit_cost_economy: draft.unit_cost_economy,
      unit_cost_mid: draft.unit_cost_mid,
      unit_cost_premium: draft.unit_cost_premium,
      scales_with_project: draft.scales_with_project,
      quantity_per_scaling_unit: draft.quantity_per_scaling_unit,
      base_quantity: draft.base_quantity,
      section_label: draft.section_label.trim() || null,
      display_order: editingId
        ? lines.find((l) => l.id === editingId)?.display_order ?? lines.length
        : lines.length,
      updated_at: new Date().toISOString(),
    };

    try {
      if (editingId) {
        const { error } = await supabase
          .from('project_budget_lines')
          .update(payload)
          .eq('id', editingId);
        if (error) throw error;
      } else {
        const { error } = await supabase.from('project_budget_lines').insert(payload);
        if (error) throw error;
      }
      toast({ title: editingId ? 'Budget line updated' : 'Budget line added' });
      resetDraft();
      await loadLines();
    } catch (error) {
      await reportUserFacingError({
        source: 'budget_lines_editor',
        operation: 'save_template_budget_line',
        projectId,
        error,
        userMessage: 'Could not save budget line.',
        notificationTitle: 'Budget line save failed',
      });
    }
  };

  const deleteLine = async (id: string) => {
    try {
      const { error } = await supabase.from('project_budget_lines').delete().eq('id', id);
      if (error) throw error;
      if (editingId === id) resetDraft();
      await loadLines();
    } catch (error) {
      await reportUserFacingError({
        source: 'budget_lines_editor',
        operation: 'delete_template_budget_line',
        projectId,
        error,
        userMessage: 'Could not delete budget line.',
        notificationTitle: 'Budget line delete failed',
      });
    }
  };

  return (
    <ResponsiveDialog
      open={open}
      onOpenChange={onOpenChange}
      size="content-large"
      title={projectDisplayName ? `Budget lines - ${projectDisplayName}` : 'Budget lines'}
    >
      <div className="space-y-4">
        <p className="text-sm text-muted-foreground">
          Pre-define cost drivers for this project (unit ranges and material grades). Runs copy these at
          start.
        </p>

        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-base">
              {editingId ? 'Edit line' : 'Add line'}
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-3">
            <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
              <div>
                <Label>Title</Label>
                <Input
                  value={draft.line_title}
                  onChange={(e) => setDraft((d) => ({ ...d, line_title: e.target.value }))}
                  placeholder="e.g. Tile"
                />
              </div>
              <div>
                <Label>Category</Label>
                <Select
                  value={draft.category}
                  onValueChange={(v) =>
                    setDraft((d) => ({ ...d, category: v as BudgetLineCategory }))
                  }
                >
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {CATEGORIES.map((c) => (
                      <SelectItem key={c} value={c}>
                        {c}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div>
                <Label>Cost unit</Label>
                <Input
                  value={draft.cost_unit}
                  onChange={(e) => setDraft((d) => ({ ...d, cost_unit: e.target.value }))}
                  placeholder="per_sqft"
                />
              </div>
              <div>
                <Label>Section label</Label>
                <Input
                  value={draft.section_label}
                  onChange={(e) => setDraft((d) => ({ ...d, section_label: e.target.value }))}
                  placeholder="Optional phase/section"
                />
              </div>
            </div>

            <div>
              <Label>Description</Label>
              <Textarea
                value={draft.line_description}
                onChange={(e) => setDraft((d) => ({ ...d, line_description: e.target.value }))}
                rows={2}
              />
            </div>

            <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
              <div>
                <Label>Min $/unit</Label>
                <Input
                  type="number"
                  step="0.01"
                  value={draft.unit_cost_min}
                  onChange={(e) => {
                    const min = parseFloat(e.target.value) || 0;
                    applyMinMaxDerive(min, draft.unit_cost_max);
                  }}
                />
              </div>
              <div>
                <Label>Max $/unit</Label>
                <Input
                  type="number"
                  step="0.01"
                  value={draft.unit_cost_max}
                  onChange={(e) => {
                    const max = parseFloat(e.target.value) || 0;
                    applyMinMaxDerive(draft.unit_cost_min, max);
                  }}
                />
              </div>
              {BUDGET_MATERIAL_TIER_OPTIONS.map((tier) => {
                const key =
                  tier.value === 'economy'
                    ? 'unit_cost_economy'
                    : tier.value === 'premium'
                      ? 'unit_cost_premium'
                      : 'unit_cost_mid';
                return (
                  <div key={tier.value}>
                    <Label>{tier.label}</Label>
                    <Input
                      type="number"
                      step="0.01"
                      value={draft[key]}
                      onChange={(e) =>
                        setDraft((d) => ({
                          ...d,
                          [key]: parseFloat(e.target.value) || 0,
                        }))
                      }
                    />
                  </div>
                );
              })}
            </div>

            <div className="flex flex-wrap items-center gap-4">
              <div className="flex items-center gap-2">
                <Switch
                  checked={draft.scales_with_project}
                  onCheckedChange={(checked) =>
                    setDraft((d) => ({ ...d, scales_with_project: checked }))
                  }
                />
                <Label>Scales with project size</Label>
              </div>
              {draft.scales_with_project ? (
                <div className="w-40">
                  <Label>Qty per size unit</Label>
                  <Input
                    type="number"
                    step="0.01"
                    value={draft.quantity_per_scaling_unit}
                    onChange={(e) =>
                      setDraft((d) => ({
                        ...d,
                        quantity_per_scaling_unit: parseFloat(e.target.value) || 1,
                      }))
                    }
                  />
                </div>
              ) : (
                <div className="w-40">
                  <Label>Fixed quantity</Label>
                  <Input
                    type="number"
                    step="0.01"
                    value={draft.base_quantity}
                    onChange={(e) =>
                      setDraft((d) => ({
                        ...d,
                        base_quantity: parseFloat(e.target.value) || 1,
                      }))
                    }
                  />
                </div>
              )}
            </div>

            <div className="flex gap-2">
              <Button type="button" onClick={() => void saveLine()}>
                <Save className="mr-2 h-4 w-4" />
                {editingId ? 'Update' : 'Add'}
              </Button>
              {editingId && (
                <Button type="button" variant="outline" onClick={resetDraft}>
                  Cancel edit
                </Button>
              )}
            </div>
          </CardContent>
        </Card>

        <div className="space-y-2">
          <h3 className="text-sm font-semibold">
            Lines {loading ? '(loading…)' : `(${lines.length})`}
          </h3>
          {lines.length === 0 && !loading && (
            <p className="text-sm text-muted-foreground">No budget lines yet.</p>
          )}
          {lines.map((line) => (
            <Card key={line.id}>
              <CardContent className="flex items-start justify-between gap-3 py-3">
                <div>
                  <div className="font-medium">{line.line_title}</div>
                  <div className="text-xs text-muted-foreground">
                    {line.category} · ${Number(line.unit_cost_min).toFixed(2)}-
                    {Number(line.unit_cost_max).toFixed(2)}/{line.cost_unit}
                    {line.scales_with_project ? ' · scales with size' : ''}
                  </div>
                </div>
                <div className="flex gap-1">
                  <Button type="button" size="sm" variant="outline" onClick={() => startEdit(line)}>
                    Edit
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant="ghost"
                    onClick={() => void deleteLine(line.id)}
                  >
                    <Trash2 className="h-4 w-4" />
                  </Button>
                </div>
              </CardContent>
            </Card>
          ))}
        </div>

        <div className="flex justify-end">
          <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
            Done
          </Button>
        </div>
      </div>
    </ResponsiveDialog>
  );
};
