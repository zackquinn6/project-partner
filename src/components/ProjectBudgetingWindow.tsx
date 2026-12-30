import React, { useCallback, useEffect, useMemo, useState } from 'react';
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
import {
  applyShoppingQualityTierToBudgetLines,
  buildHydrateContextFromRun,
  loadRunBudgetLines,
  persistShoppingUnitPrice,
  refreshBudgetLineQuantities,
  syncProfileContingencyBudgetLine,
  syncRiskContingencyBudgetLine,
  syncShoppingBudgetForRun,
} from '@/utils/projectBudgetSync';

type RunBudgetLine = Database['public']['Tables']['project_run_budget_lines']['Row'];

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

  const [runLines, setRunLines] = useState<RunBudgetLine[]>([]);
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
      setRunLines(lines);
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

  const saveActualEntries = async (entries: ActualEntry[]) => {
    if (!currentProjectRun) return;
    await updateProjectRun((current) => ({
      ...current,
      budget_data: {
        lineItems: current.budget_data?.lineItems ?? [],
        actualEntries: entries,
        lastUpdated: new Date().toISOString(),
      },
    }));
    setActualEntries(entries);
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
      const { error } = await supabase.from('project_run_budget_lines').insert({
        project_run_id: currentProjectRun.id,
        template_budget_line_id: null,
        line_title: newItemName.trim(),
        category: newItemCategory,
        section_label: newItemSection || 'Unassigned',
        cost_unit: 'lump_sum',
        unit_cost_min: amount,
        unit_cost_max: amount,
        unit_cost_economy: amount,
        unit_cost_mid: amount,
        unit_cost_premium: amount,
        selected_quality_tier: projectMaterialTier,
        selected_unit_cost: amount,
        quantity: 1,
        calculated_amount: amount,
        scales_with_project: false,
        quantity_per_scaling_unit: 1,
        base_quantity: 1,
        tier_overridden: true,
        quantity_overridden: true,
        source_kind: 'user',
        display_order: runLines.length,
      });
      if (error) throw error;
      setNewItemName('');
      setNewItemAmount('');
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
    }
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

  const setLineTier = async (line: RunBudgetLine, tier: BudgetMaterialTier) => {
    const unit = clampUnitCost(
      unitCostForTier(
        {
          unit_cost_min: line.unit_cost_min,
          unit_cost_max: line.unit_cost_max,
          unit_cost_economy: line.unit_cost_economy,
          unit_cost_mid: line.unit_cost_mid,
          unit_cost_premium: line.unit_cost_premium,
        },
        tier
      ),
      line.unit_cost_min,
      line.unit_cost_max
    );
    try {
      await updateRunLine(line.id, {
        selected_quality_tier: tier,
        selected_unit_cost: unit,
        calculated_amount: calculateLineAmount(unit, Number(line.quantity)),
        tier_overridden: true,
      });
    } catch (error) {
      await reportUserFacingError({
        source: 'project_budgeting',
        operation: 'set_line_tier',
        projectRunId: currentProjectRun?.id,
        error,
        userMessage: 'Could not update line material grade.',
        notificationTitle: 'Line update failed',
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

    let entries: ActualEntry[];
    if (editingActualId) {
      entries = actualEntries.map((e) =>
        e.id === editingActualId
          ? {
              ...e,
              description: newActualDescription.trim(),
              amount,
              date: newActualDate,
              category: newActualCategory,
              lineItemId: selectedLineItemForActual || undefined,
            }
          : e
      );
    } else {
      entries = [
        ...actualEntries,
        {
          id: crypto.randomUUID(),
          description: newActualDescription.trim(),
          amount,
          date: newActualDate,
          category: newActualCategory,
          lineItemId: selectedLineItemForActual || undefined,
        },
      ];
    }

    try {
      await saveActualEntries(entries);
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
      await saveActualEntries(actualEntries.filter((e) => e.id !== id));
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
      const entries = actualEntries.map((e) =>
        e.id === entryId ? { ...e, receiptUrl: publicUrl.publicUrl } : e
      );
      await saveActualEntries(entries);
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
    try {
      if (line.shopping_item_key && currentProjectRun?.id) {
        await persistShoppingUnitPrice(currentProjectRun.id, line.shopping_item_key, parsed);
      } else {
        await updateRunLine(line.id, {
          selected_unit_cost: parsed,
          calculated_amount: calculateLineAmount(parsed, Number(line.quantity)),
          tier_overridden: true,
        });
      }
      await reloadRunLines();
    } catch (error) {
      await reportUserFacingError({
        source: 'project_budgeting',
        operation: 'save_line_unit_price',
        projectRunId: currentProjectRun?.id,
        error,
        userMessage: 'Could not save the unit price.',
        notificationTitle: 'Budget price save failed',
      });
    }
  };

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
                              <Select
                                value={
                                  isBudgetMaterialTier(line.selected_quality_tier)
                                    ? line.selected_quality_tier
                                    : undefined
                                }
                                onValueChange={(v) => {
                                  if (isBudgetMaterialTier(v)) void setLineTier(line, v);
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
