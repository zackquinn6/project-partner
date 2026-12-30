import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { cn } from '@/lib/utils';
import {
  belowAppHeaderCenteredWindowClasses,
  belowAppHeaderOverlayClasses,
} from '@/utils/responsive';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Card, CardContent, CardDescription } from '@/components/ui/card';
import {
  Accordion,
  AccordionContent,
  AccordionItem,
  AccordionTrigger,
} from '@/components/ui/accordion';
import { Badge } from '@/components/ui/badge';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import {
  TrendingUp,
  Plus,
  Trash2,
  Upload,
  Edit,
  Save,
  DollarSign,
} from 'lucide-react';
import { PlanningToolWindowHeaderActions } from '@/components/PlanningWizardSteps/PlanningToolWindowHeaderActions';
import { PlanningToolContextBanner } from '@/components/PlanningWizardSteps/PlanningToolContextBanner';
import { PlanningToolKeyTakeawayBanner } from '@/components/PlanningWizardSteps/PlanningToolKeyTakeawayBanner';
import { getPlanningToolById } from '@/components/KickoffSteps/ProjectToolsStep';
import {
  PLANNING_TOOL_PRIMARY_CTA_CLASSNAME,
  PLANNING_TOOL_WINDOW_CONTENT_PADDING_CLASSNAME,
  PLANNING_TOOL_WINDOW_HEADER_CLASSNAME,
  PLANNING_TOOL_WINDOW_TITLE_CLASSNAME,
} from '@/components/PlanningWizardSteps/planningToolWindowChrome';
import { EditableTable, type EditableColumn, type EditableRowEdit, type EditableValues } from '@/components/EditableTable';
import { TableViewSwitch } from '@/components/TableViewSwitch';
import { useTableView } from '@/hooks/useTableView';
import { useToast } from '@/hooks/use-toast';
import { useProject } from '@/contexts/ProjectContext';
import { useAuth } from '@/contexts/AuthContext';
import { reportUserFacingError } from '@/utils/errorReporting';
import { supabase } from '@/integrations/supabase/client';
import type { Database } from '@/integrations/supabase/types';
import {
  BUDGET_MATERIAL_TIER_OPTIONS,
  assessQualityAlignment,
  budgetLinesHaveMissingPrices,
  budgetSourceLabel,
  buildBudgetPerformanceTotals,
  buildCostReductionOptions,
  calculateLineAmount,
  catalogEstimateAmount,
  clampUnitCost,
  formatCostReductionMessage,
  isBudgetMaterialTier,
  projectSizeLabel,
  unitCostForTier,
  type BudgetLineCategory,
  type BudgetMaterialTier,
} from '@/utils/projectBudget';
import { parseQualityGoalColumn, qualityGoalLabel } from '@/utils/qualityGoal';
import { appendSinglePlanningChangeEvent } from '@/utils/planningChangeTracking';
import { mergeRowOverrides } from '@/utils/shoppingRollup';
import {
  applyShoppingQualityTierToBudgetLines,
  buildHydrateContextFromRun,
  loadRunBudgetLines,
  refreshBudgetLineQuantities,
  syncProfileContingencyBudgetLine,
  syncRiskContingencyBudgetLine,
  syncShoppingBudgetForRun,
} from '@/utils/projectBudgetSync';

type RunBudgetLine = Database['public']['Tables']['project_run_budget_lines']['Row'];
type RunBudgetLineUpdate = Database['public']['Tables']['project_run_budget_lines']['Update'];

function isContingencyLine(line: RunBudgetLine): boolean {
  return line.source_kind === 'risk_contingency' || line.source_kind === 'profile_contingency';
}

interface ActualEntry {
  id: string;
  lineItemId?: string;
  description: string;
  amount: number;
  date: string;
  category: BudgetLineCategory;
  receiptUrl?: string;
  notes?: string;
}

interface ProjectBudgetingWindowProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Called on Save and Close only, so Cancel never completes the planning tool. */
  onPlanningToolSaved?: () => void;
}

const CATEGORIES: BudgetLineCategory[] = [
  'material',
  'labor',
  'tools',
  'tool-rentals',
  'other',
];

export const ProjectBudgetingWindow: React.FC<ProjectBudgetingWindowProps> = ({
  open,
  onOpenChange,
  onPlanningToolSaved,
}) => {
  const { toast } = useToast();
  const { user } = useAuth();
  const { currentProjectRun, updateProjectRun } = useProject();

  const [view, setView] = useTableView(open);
  const [runLines, setRunLines] = useState<RunBudgetLine[]>([]);
  /** Newest saved lines and spend, for edits that queue up faster than React renders. */
  const runLinesRef = useRef<RunBudgetLine[]>([]);
  const actualEntriesRef = useRef<ActualEntry[]>([]);
  /** False until the lines match the current shopping list, so a stale plan is never shown. */
  const [linesReady, setLinesReady] = useState(false);
  const [actualEntries, setActualEntries] = useState<ActualEntry[]>([]);
  const [budgetGoal, setBudgetGoal] = useState<string | number | null>(null);
  const [projectBudgetDraft, setProjectBudgetDraft] = useState('');
  const [projectMaterialTier, setProjectMaterialTier] =
    useState<BudgetMaterialTier | null>(null);
  const [contingencyAmountDraft, setContingencyAmountDraft] = useState('');
  const [contingencyPercentDraft, setContingencyPercentDraft] = useState('');
  const [priceDrafts, setPriceDrafts] = useState<Record<string, string>>({});
  const [qualityMismatchDismissed, setQualityMismatchDismissed] = useState(false);
  const [budgetingAccordionValue, setBudgetingAccordionValue] =
    useState<string>('plan-overview');
  const [performanceWindowOpen, setPerformanceWindowOpen] = useState(false);

  // User-added line form
  const [newItemSection, setNewItemSection] = useState('Unassigned');
  const [newItemName, setNewItemName] = useState('');
  const [newItemAmount, setNewItemAmount] = useState('');
  const [newItemCategory, setNewItemCategory] = useState<BudgetLineCategory>('material');

  // Actuals form
  const [newActualDescription, setNewActualDescription] = useState('');
  const [newActualAmount, setNewActualAmount] = useState('');
  const [newActualCategory, setNewActualCategory] = useState<BudgetLineCategory>('material');
  const [newActualDate, setNewActualDate] = useState(
    new Date().toISOString().split('T')[0]
  );
  const [selectedLineItemForActual, setSelectedLineItemForActual] = useState('');
  const [editingActualId, setEditingActualId] = useState<string | null>(null);

  const availablePhases = useMemo(() => {
    const phases = currentProjectRun?.phases;
    if (!phases || !Array.isArray(phases)) {
      return [{ id: 'unassigned', name: 'Unassigned' }];
    }
    const mapped = phases
      .map((phase) => ({
        id: phase.id,
        name: phase.name,
      }))
      .sort((a, b) => a.name.localeCompare(b.name));
    return [{ id: 'unassigned', name: 'Unassigned' }, ...mapped];
  }, [currentProjectRun?.phases]);

  const reloadRunLines = useCallback(async () => {
    if (!currentProjectRun?.id) {
      setRunLines([]);
      return;
    }
    try {
      const lines = await loadRunBudgetLines(currentProjectRun.id);
      runLinesRef.current = lines;
      setRunLines(lines);
      window.dispatchEvent(
        new CustomEvent('project-budget-updated', { detail: { projectRunId: currentProjectRun.id } })
      );
    } catch (error) {
      await reportUserFacingError({
        source: 'project_budgeting',
        operation: 'load_run_budget_lines',
        projectRunId: currentProjectRun.id,
        error,
        userMessage: 'Could not load budget plan lines.',
        notificationTitle: 'Budget load failed',
      });
    }
  }, [currentProjectRun?.id]);

  useEffect(() => {
    const handlePerformanceOpen = () => setPerformanceWindowOpen(true);
    const handlePerformanceClose = () => setPerformanceWindowOpen(false);
    window.addEventListener('performance-window-open', handlePerformanceOpen);
    window.addEventListener('performance-window-close', handlePerformanceClose);
    return () => {
      window.removeEventListener('performance-window-open', handlePerformanceOpen);
      window.removeEventListener('performance-window-close', handlePerformanceClose);
    };
  }, []);

  useEffect(() => {
    if (!open || !currentProjectRun) return;

    const budgetData = currentProjectRun.budget_data;
    const normalizedEntries: ActualEntry[] = (budgetData?.actualEntries || []).map(
      (entry: any) => ({
        id: entry.id || crypto.randomUUID(),
        lineItemId: entry.lineItemId,
        description: entry.description || '',
        amount: typeof entry.amount === 'number' ? entry.amount : parseFloat(entry.amount) || 0,
        date: entry.date || new Date().toISOString().split('T')[0],
        category: (entry.category as BudgetLineCategory) || 'other',
        receiptUrl: entry.receiptUrl,
        notes: entry.notes,
      })
    );
    actualEntriesRef.current = normalizedEntries;
    setActualEntries(normalizedEntries);

    const shopping = currentProjectRun.shopping_checklist_data as
      | { qualityTierPreference?: string }
      | undefined;
    const tier = isBudgetMaterialTier(shopping?.qualityTierPreference)
      ? shopping.qualityTierPreference
      : null;
    setProjectMaterialTier(tier);
    setQualityMismatchDismissed(false);
  }, [open, currentProjectRun]);

  useEffect(() => {
    if (!open || !currentProjectRun?.id || !user?.id) return;

    let cancelled = false;
    void (async () => {
      try {
        const { data, error } = await supabase
          .from('project_runs')
          .select('initial_budget')
          .eq('id', currentProjectRun.id)
          .eq('user_id', user.id)
          .maybeSingle();
        if (error) throw error;
        if (cancelled) return;
        const value = data?.initial_budget ?? currentProjectRun.initial_budget ?? null;
        setBudgetGoal(value);
        setProjectBudgetDraft(
          value != null && value !== '' ? String(value) : ''
        );
      } catch {
        const value = currentProjectRun.initial_budget ?? null;
        setBudgetGoal(value ?? null);
        setProjectBudgetDraft(value != null && value !== '' ? String(value) : '');
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [open, currentProjectRun?.id, currentProjectRun?.initial_budget, user?.id]);

  const totals = useMemo(
    () =>
      buildBudgetPerformanceTotals({
        lines: runLines,
        actualEntries,
        initialBudget: budgetGoal ?? currentProjectRun?.initial_budget,
      }),
    [runLines, actualEntries, budgetGoal, currentProjectRun?.initial_budget]
  );

  const sizeLabel = useMemo(
    () =>
      projectSizeLabel({
        initialSizing: currentProjectRun?.initial_sizing,
        scalingUnit: currentProjectRun?.scalingUnit,
      }),
    [currentProjectRun]
  );

  const reductionOptions = useMemo(() => {
    if (totals.overGoalBy == null || totals.overGoalBy <= 0) return [];
    return buildCostReductionOptions({
      lines: runLines.map((l) => ({
        id: l.id,
        line_title: l.line_title,
        category: l.category,
        selected_quality_tier: l.selected_quality_tier,
        selected_unit_cost: l.selected_unit_cost,
        quantity: Number(l.quantity),
        calculated_amount: l.calculated_amount,
        unit_cost_min: l.unit_cost_min,
        unit_cost_max: l.unit_cost_max,
        unit_cost_economy: l.unit_cost_economy,
        unit_cost_mid: l.unit_cost_mid,
        unit_cost_premium: l.unit_cost_premium,
        source_kind: l.source_kind,
      })),
      overGoalBy: totals.overGoalBy,
      sizeLabel,
    });
  }, [runLines, totals.overGoalBy, sizeLabel]);

  const installQualityGoal = parseQualityGoalColumn(currentProjectRun?.initial_quality_goal);
  const qualityAlignment = useMemo(
    () =>
      projectMaterialTier
        ? assessQualityAlignment({
            initialQualityGoal: currentProjectRun?.initial_quality_goal,
            materialTier: projectMaterialTier,
          })
        : null,
    [currentProjectRun?.initial_quality_goal, projectMaterialTier]
  );
  const missingPrices = budgetLinesHaveMissingPrices(runLines);
  const catalogEstimateTotal = runLines.reduce((sum, line) => {
    const amount = catalogEstimateAmount(line.catalog_unit_cost, line.quantity);
    return amount == null ? sum : sum + amount;
  }, 0);
  const contingencyLine = runLines.find(
    (line) => line.source_kind === 'risk_contingency' || line.source_kind === 'profile_contingency'
  );

  const saveActualEntries = async (update: (entries: ActualEntry[]) => ActualEntry[]) => {
    if (!currentProjectRun) return;
    const entries = update(actualEntriesRef.current);
    actualEntriesRef.current = entries;
    setActualEntries(entries);
    await updateProjectRun((current) => ({
      ...current,
      budget_data: {
        lineItems: current.budget_data?.lineItems ?? [],
        actualEntries: entries,
        lastUpdated: new Date().toISOString(),
      },
    }));
  };

  const applyProjectBudgetGoal = async () => {
    if (!currentProjectRun) return;
    const asString = projectBudgetDraft.trim();
    const n = parseFloat(asString);
    if (!asString || !Number.isFinite(n) || n <= 0) {
      toast({
        title: 'Invalid amount',
        description: 'Enter a positive dollar amount for the kickoff goal.',
        variant: 'destructive',
      });
      return;
    }
    try {
      await updateProjectRun((current) => ({
        ...current,
        initial_budget: asString,
      }));
      setBudgetGoal(asString);
      toast({ title: 'Kickoff goal saved' });
    } catch (error) {
      await reportUserFacingError({
        source: 'project_budgeting',
        operation: 'save_initial_budget',
        projectRunId: currentProjectRun.id,
        error,
        userMessage: 'Could not save kickoff budget goal.',
        notificationTitle: 'Budget goal save failed',
      });
    }
  };

  const persistShoppingTier = async (tier: BudgetMaterialTier) => {
    if (!currentProjectRun) return;
    await updateProjectRun((current) => ({
      ...current,
      shopping_checklist_data: {
        ...current.shopping_checklist_data,
        orderedItems: current.shopping_checklist_data?.orderedItems ?? [],
        qualityTierPreference: tier,
      },
    }));
  };

  const handleProjectMaterialTierChange = async (tier: BudgetMaterialTier) => {
    if (!currentProjectRun?.id) return;
    setProjectMaterialTier(tier);
    setQualityMismatchDismissed(false);
    try {
      await persistShoppingTier(tier);
      await applyShoppingQualityTierToBudgetLines(currentProjectRun.id, tier, {
        respectOverrides: true,
      });
      await syncShoppingBudgetForRun(currentProjectRun.id);
      await reloadRunLines();
      toast({ title: 'Material grade updated' });
    } catch (error) {
      await reportUserFacingError({
        source: 'project_budgeting',
        operation: 'apply_material_tier',
        projectRunId: currentProjectRun.id,
        error,
        userMessage: 'Could not update material grade on budget lines.',
        notificationTitle: 'Material grade sync failed',
      });
    }
  };

  const matchMaterialsToInstallGoal = async () => {
    if (!qualityAlignment?.installGoal || !qualityAlignment.typicalTier) return;
    await handleProjectMaterialTierChange(qualityAlignment.typicalTier);
  };

  const updateRunLine = async (
    lineId: string,
    patch: Partial<RunBudgetLine>
  ) => {
    const { error } = await supabase
      .from('project_run_budget_lines')
      .update({ ...patch, updated_at: new Date().toISOString() })
      .eq('id', lineId);
    if (error) throw error;
    await reloadRunLines();
  };

  const applyLowerCostOption = async (lineId: string) => {
    const option = reductionOptions.find((o) => o.lineId === lineId);
    const line = runLines.find((l) => l.id === lineId);
    if (!option || !line) return;

    const nextTier = option.nextTier ?? 'economy';
    try {
      await updateRunLine(lineId, {
        selected_quality_tier: nextTier,
        selected_unit_cost: option.lowerUnitCost,
        calculated_amount: calculateLineAmount(option.lowerUnitCost, Number(line.quantity)),
        tier_overridden: true,
      });
      setQualityMismatchDismissed(false);
      toast({ title: 'Line cost lowered' });
    } catch (error) {
      await reportUserFacingError({
        source: 'project_budgeting',
        operation: 'apply_cost_reduction',
        projectRunId: currentProjectRun?.id,
        error,
        userMessage: 'Could not apply cost reduction.',
        notificationTitle: 'Cost reduction failed',
      });
    }
  };

  const applyProjectWideLowerTier = async () => {
    const lower =
      projectMaterialTier === 'premium'
        ? 'mid'
        : projectMaterialTier === 'mid'
          ? 'economy'
          : null;
    if (!lower) {
      toast({
        title: 'Already at Budget grade',
        description: 'Lower individual line unit costs toward each line minimum.',
      });
      return;
    }
    await handleProjectMaterialTierChange(lower);
  };

  const logPlanLineChange = (summary: string, detail: Record<string, unknown>) =>
    appendSinglePlanningChangeEvent({
      projectRunId: currentProjectRun!.id,
      userId: user?.id,
      planningCompletedAt: currentProjectRun!.planningCompletedAt,
      event: { planning_tool: 'budget', change_summary: summary, change_detail: detail },
    });

  /** The one write path for plan-line edits, from the cards and the table. */
  const saveLineEdits = async (edits: EditableRowEdit<RunBudgetLine>[]) => {
    if (!currentProjectRun?.id) return;
    const runId = currentProjectRun.id;
    const priceChanges: Record<string, number | null> = {};
    const quantityChanges: Record<string, number | null> = {};
    const patches: Array<{ id: string; patch: RunBudgetLineUpdate }> = [];
    let recalculateQuantities = false;

    try {
      for (const { row, values } of edits) {
        const line = runLinesRef.current.find((item) => item.id === row.id);
        if (!line) throw new Error(`Budget line ${row.id} is no longer on the plan.`);
        const patch: RunBudgetLineUpdate = {};
        let unitCost = line.selected_unit_cost;
        let quantity: number | null = line.quantity;

        if (typeof values.title === 'string') patch.line_title = values.title;
        if (typeof values.category === 'string') patch.category = values.category;
        if ('section' in values) patch.section_label = values.section as string | null;
        if (isBudgetMaterialTier(values.grade)) {
          const gradeCost = clampUnitCost(unitCostForTier(line, values.grade), line.unit_cost_min, line.unit_cost_max);
          patch.selected_quality_tier = values.grade;
          // Without a price for this grade, the line keeps the price it already has.
          if (gradeCost != null) {
            unitCost = gradeCost;
            patch.tier_overridden = true;
          }
        }
        if ('unitCost' in values) {
          unitCost = values.unitCost as number | null;
          patch.tier_overridden = line.shopping_item_key ? unitCost != null : true;
          if (line.shopping_item_key) priceChanges[line.shopping_item_key] = unitCost;
          if (line.source_kind === 'user') {
            patch.unit_cost_min = unitCost;
            patch.unit_cost_max = unitCost;
            patch.unit_cost_economy = unitCost;
            patch.unit_cost_mid = unitCost;
            patch.unit_cost_premium = unitCost;
          }
        }
        if ('quantity' in values) {
          const nextQuantity = values.quantity as number | null;
          if (line.shopping_item_key) {
            quantityChanges[line.shopping_item_key] = nextQuantity;
          } else if (nextQuantity == null) {
            patch.quantity_overridden = false;
            recalculateQuantities = true;
          } else {
            quantity = nextQuantity;
            patch.quantity = nextQuantity;
            patch.quantity_overridden = true;
          }
        }
        patch.selected_unit_cost = unitCost;
        patch.calculated_amount = calculateLineAmount(unitCost, quantity);
        patches.push({ id: line.id, patch });
      }

      const shoppingChanged =
        Object.keys(priceChanges).length > 0 || Object.keys(quantityChanges).length > 0;
      if (shoppingChanged) {
        await updateProjectRun((current) => {
          const shopping = current.shopping_checklist_data;
          return {
            ...current,
            shopping_checklist_data: {
              ...shopping,
              orderedItems: shopping?.orderedItems ?? [],
              unitPrices: mergeRowOverrides(shopping?.unitPrices ?? {}, priceChanges),
              quantityOverrides: mergeRowOverrides(shopping?.quantityOverrides ?? {}, quantityChanges),
            },
          };
        });
      }
      for (const { id, patch } of patches) {
        const { error } = await supabase
          .from('project_run_budget_lines')
          .update({ ...patch, updated_at: new Date().toISOString() })
          .eq('id', id);
        if (error) throw error;
      }
      if (recalculateQuantities) {
        await refreshBudgetLineQuantities(runId, await buildHydrateContextFromRun(runId));
      }
      if (shoppingChanged) await syncShoppingBudgetForRun(runId);

      await logPlanLineChange(
        edits.length === 1
          ? `Plan line "${edits[0].row.line_title}" updated.`
          : `${edits.length} plan lines updated.`,
        {
          kind: 'budget_lines',
          lines: edits.map(({ row, values }) => ({ title: row.line_title, changes: values })),
        }
      );
    } catch (error) {
      await reportUserFacingError({
        source: 'project_budgeting',
        operation: 'save_plan_line_edits',
        projectRunId: runId,
        error,
        userMessage: 'Could not save every change to the plan lines. The list shows what was saved.',
        notificationTitle: 'Plan line save failed',
      });
    }
    await reloadRunLines();
  };

  /** Reports a failure and rejects, so the caller can keep what was typed. */
  const insertUserLines = async (
    lines: Array<{
      title: string;
      section: string | null;
      category: string;
      costUnit: 'lump_sum' | 'per_unit';
      quantity: number;
      unitCost: number | null;
    }>
  ) => {
    if (!currentProjectRun?.id) return;
    try {
      const firstOrder = runLinesRef.current.length;
      const { error } = await supabase.from('project_run_budget_lines').insert(
        lines.map((line, index) => ({
          project_run_id: currentProjectRun.id,
          template_budget_line_id: null,
          line_title: line.title,
          category: line.category,
          section_label: line.section,
          cost_unit: line.costUnit,
          unit_cost_min: line.unitCost,
          unit_cost_max: line.unitCost,
          unit_cost_economy: line.unitCost,
          unit_cost_mid: line.unitCost,
          unit_cost_premium: line.unitCost,
          selected_quality_tier: projectMaterialTier,
          selected_unit_cost: line.unitCost,
          quantity: line.quantity,
          calculated_amount: calculateLineAmount(line.unitCost, line.quantity),
          scales_with_project: false,
          quantity_per_scaling_unit: line.quantity,
          base_quantity: line.quantity,
          tier_overridden: true,
          quantity_overridden: true,
          source_kind: 'user',
          display_order: firstOrder + index,
        }))
      );
      if (error) throw error;
      await logPlanLineChange(
        lines.length === 1 ? `Plan line "${lines[0].title}" added.` : `${lines.length} plan lines added.`,
        { kind: 'budget_lines_added', titles: lines.map((line) => line.title) }
      );
      await reloadRunLines();
    } catch (error) {
      await reportUserFacingError({
        source: 'project_budgeting',
        operation: 'add_user_budget_line',
        projectRunId: currentProjectRun.id,
        error,
        userMessage: 'Could not add budget line.',
        notificationTitle: 'Budget line add failed',
      });
      throw error;
    }
  };

  const addUserBudgetLine = async () => {
    if (!currentProjectRun?.id || !newItemName.trim() || !newItemAmount) {
      toast({
        title: 'Missing fields',
        description: 'Enter an item name and budgeted amount.',
        variant: 'destructive',
      });
      return;
    }
    const amount = parseFloat(newItemAmount);
    if (!Number.isFinite(amount) || amount < 0) return;

    try {
      await insertUserLines([
        {
          title: newItemName.trim(),
          section: newItemSection,
          category: newItemCategory,
          costUnit: 'lump_sum',
          quantity: 1,
          unitCost: amount,
        },
      ]);
    } catch {
      return;
    }
    setNewItemName('');
    setNewItemAmount('');
  };

  const deleteUserBudgetLine = async (line: RunBudgetLine) => {
    if (line.template_budget_line_id || line.source_kind === 'risk_contingency') {
      toast({
        title: 'Template line',
        description: 'Catalog and risk lines stay on the plan; adjust tier or unit cost instead.',
      });
      return;
    }
    try {
      const { error } = await supabase
        .from('project_run_budget_lines')
        .delete()
        .eq('id', line.id);
      if (error) throw error;
      await logPlanLineChange(`Plan line "${line.line_title}" removed.`, {
        kind: 'budget_line_removed',
        title: line.line_title,
      });
      await reloadRunLines();
    } catch (error) {
      await reportUserFacingError({
        source: 'project_budgeting',
        operation: 'delete_user_budget_line',
        projectRunId: currentProjectRun?.id,
        error,
        userMessage: 'Could not delete budget line.',
        notificationTitle: 'Budget line delete failed',
      });
    }
  };

  const addOrUpdateActual = async () => {
    if (!newActualDescription.trim() || !newActualAmount) {
      toast({
        title: 'Missing fields',
        description: 'Enter a description and amount.',
        variant: 'destructive',
      });
      return;
    }
    const amount = parseFloat(newActualAmount);
    if (!Number.isFinite(amount)) return;

    const fields = {
      description: newActualDescription.trim(),
      amount,
      date: newActualDate,
      category: newActualCategory,
      lineItemId: selectedLineItemForActual || undefined,
    };

    try {
      await saveActualEntries((entries) =>
        editingActualId
          ? entries.map((e) => (e.id === editingActualId ? { ...e, ...fields } : e))
          : [...entries, { id: crypto.randomUUID(), ...fields }]
      );
      setNewActualDescription('');
      setNewActualAmount('');
      setSelectedLineItemForActual('');
      setEditingActualId(null);
      toast({ title: editingActualId ? 'Spend updated' : 'Spend recorded' });
    } catch (error) {
      await reportUserFacingError({
        source: 'project_budgeting',
        operation: 'save_actual_entry',
        projectRunId: currentProjectRun?.id,
        error,
        userMessage: 'Could not save actual spend.',
        notificationTitle: 'Spend save failed',
      });
    }
  };

  const startEditActual = (entry: ActualEntry) => {
    setEditingActualId(entry.id);
    setNewActualDescription(entry.description);
    setNewActualAmount(String(entry.amount));
    setNewActualDate(entry.date);
    setNewActualCategory(entry.category);
    setSelectedLineItemForActual(entry.lineItemId || '');
    setBudgetingAccordionValue('actual-spend');
  };

  const deleteActual = async (id: string) => {
    try {
      await saveActualEntries((entries) => entries.filter((e) => e.id !== id));
      if (editingActualId === id) setEditingActualId(null);
    } catch (error) {
      await reportUserFacingError({
        source: 'project_budgeting',
        operation: 'delete_actual_entry',
        projectRunId: currentProjectRun?.id,
        error,
        userMessage: 'Could not delete spend entry.',
        notificationTitle: 'Spend delete failed',
      });
    }
  };

  const handleReceiptUpload = async (
    entryId: string,
    file: File | null
  ) => {
    if (!file || !user || !currentProjectRun) return;
    try {
      const path = `${user.id}/${currentProjectRun.id}/${entryId}-${file.name}`;
      const { error: uploadError } = await supabase.storage
        .from('project-receipts')
        .upload(path, file, { upsert: true });
      if (uploadError) throw uploadError;
      const { data: publicUrl } = supabase.storage
        .from('project-receipts')
        .getPublicUrl(path);
      await saveActualEntries((entries) =>
        entries.map((e) => (e.id === entryId ? { ...e, receiptUrl: publicUrl.publicUrl } : e))
      );
    } catch (error) {
      await reportUserFacingError({
        source: 'project_budgeting',
        operation: 'upload_receipt',
        projectRunId: currentProjectRun.id,
        error,
        userMessage: 'Could not upload receipt.',
        notificationTitle: 'Receipt upload failed',
      });
    }
  };

  // Refresh qty drivers, risk contingency, and lines when opening
  useEffect(() => {
    if (!open || !currentProjectRun?.id) return;
    let cancelled = false;
    setLinesReady(false);
    void (async () => {
      try {
        const ctx = await buildHydrateContextFromRun(currentProjectRun.id);
        if (cancelled) return;
        await refreshBudgetLineQuantities(currentProjectRun.id, ctx);
        await syncShoppingBudgetForRun(currentProjectRun.id);
        if (ctx.contingencyPercent != null && ctx.contingencyPercent > 0) {
          await syncProfileContingencyBudgetLine(currentProjectRun.id, ctx.contingencyPercent);
        } else {
          await syncRiskContingencyBudgetLine(currentProjectRun.id, {
            contingencyPercent: null,
          });
        }
      } catch (error) {
        await reportUserFacingError({
          source: 'project_budgeting',
          operation: 'refresh_budget_lines',
          projectRunId: currentProjectRun.id,
          error,
          userMessage: 'Could not update the budget from your shopping list. Showing the last saved lines.',
          notificationTitle: 'Budget refresh failed',
        });
      }
      if (cancelled) return;
      await reloadRunLines();
      if (!cancelled) setLinesReady(true);
    })();
    return () => {
      cancelled = true;
    };
  }, [open, currentProjectRun?.id, reloadRunLines]);

  if (!currentProjectRun) return null;

  const showMismatch =
    qualityAlignment != null &&
    !qualityAlignment.aligned &&
    qualityAlignment.installGoal != null &&
    !qualityMismatchDismissed;

  const saveLineUnitPrice = async (line: RunBudgetLine, rawValue: string) => {
    const trimmed = rawValue.trim();
    const parsed = trimmed ? Number.parseFloat(trimmed) : null;
    if (trimmed && (!Number.isFinite(parsed) || (parsed as number) < 0)) {
      toast({
        title: 'Invalid price',
        description: 'Enter a unit price of 0 or greater.',
        variant: 'destructive',
      });
      return;
    }
    if (parsed !== line.selected_unit_cost) {
      await saveLineEdits([{ row: line, values: { unitCost: parsed } }]);
    }
    setPriceDrafts(({ [line.id]: _saved, ...rest }) => rest);
  };

  const planLineColumns: EditableColumn<RunBudgetLine>[] = [
    {
      id: 'section',
      header: 'Section',
      type: 'select',
      options: availablePhases.map((phase) => ({ value: phase.name, label: phase.name })),
      value: (line) => line.section_label,
      editable: (line) => line.source_kind === 'user',
      className: 'min-w-[9rem]',
    },
    {
      id: 'title',
      header: 'Title',
      type: 'text',
      required: true,
      value: (line) => line.line_title,
      editable: (line) => line.source_kind === 'user',
      className: 'min-w-[14rem]',
    },
    {
      id: 'category',
      header: 'Category',
      type: 'select',
      required: true,
      options: CATEGORIES.map((category) => ({ value: category, label: category })),
      value: (line) => line.category,
      editable: (line) => line.source_kind === 'user',
      className: 'min-w-[7rem]',
    },
    {
      id: 'quantity',
      header: 'Qty',
      type: 'number',
      min: 0,
      required: true,
      value: (line) => line.quantity,
      editable: (line) => !isContingencyLine(line),
      // Emptying a catalog or shopping quantity returns it to the calculated number.
      clearable: (line) => line.source_kind !== 'user',
      overridden: (line) => line.source_kind !== 'user' && line.quantity_overridden,
      className: 'min-w-[5rem]',
    },
    {
      id: 'unitCost',
      header: 'Unit cost',
      type: 'number',
      min: 0,
      value: (line) => line.selected_unit_cost,
      editable: (line) => !isContingencyLine(line),
      overridden: (line) => line.source_kind !== 'user' && line.tier_overridden,
      className: 'min-w-[6rem]',
    },
    {
      id: 'amount',
      header: 'Amount',
      type: 'number',
      value: (line) => line.calculated_amount,
      editable: () => false,
      inNewRow: false,
      className: 'min-w-[6rem]',
    },
    {
      id: 'grade',
      header: 'Grade',
      type: 'select',
      options: BUDGET_MATERIAL_TIER_OPTIONS.map(({ value, label }) => ({ value, label })),
      value: (line) => line.selected_quality_tier,
      // Added lines carry one price, so a grade would not change anything.
      editable: (line) => !isContingencyLine(line) && line.source_kind !== 'user',
      clearable: () => false,
      inNewRow: false,
      className: 'min-w-[8rem]',
    },
    {
      id: 'source',
      header: 'Source',
      type: 'text',
      value: (line) => budgetSourceLabel(line.source_kind),
      editable: () => false,
      inNewRow: false,
      className: 'min-w-[7rem]',
    },
  ];

  const spendColumns: EditableColumn<ActualEntry>[] = [
    { id: 'date', header: 'Date', type: 'date', required: true, value: (entry) => entry.date },
    {
      id: 'description',
      header: 'Description',
      type: 'text',
      required: true,
      value: (entry) => entry.description,
      className: 'min-w-[14rem]',
    },
    {
      id: 'amount',
      header: 'Amount',
      type: 'number',
      required: true,
      value: (entry) => entry.amount,
      className: 'min-w-[6rem]',
    },
    {
      id: 'category',
      header: 'Category',
      type: 'select',
      required: true,
      options: CATEGORIES.map((category) => ({ value: category, label: category })),
      value: (entry) => entry.category,
      className: 'min-w-[7rem]',
    },
    {
      id: 'lineItemId',
      header: 'Plan line',
      type: 'select',
      options: runLines.map((line) => ({ value: line.id, label: line.line_title })),
      value: (entry) => (runLines.some((line) => line.id === entry.lineItemId) ? entry.lineItemId! : null),
      className: 'min-w-[12rem]',
    },
  ];

  const spendFields = (values: EditableValues): Partial<ActualEntry> => ({
    ...values,
    ...('lineItemId' in values
      ? { lineItemId: values.lineItemId == null ? undefined : String(values.lineItemId) }
      : {}),
  });

  const saveHomeownerContingency = async (mode: 'amount' | 'percent') => {
    if (!currentProjectRun?.id) return;
    try {
      if (mode === 'amount') {
        const amount = Number.parseFloat(contingencyAmountDraft);
        if (!Number.isFinite(amount) || amount < 0) {
          toast({
            title: 'Invalid amount',
            description: 'Enter a contingency amount of 0 or greater.',
            variant: 'destructive',
          });
          return;
        }
        await syncRiskContingencyBudgetLine(currentProjectRun.id, { amount });
      } else {
        const percent = Number.parseFloat(contingencyPercentDraft);
        if (!Number.isFinite(percent) || percent < 0) {
          toast({
            title: 'Invalid percentage',
            description: 'Enter a contingency percentage of 0 or greater.',
            variant: 'destructive',
          });
          return;
        }
        await syncRiskContingencyBudgetLine(currentProjectRun.id, { contingencyPercent: percent });
      }
      await reloadRunLines();
    } catch (error) {
      await reportUserFacingError({
        source: 'project_budgeting',
        operation: 'save_contingency',
        projectRunId: currentProjectRun.id,
        error,
        userMessage: 'Could not save contingency.',
        notificationTitle: 'Contingency save failed',
      });
    }
  };

  return (
    <Dialog
      open={open}
      onOpenChange={(newOpen) => {
        if (!newOpen && !performanceWindowOpen) onOpenChange(false);
      }}
      modal={false}
    >
      <DialogContent
          overlayClassName={cn(
            'bg-black/60 backdrop-blur-md z-[90]',
            belowAppHeaderOverlayClasses
          )}
          className={cn(
            'fixed inset-0 z-[91] left-0 top-0 max-w-none max-h-none translate-x-0 translate-y-0 md:fixed',
            belowAppHeaderCenteredWindowClasses,
            'bg-background md:border md:rounded-lg shadow-lg p-0 gap-0',
            'flex flex-col overflow-hidden'
          )}
          onPointerDownOutside={(e) => {
            if (performanceWindowOpen) {
              e.preventDefault();
              return;
            }
            const target = e.target as HTMLElement;
            if (
              target.closest('[data-dialog-content]') &&
              target.closest('[data-dialog-content]') !== e.currentTarget
            ) {
              e.preventDefault();
            }
          }}
          // The menu that opened Budget takes focus back as it closes. That is not a dismissal.
          onFocusOutside={(e) => e.preventDefault()}
        >
          <DialogHeader
            className={cn(PLANNING_TOOL_WINDOW_HEADER_CLASSNAME, 'flex-shrink-0')}
          >
            <div className="min-w-0 flex-1 space-y-1">
              <DialogTitle
                className={cn(PLANNING_TOOL_WINDOW_TITLE_CLASSNAME, 'flex items-center gap-2')}
              >
                <DollarSign className="h-5 w-5 shrink-0 text-primary" aria-hidden />
                Budget
              </DialogTitle>
              <p className="mt-1 text-sm font-normal leading-snug text-muted-foreground">
                {getPlanningToolById('budget').purpose}
              </p>
            </div>
            <PlanningToolWindowHeaderActions
              onCancel={() => onOpenChange(false)}
              onSaveAndClose={() => {
                onPlanningToolSaved?.();
                onOpenChange(false);
              }}
            />
          </DialogHeader>

          <div
            className={cn(
              'flex-1 overflow-y-auto',
              PLANNING_TOOL_WINDOW_CONTENT_PADDING_CLASSNAME
            )}
          >
            <PlanningToolKeyTakeawayBanner
              takeaway={getPlanningToolById('budget').keyTakeaway}
              className="mb-3"
            />
            {!linesReady ? (
              <p className="py-10 text-center text-sm text-muted-foreground" role="status">
                Pulling in your shopping list...
              </p>
            ) : (
            <>
            <PlanningToolContextBanner
              projectRun={currentProjectRun}
              label="Plan target"
              detail={
                totals.target > 0
                  ? `$${totals.target.toLocaleString('en-US', {
                      minimumFractionDigits: 2,
                      maximumFractionDigits: 2,
                    })}`
                  : null
              }
              flush
              className="mb-4"
              trailing={
                totals.goal != null ? (
                  <>
                    <div className="mb-1 text-xs text-muted-foreground">
                      Kickoff goal
                    </div>
                    <div className="text-sm text-muted-foreground">
                      ${totals.goal.toFixed(2)}
                    </div>
                  </>
                ) : null
              }
            />

            <div className="mb-4 flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
              <div className="grid flex-1 grid-cols-3 gap-3">
                <div>
                  <div className="text-xs text-muted-foreground md:text-sm">
                    Plan target
                  </div>
                  <div className="text-xl font-bold md:text-2xl">
                    {missingPrices ? 'Incomplete' : `$${totals.target.toFixed(2)}`}
                  </div>
                  {missingPrices ? (
                    <div className="text-xs text-muted-foreground">
                      Known prices ${totals.target.toFixed(2)}
                    </div>
                  ) : null}
                  <div className="text-xs text-muted-foreground">
                    Catalog estimate ${catalogEstimateTotal.toFixed(2)}
                  </div>
                </div>
                <div>
                  <div className="text-xs text-muted-foreground md:text-sm">
                    Actual spent
                  </div>
                  <div className="text-xl font-bold md:text-2xl">
                    ${totals.actual.toFixed(2)}
                  </div>
                </div>
                <div>
                  <div className="text-xs text-muted-foreground md:text-sm">
                    Vs target
                  </div>
                  <div
                    className={cn(
                      'text-xl font-bold md:text-2xl',
                      totals.actual > 0 &&
                        (totals.varianceVsTarget >= 0 ? 'text-success' : 'text-destructive-soft')
                    )}
                  >
                    ${totals.varianceVsTarget.toFixed(2)}
                  </div>
                </div>
              </div>
              <TableViewSwitch view={view} onViewChange={setView} />
              <Button
                variant="outline"
                size="sm"
                className="h-11 w-full md:h-9 md:w-auto"
                onClick={(e) => {
                  e.stopPropagation();
                  setPerformanceWindowOpen(true);
                  window.dispatchEvent(new CustomEvent('performance-window-open'));
                  window.dispatchEvent(
                    new CustomEvent('open-app', {
                      detail: { actionKey: 'project-performance' },
                    })
                  );
                }}
              >
                <TrendingUp className="mr-2 h-4 w-4" />
                View Performance
              </Button>
            </div>

            <div className="mb-4 flex flex-wrap items-center gap-3">
              <div className="text-sm">
                <span className="text-muted-foreground">Install quality: </span>
                <span className="font-medium">
                  {installQualityGoal ? qualityGoalLabel(installQualityGoal) : 'Not set'}
                </span>
              </div>
              <div className="flex items-center gap-2">
                <Label className="text-sm text-muted-foreground">Materials</Label>
                <Select
                  value={projectMaterialTier ?? undefined}
                  onValueChange={(v) => {
                    if (isBudgetMaterialTier(v)) void handleProjectMaterialTierChange(v);
                  }}
                >
                  <SelectTrigger className="h-9 w-[180px]">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {BUDGET_MATERIAL_TIER_OPTIONS.map((opt) => (
                      <SelectItem key={opt.value} value={opt.value}>
                        {opt.label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </div>

            {!contingencyLine ? (
              <div className="mb-4 grid grid-cols-1 gap-3 rounded-lg border p-3 md:grid-cols-2">
                <div>
                  <Label htmlFor="contingency-amount">Contingency amount</Label>
                  <div className="mt-1 flex gap-2">
                    <Input
                      id="contingency-amount"
                      type="number"
                      min={0}
                      step="0.01"
                      value={contingencyAmountDraft}
                      onChange={(e) => setContingencyAmountDraft(e.target.value)}
                    />
                    <Button size="sm" onClick={() => void saveHomeownerContingency('amount')}>
                      Save
                    </Button>
                  </div>
                </div>
                <div>
                  <Label htmlFor="contingency-percent">Contingency percent</Label>
                  <div className="mt-1 flex gap-2">
                    <Input
                      id="contingency-percent"
                      type="number"
                      min={0}
                      step="0.1"
                      value={contingencyPercentDraft}
                      onChange={(e) => setContingencyPercentDraft(e.target.value)}
                    />
                    <Button size="sm" onClick={() => void saveHomeownerContingency('percent')}>
                      Save
                    </Button>
                  </div>
                </div>
              </div>
            ) : null}

            {showMismatch && qualityAlignment?.typicalTier && (
              <Alert className="mb-4">
                <AlertTitle>
                  {qualityAlignment?.installLabel} install with{' '}
                  {qualityAlignment?.materialLabel} materials
                </AlertTitle>
                <AlertDescription className="flex flex-col gap-2 sm:flex-row sm:items-center">
                  <span>
                    Workmanship and material grade can differ. Most plans align them.
                  </span>
                  <div className="flex gap-2">
                    <Button
                      size="sm"
                      onClick={() => void matchMaterialsToInstallGoal()}
                    >
                      Match materials to {qualityAlignment?.installLabel}
                    </Button>
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => setQualityMismatchDismissed(true)}
                    >
                      Keep both
                    </Button>
                  </div>
                </AlertDescription>
              </Alert>
            )}

            {totals.overGoalBy != null && totals.overGoalBy > 0 && (
              <Alert className="mb-4 border-destructive-soft/40">
                <AlertTitle>
                  Project is ${totals.overGoalBy.toFixed(2)} over kickoff goal
                </AlertTitle>
                <AlertDescription className="space-y-2">
                  {reductionOptions.length === 0 ? (
                    <p>Lower unit costs on plan lines or raise the kickoff goal.</p>
                  ) : (
                    <ul className="space-y-2">
                      {reductionOptions.map((opt) => (
                        <li
                          key={opt.lineId}
                          className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between"
                        >
                          <span className="text-sm">
                            {formatCostReductionMessage(opt)} Saves $
                            {opt.lineSavings.toFixed(2)}.
                          </span>
                          <Button
                            size="sm"
                            variant="outline"
                            onClick={() => void applyLowerCostOption(opt.lineId)}
                          >
                            Apply
                          </Button>
                        </li>
                      ))}
                    </ul>
                  )}
                  {projectMaterialTier !== 'economy' && (
                    <Button
                      size="sm"
                      variant="secondary"
                      onClick={() => void applyProjectWideLowerTier()}
                    >
                      Step materials down project-wide
                    </Button>
                  )}
                </AlertDescription>
              </Alert>
            )}

            <Accordion
              type="single"
              collapsible
              value={budgetingAccordionValue}
              onValueChange={(value) => setBudgetingAccordionValue(value || '')}
              className="w-full space-y-4"
            >
              <AccordionItem
                value="plan-overview"
                className="rounded-lg border bg-card px-4"
              >
                <AccordionTrigger className="py-4 text-lg font-semibold hover:no-underline">
                  Plan lines ({runLines.length})
                </AccordionTrigger>
                <AccordionContent className="space-y-3 pb-4">
                  {runLines.length === 0 && (
                    <p className="text-sm text-muted-foreground">
                      No catalog budget lines on this run yet. Add a custom line below, or
                      author lines on the project template.
                    </p>
                  )}
                  {view === 'table' ? (
                    <EditableTable
                      label="Plan lines"
                      columns={planLineColumns}
                      rows={runLines}
                      getRowId={(line) => line.id}
                      onEdit={saveLineEdits}
                      onAdd={(rows) =>
                        insertUserLines(
                          rows.map((values) => ({
                            title: String(values.title),
                            section: (values.section ?? null) as string | null,
                            category: String(values.category),
                            costUnit: 'per_unit',
                            quantity: Number(values.quantity),
                            unitCost: (values.unitCost ?? null) as number | null,
                          }))
                        )
                      }
                      addLabel="Add custom line"
                      canDelete={(line) => line.source_kind === 'user'}
                      onDelete={deleteUserBudgetLine}
                    />
                  ) : (
                    <>
                  {runLines.map((line) => (
                    <Card key={line.id}>
                      <CardContent className="space-y-2 py-3">
                        <div className="flex flex-wrap items-start justify-between gap-2">
                          <div>
                            <div className="font-medium">{line.line_title}</div>
                            <div className="text-xs text-muted-foreground">
                              {budgetSourceLabel(line.source_kind)}
                              {line.section_label ? ` · ${line.section_label}` : ''}
                              {line.tier_overridden || line.quantity_overridden ? ' · overridden' : ''}
                            </div>
                            {line.contingency_percent != null && missingPrices ? (
                              <div className="text-xs text-warning-soft">
                                {Number(line.contingency_percent)}% of priced items only. Items without a
                                price are not covered yet.
                              </div>
                            ) : null}
                          </div>
                          <div className="text-right font-semibold">
                            {line.calculated_amount == null ? 'Price needed' : `$${Number(line.calculated_amount).toFixed(2)}`}
                          </div>
                        </div>
                        {line.source_kind !== 'risk_contingency' &&
                          line.source_kind !== 'profile_contingency' && (
                            <div className="flex flex-wrap gap-2">
                              {/* A grade sets the price, so a line without grade prices has no grade to pick. */}
                              {line.unit_cost_economy != null &&
                              line.unit_cost_mid != null &&
                              line.unit_cost_premium != null ? (
                                <Select
                                  value={
                                    isBudgetMaterialTier(line.selected_quality_tier)
                                      ? line.selected_quality_tier
                                      : undefined
                                  }
                                  onValueChange={(v) => {
                                    if (isBudgetMaterialTier(v)) {
                                      void saveLineEdits([{ row: line, values: { grade: v } }]);
                                    }
                                  }}
                                >
                                  <SelectTrigger className="h-9 w-[160px]">
                                    <SelectValue />
                                  </SelectTrigger>
                                  <SelectContent>
                                    {BUDGET_MATERIAL_TIER_OPTIONS.map((opt) => (
                                      <SelectItem key={opt.value} value={opt.value}>
                                        {opt.label}
                                      </SelectItem>
                                    ))}
                                  </SelectContent>
                                </Select>
                              ) : null}
                              <Input
                                className="h-9 w-28"
                                type="number"
                                min={0}
                                step="0.01"
                                value={
                                  priceDrafts[line.id] ??
                                  (line.selected_unit_cost != null ? String(line.selected_unit_cost) : '')
                                }
                                placeholder={line.selected_unit_cost == null ? 'Price needed' : undefined}
                                onChange={(e) =>
                                  setPriceDrafts((prev) => ({ ...prev, [line.id]: e.target.value }))
                                }
                                onBlur={(e) => void saveLineUnitPrice(line, e.target.value)}
                              />
                              <Badge variant="outline">
                                × {Number(line.quantity).toFixed(2)}
                              </Badge>
                              {line.catalog_unit_cost != null ? (
                                <Badge variant="secondary">
                                  Catalog ${Number(line.catalog_unit_cost).toFixed(2)}
                                </Badge>
                              ) : null}
                              {!line.template_budget_line_id &&
                                line.source_kind === 'user' && (
                                  <Button
                                    size="sm"
                                    variant="ghost"
                                    onClick={() => void deleteUserBudgetLine(line)}
                                  >
                                    <Trash2 className="h-4 w-4" />
                                  </Button>
                                )}
                            </div>
                          )}
                      </CardContent>
                    </Card>
                  ))}

                  <div className="grid grid-cols-1 gap-3 border-t pt-3 md:grid-cols-2">
                    <div>
                      <Label>Section / phase</Label>
                      <Select value={newItemSection} onValueChange={setNewItemSection}>
                        <SelectTrigger className="h-11 md:h-10">
                          <SelectValue placeholder="Select a phase" />
                        </SelectTrigger>
                        <SelectContent>
                          {availablePhases.map((phase) => (
                            <SelectItem key={phase.id} value={phase.name}>
                              {phase.name}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>
                    <div>
                      <Label>Item</Label>
                      <Input
                        value={newItemName}
                        onChange={(e) => setNewItemName(e.target.value)}
                        placeholder="Custom line"
                        className="h-11 md:h-10"
                      />
                    </div>
                    <div>
                      <Label>Amount</Label>
                      <Input
                        type="number"
                        value={newItemAmount}
                        onChange={(e) => setNewItemAmount(e.target.value)}
                        className="h-11 md:h-10"
                      />
                    </div>
                    <div>
                      <Label>Category</Label>
                      <Select
                        value={newItemCategory}
                        onValueChange={(v) =>
                          setNewItemCategory(v as BudgetLineCategory)
                        }
                      >
                        <SelectTrigger className="h-11 md:h-10">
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
                  </div>
                  <Button
                    type="button"
                    className={cn('h-11', PLANNING_TOOL_PRIMARY_CTA_CLASSNAME)}
                    onClick={() => void addUserBudgetLine()}
                  >
                    <Plus className="mr-2 h-4 w-4" />
                    Add custom line
                  </Button>
                    </>
                  )}
                </AccordionContent>
              </AccordionItem>

              <AccordionItem
                value="set-project-budget"
                className="rounded-lg border bg-card px-4"
              >
                <AccordionTrigger className="py-4 text-lg font-semibold hover:no-underline">
                  Kickoff goal
                </AccordionTrigger>
                <AccordionContent className="pb-4">
                  <CardDescription className="mb-4">
                    Early estimate before line calculations. Plan target above is the working
                    budget.
                  </CardDescription>
                  <div className="flex flex-col gap-3 sm:flex-row sm:items-end">
                    <div className="w-40 space-y-2">
                      <Label htmlFor="project-budget-goal-input">Amount (USD)</Label>
                      <Input
                        id="project-budget-goal-input"
                        type="number"
                        min={0}
                        step="0.01"
                        value={projectBudgetDraft}
                        onChange={(e) => setProjectBudgetDraft(e.target.value)}
                        placeholder="0.00"
                        className="h-11 md:h-10"
                      />
                    </div>
                    <Button
                      type="button"
                      className={cn(
                        'h-11 w-full shrink-0 sm:w-auto md:h-10',
                        PLANNING_TOOL_PRIMARY_CTA_CLASSNAME
                      )}
                      onClick={() => void applyProjectBudgetGoal()}
                    >
                      Save kickoff goal
                    </Button>
                  </div>
                </AccordionContent>
              </AccordionItem>

              <AccordionItem
                value="actual-spend"
                className="rounded-lg border bg-card px-4"
              >
                <AccordionTrigger className="py-4 text-lg font-semibold hover:no-underline">
                  Actual spend
                </AccordionTrigger>
                <AccordionContent className="space-y-4 pb-4">
                  {view === 'table' ? (
                    <EditableTable
                      label="Actual spend"
                      columns={spendColumns}
                      rows={actualEntries}
                      getRowId={(entry) => entry.id}
                      onEdit={(edits) =>
                        saveActualEntries((entries) =>
                          entries.map((entry) => {
                            const change = edits.find((item) => item.row.id === entry.id);
                            return change ? { ...entry, ...spendFields(change.values) } : entry;
                          })
                        )
                      }
                      onAdd={(rows) =>
                        saveActualEntries((entries) => [
                          ...entries,
                          ...rows.map(
                            (values) => ({ id: crypto.randomUUID(), ...spendFields(values) }) as ActualEntry
                          ),
                        ])
                      }
                      addLabel="Add spend"
                      canDelete={() => true}
                      onDelete={(entry) => deleteActual(entry.id)}
                    />
                  ) : (
                    <>
                  <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
                    <div>
                      <Label>Description</Label>
                      <Input
                        value={newActualDescription}
                        onChange={(e) => setNewActualDescription(e.target.value)}
                        className="h-11 md:h-10"
                      />
                    </div>
                    <div>
                      <Label>Amount</Label>
                      <Input
                        type="number"
                        value={newActualAmount}
                        onChange={(e) => setNewActualAmount(e.target.value)}
                        className="h-11 md:h-10"
                      />
                    </div>
                    <div>
                      <Label>Date</Label>
                      <Input
                        type="date"
                        value={newActualDate}
                        onChange={(e) => setNewActualDate(e.target.value)}
                        className="h-11 md:h-10"
                      />
                    </div>
                    <div>
                      <Label>Category</Label>
                      <Select
                        value={newActualCategory}
                        onValueChange={(v) =>
                          setNewActualCategory(v as BudgetLineCategory)
                        }
                      >
                        <SelectTrigger className="h-11 md:h-10">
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
                    <div className="md:col-span-2">
                      <Label>Match plan line (optional)</Label>
                      <Select
                        value={selectedLineItemForActual || 'none'}
                        onValueChange={(v) =>
                          setSelectedLineItemForActual(v === 'none' ? '' : v)
                        }
                      >
                        <SelectTrigger className="h-11 md:h-10">
                          <SelectValue placeholder="None" />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="none">None (new expense)</SelectItem>
                          {runLines.map((line) => (
                            <SelectItem key={line.id} value={line.id}>
                              {line.line_title}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>
                  </div>
                  <Button
                    type="button"
                    className={cn('h-11', PLANNING_TOOL_PRIMARY_CTA_CLASSNAME)}
                    onClick={() => void addOrUpdateActual()}
                  >
                    {editingActualId ? (
                      <>
                        <Save className="mr-2 h-4 w-4" />
                        Update spend
                      </>
                    ) : (
                      <>
                        <Plus className="mr-2 h-4 w-4" />
                        Record spend
                      </>
                    )}
                  </Button>
                  {editingActualId && (
                    <Button
                      type="button"
                      variant="outline"
                      onClick={() => {
                        setEditingActualId(null);
                        setNewActualDescription('');
                        setNewActualAmount('');
                      }}
                    >
                      Cancel edit
                    </Button>
                  )}

                  <div className="space-y-2">
                    {actualEntries.map((entry) => (
                      <Card key={entry.id}>
                        <CardContent className="flex flex-wrap items-center justify-between gap-2 py-3">
                          <div>
                            <div className="font-medium">{entry.description}</div>
                            <div className="text-xs text-muted-foreground">
                              {entry.date} · {entry.category} · ${entry.amount.toFixed(2)}
                              {entry.receiptUrl ? ' · receipt' : ''}
                            </div>
                          </div>
                          <div className="flex gap-1">
                            <label className="inline-flex h-9 cursor-pointer items-center rounded-md border px-2 text-xs">
                              <Upload className="mr-1 h-3 w-3" />
                              Receipt
                              <input
                                type="file"
                                accept="image/*,application/pdf"
                                className="hidden"
                                onChange={(e) =>
                                  void handleReceiptUpload(
                                    entry.id,
                                    e.target.files?.[0] ?? null
                                  )
                                }
                              />
                            </label>
                            <Button
                              size="sm"
                              variant="outline"
                              onClick={() => startEditActual(entry)}
                            >
                              <Edit className="h-4 w-4" />
                            </Button>
                            <Button
                              size="sm"
                              variant="ghost"
                              onClick={() => void deleteActual(entry.id)}
                            >
                              <Trash2 className="h-4 w-4" />
                            </Button>
                          </div>
                        </CardContent>
                      </Card>
                    ))}
                  </div>
                    </>
                  )}
                </AccordionContent>
              </AccordionItem>
            </Accordion>
            </>
            )}
          </div>
      </DialogContent>
    </Dialog>
  );
};
