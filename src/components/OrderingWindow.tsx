import React, { useState, useEffect, useMemo, useRef } from "react";
import { ResponsiveDialog } from "@/components/ResponsiveDialog";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { ChevronLeft, ChevronRight, ShoppingCart, Eye, EyeOff, ExternalLink, Globe, Check, Maximize, Info, Calendar, AlertTriangle } from "lucide-react";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from "@/components/ui/accordion";
import { Slider } from "@/components/ui/slider";
import { Project, Material, Tool } from "@/interfaces/Project";
import { supabase } from "@/integrations/supabase/client";
import { useResponsive } from "@/hooks/useResponsive";
import { useProject } from "@/contexts/ProjectContext";
import { toast } from "sonner";
import { EditableTable, type EditableColumn, type EditableRowEdit, type EditableValues } from "@/components/EditableTable";
import { TableViewSwitch } from "@/components/TableViewSwitch";
import { useTableView } from "@/hooks/useTableView";
import { extractNeedDatesFromSchedule, detectScheduleChanges, createScheduleSnapshot } from "@/utils/shoppingUtils";
import { loadShoppingRollupForRun } from "@/utils/shoppingPlan";
import {
  mergeRowOverrides,
  readShoppingPreferences,
  selectedShoppingChoice,
  shoppingRowIsOrdered,
  type CustomShoppingItem,
  type ShoppingItemKind,
  type ShoppingRollup,
  type ShoppingRollupRow,
} from "@/utils/shoppingRollup";
import { applyShoppingPriceToBudgetLine, syncShoppingBudgetForRun } from "@/utils/projectBudgetSync";
import { format } from "date-fns";
import { reportUserFacingError } from "@/utils/errorReporting";
import { PLANNING_TOOL_PRIMARY_CTA_CLASSNAME } from "@/components/PlanningWizardSteps/planningToolWindowChrome";
import { PlanningToolContextBanner } from "@/components/PlanningWizardSteps/PlanningToolContextBanner";
import { PlanningToolKeyTakeawayBanner } from "@/components/PlanningWizardSteps/PlanningToolKeyTakeawayBanner";
import { getPlanningToolById } from "@/components/KickoffSteps/ProjectToolsStep";
import {
  isToolRequirementOwned,
  loadUserOwnedTools,
  OwnedToolRecord,
  ToolRequirementLike,
} from "@/utils/ownedToolsMatching";
import { isMaterialRiskLevel } from "@/utils/materialQuantity";
import { useAuth } from "@/contexts/AuthContext";
import { openToolioForProjectRun } from "@/utils/toolioHandoff";
import { usePartnerAppSettings } from "@/hooks/usePartnerAppSettings";
import { calculateLineAmount, isBudgetMaterialTier } from "@/utils/projectBudget";

interface OrderingWindowProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  project: Project | null;
  projectRun?: any; // ProjectRun object as fallback
  userOwnedTools: any[];
  completedSteps?: Set<string>;
  selectedMaterials?: {
    materials: any[];
    tools: any[];
  };
  onOrderingComplete?: () => void;
  expandSettingsAccordionWhenOpen?: boolean;
  /** Opened from Planning Studio: finishing means the list was reviewed. Buying is tracked in Ordering. */
  planningReview?: boolean;
}

interface ShoppingSite {
  name: string;
  url: string;
  color: string;
  toolio?: true;
}
const MATERIAL_RISK_LEVELS = [
  { value: 'basics-only', label: 'Just essentials', description: 'Buy only the basics.' },
  { value: 'balanced', label: 'Practical buffer', description: 'Carry a practical amount of extra material.' },
  { value: 'contingency-on-everything', label: 'Full contingency', description: 'Buy contingency on everything.' },
] as const;
const QUALITY_TIER_OPTIONS = [
  { value: 'economy', label: 'Budget grade' },
  { value: 'mid', label: 'Solid midrange' },
  { value: 'premium', label: 'Top quality' },
] as const;
type MaterialRiskLevel = typeof MATERIAL_RISK_LEVELS[number]['value'];
type QualityTierPreference = typeof QUALITY_TIER_OPTIONS[number]['value'];
const SHOPPING_SITES: ShoppingSite[] = [{
  name: "Lowe's",
  url: "https://lowes.com",
  color: "bg-info hover:bg-info text-info-foreground"
}, {
  name: "Floor & Decor",
  url: "https://flooranddecor.com",
  color: "bg-warning-soft hover:bg-warning-soft text-warning-soft-foreground"
}, {
  name: "Wayfair",
  url: "https://wayfair.com",
  color: "bg-category-3 hover:bg-category-3 text-category-3-foreground"
}, {
  name: "Amazon",
  url: "https://amazon.com",
  color: "bg-warning-soft hover:bg-warning-soft text-warning-soft-foreground"
}, {
  name: "Toolio.us",
  url: "https://rent.toolio.us",
  color: "bg-success hover:bg-success text-success-foreground",
  toolio: true as const,
}];
export function OrderingWindow({
  open,
  onOpenChange,
  project,
  projectRun,
  userOwnedTools,
  completedSteps,
  selectedMaterials,
  onOrderingComplete,
  expandSettingsAccordionWhenOpen = false,
  planningReview = false,
}: OrderingWindowProps) {
  const {
    updateProjectRun,
    currentProjectRun,
  } = useProject();
  const { user } = useAuth();
  const { isToolRentalsVisible } = usePartnerAppSettings();
  const { isMobile } = useResponsive();
  const [openingToolio, setOpeningToolio] = useState(false);
  const shoppingSites = SHOPPING_SITES.filter(
    (site) => !("toolio" in site && site.toolio) || isToolRentalsVisible
  );

  const handleShoppingSite = async (site: (typeof SHOPPING_SITES)[number]) => {
    if (!("toolio" in site) || !site.toolio) {
      window.open(site.url, "_blank");
      return;
    }
    const run = projectRun ?? currentProjectRun;
    setOpeningToolio(true);
    try {
      await openToolioForProjectRun({
        projectRunId: run?.id,
        projectId: run?.projectId ?? project?.id,
      });
    } catch (err) {
      console.error("Toolio handoff failed:", err);
      toast.error(err instanceof Error ? err.message : "Could not open Toolio");
    } finally {
      setOpeningToolio(false);
    }
  };
  const [resolvedOwnedTools, setResolvedOwnedTools] = useState<OwnedToolRecord[]>([]);
  const [orderedTools, setOrderedTools] = useState<Set<string>>(new Set());
  const [orderedMaterials, setOrderedMaterials] = useState<Set<string>>(new Set());
  const [shoppedTools, setShoppedTools] = useState<Set<string>>(new Set());
  const [shoppedMaterials, setShoppedMaterials] = useState<Set<string>>(new Set());
  const [materialLeadTimes, setMaterialLeadTimes] = useState<Record<string, number>>({});
  const [selectedItem, setSelectedItem] = useState<any>(null);
  const [itemDetailsOpen, setItemDetailsOpen] = useState(false);
  const [accordionOpenValues, setAccordionOpenValues] = useState<string[]>([]);
  const [materialRiskLevel, setMaterialRiskLevel] = useState<MaterialRiskLevel | null>(null);
  const [qualityTierPreference, setQualityTierPreference] = useState<QualityTierPreference | null>(null);
  const [selectedAlternatives, setSelectedAlternatives] = useState<Record<string, string>>({});
  const [unitPrices, setUnitPrices] = useState<Record<string, number>>({});
  const [quantityOverrides, setQuantityOverrides] = useState<Record<string, number>>({});
  const [customItems, setCustomItems] = useState<CustomShoppingItem[]>([]);
  const [view, setView] = useTableView(open);
  const [priceDrafts, setPriceDrafts] = useState<Record<string, string>>({});
  const [shoppingRollup, setShoppingRollup] = useState<ShoppingRollup | null>(null);
  const [shoppingLoadError, setShoppingLoadError] = useState<string | null>(null);
  const hydratedRunIdRef = useRef<string | null>(null);
  const shoppedToolsRef = useRef(shoppedTools);
  const shoppedMaterialsRef = useRef(shoppedMaterials);
  const saveQueueRef = useRef(Promise.resolve());
  shoppedToolsRef.current = shoppedTools;
  shoppedMaterialsRef.current = shoppedMaterials;

  useEffect(() => {
    if (!open) return;
    setAccordionOpenValues(expandSettingsAccordionWhenOpen ? ["shopping-settings"] : ["shopping-checklist"]);
  }, [open, expandSettingsAccordionWhenOpen]);

  // Calculate need dates and warnings
  const needDates = useMemo(() => {
    if (!projectRun) return [];
    return extractNeedDatesFromSchedule(projectRun);
  }, [projectRun]);
  const isScheduled = useMemo(() => {
    return projectRun?.schedule_events?.events && Array.isArray(projectRun.schedule_events.events) && projectRun.schedule_events.events.length > 0;
  }, [projectRun]);
  const scheduleWarnings = useMemo(() => {
    if (!projectRun || !isScheduled) return [];
    const previousSnapshot = projectRun.shopping_checklist_data?.scheduleSnapshot || null;
    return detectScheduleChanges(needDates, previousSnapshot);
  }, [projectRun, isScheduled, needDates]);

  // Load shopping checklist data once per open run. Later saves must not overwrite in-progress checkoffs.
  useEffect(() => {
    if (!open) {
      hydratedRunIdRef.current = null;
      return;
    }
    if (!projectRun?.id) return;
    if (hydratedRunIdRef.current === projectRun.id) return;
    hydratedRunIdRef.current = projectRun.id;
    const savedData = projectRun.shopping_checklist_data;
    if (!savedData) {
      setMaterialLeadTimes({});
      setMaterialRiskLevel(null);
      setQualityTierPreference(null);
      setSelectedAlternatives({});
      setUnitPrices({});
      setQuantityOverrides({});
      setCustomItems([]);
      shoppedToolsRef.current = new Set();
      shoppedMaterialsRef.current = new Set();
      setShoppedTools(new Set());
      setShoppedMaterials(new Set());
      return;
    }
    const preferences = readShoppingPreferences(savedData);
    if (savedData.materialLeadTimes && typeof savedData.materialLeadTimes === 'object') {
      setMaterialLeadTimes(savedData.materialLeadTimes);
    }
    setMaterialRiskLevel(preferences.materialRiskLevel);
    setQualityTierPreference(preferences.qualityTierPreference);
    setSelectedAlternatives(preferences.selectedAlternatives);
    setUnitPrices(preferences.unitPrices);
    setQuantityOverrides(preferences.quantityOverrides);
    setCustomItems(preferences.customItems);
    if (savedData.orderedItems && Array.isArray(savedData.orderedItems)) {
      const shoppedToolIds = new Set<string>();
      const shoppedMaterialIds = new Set<string>();
      savedData.orderedItems.forEach((item: { itemId?: string; itemType?: string }) => {
        if (typeof item.itemId !== 'string' || !item.itemId) return;
        if (item.itemType === 'tool') shoppedToolIds.add(item.itemId);
        else if (item.itemType === 'material') shoppedMaterialIds.add(item.itemId);
      });
      shoppedToolsRef.current = shoppedToolIds;
      shoppedMaterialsRef.current = shoppedMaterialIds;
      setShoppedTools(shoppedToolIds);
      setShoppedMaterials(shoppedMaterialIds);
    }
  }, [open, projectRun?.id, projectRun?.shopping_checklist_data]);

  // Save shopping checklist data to database
  const saveShoppingData = (
    shoppedToolsSet: Set<string>,
    shoppedMaterialsSet: Set<string>,
    overrides?: {
      materialLeadTimes?: Record<string, number>;
      materialRiskLevel?: MaterialRiskLevel;
      qualityTierPreference?: QualityTierPreference;
      selectedAlternatives?: Record<string, string>;
      /** Row id to its new price, or null to return to the catalog price. */
      priceChanges?: Record<string, number | null>;
      quantityOverrides?: Record<string, number>;
      customItems?: CustomShoppingItem[];
    }
  ) => {
    const runSave = async () => {
    if (!projectRun) return;
    try {
      const nextMaterialLeadTimes = overrides?.materialLeadTimes ?? materialLeadTimes;
      const nextMaterialRiskLevel = overrides?.materialRiskLevel ?? materialRiskLevel;
      const nextQualityTierPreference = overrides?.qualityTierPreference ?? qualityTierPreference;
      const nextSelectedAlternatives = overrides?.selectedAlternatives ?? selectedAlternatives;
      const nextUnitPrices = overrides?.priceChanges
        ? mergeRowOverrides(unitPrices, overrides.priceChanges)
        : unitPrices;

      const orderedItems = [...Array.from(shoppedToolsSet).map(toolId => {
        const tool = uniqueTools.find(t => t.id === toolId);
        if (!tool) throw new Error(`Ordered tool ${toolId} is not on the shopping list.`);
        return {
          itemId: toolId,
          itemName: tool.name,
          itemType: 'tool' as const,
          orderedDate: new Date().toISOString()
        };
      }), ...Array.from(shoppedMaterialsSet).map(materialId => {
        const material = uniqueMaterials.find(m => m.id === materialId);
        if (!material) throw new Error(`Ordered material ${materialId} is not on the shopping list.`);
        return {
          itemId: materialId,
          itemName: material.name,
          itemType: 'material' as const,
          orderedDate: new Date().toISOString()
        };
      })];
      const allItemsOrdered = orderedItems.length >= uniqueTools.length + uniqueMaterials.length;

      // Create schedule snapshot if scheduled
      // A lead time changed here is the homeowner's own edit, so it is part of the new snapshot.
      const scheduleSnapshot = isScheduled
        ? createScheduleSnapshot(
            extractNeedDatesFromSchedule({
              ...projectRun,
              shopping_checklist_data: {
                ...projectRun.shopping_checklist_data,
                materialLeadTimes: nextMaterialLeadTimes,
              },
            })
          )
        : null;
      await updateProjectRun((current) => ({
        ...current,
        shopping_checklist_data: {
          ...current.shopping_checklist_data,
          orderedItems,
          completedDate: allItemsOrdered ? new Date().toISOString() : null,
          scheduleSnapshot: scheduleSnapshot,
          materialLeadTimes: nextMaterialLeadTimes,
          ...(nextMaterialRiskLevel ? { materialRiskLevel: nextMaterialRiskLevel } : {}),
          ...(nextQualityTierPreference ? { qualityTierPreference: nextQualityTierPreference } : {}),
          selectedAlternatives: nextSelectedAlternatives,
          unitPrices: nextUnitPrices,
          ...(overrides?.quantityOverrides ? { quantityOverrides: overrides.quantityOverrides } : {}),
          ...(overrides?.customItems ? { customItems: overrides.customItems } : {}),
        }
      }));

      const budgetNeedsSync = Boolean(
        overrides?.priceChanges ||
        overrides?.quantityOverrides ||
        overrides?.customItems ||
        overrides?.selectedAlternatives ||
        overrides?.qualityTierPreference ||
        overrides?.materialRiskLevel
      );
      if (budgetNeedsSync && projectRun.id) {
        for (const [rowId, price] of Object.entries(overrides?.priceChanges ?? {})) {
          await applyShoppingPriceToBudgetLine(projectRun.id, rowId, price);
        }
        await syncShoppingBudgetForRun(projectRun.id);
        window.dispatchEvent(
          new CustomEvent('project-budget-updated', { detail: { projectRunId: projectRun.id } })
        );
      }
    } catch (error) {
      await reportUserFacingError({
        source: 'shopping_checklist',
        operation: 'save_shopping_checklist',
        projectId: project?.id ?? projectRun?.projectId ?? null,
        projectRunId: projectRun?.id ?? null,
        error,
        userMessage: 'Failed to save shopping checklist.',
        notificationTitle: 'Shopping checklist save failed',
      });
    }
    };
    saveQueueRef.current = saveQueueRef.current.then(runSave, runSave);
    return saveQueueRef.current;
  };

  // Resolve owned tools: prefer prop; otherwise load from user_tools + profile
  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    void (async () => {
      try {
        if (Array.isArray(userOwnedTools) && userOwnedTools.length > 0) {
          const mapped: OwnedToolRecord[] = userOwnedTools.map((t: any, i: number) => ({
            id: String(t?.id ?? t?.tool_id ?? `owned-${i}`),
            tool_id: t?.tool_id ?? null,
            name: t?.name || t?.item || t?.tool || '',
            item: t?.item || t?.name || t?.tool || '',
            quantity: t?.quantity,
          }));
          if (!cancelled) setResolvedOwnedTools(mapped.filter((t) => t.name || t.tool_id));
          return;
        }
        if (!user?.id) {
          if (!cancelled) setResolvedOwnedTools([]);
          return;
        }
        const loaded = await loadUserOwnedTools(user.id);
        if (!cancelled) setResolvedOwnedTools(loaded);
      } catch (error) {
        await reportUserFacingError({
          source: 'shopping_checklist',
          operation: 'load_owned_tools_profile',
          projectId: project?.id ?? projectRun?.projectId ?? null,
          projectRunId: projectRun?.id ?? null,
          error,
          userMessage: 'Failed to load owned tools for shopping.',
          notificationTitle: 'Shopping checklist owned tools load failed',
        });
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [open, user?.id, userOwnedTools, project?.id, projectRun?.projectId, projectRun?.id]);

  useEffect(() => {
    if (!open || !projectRun?.id) {
      setShoppingRollup(null);
      setShoppingLoadError(null);
      return;
    }
    let cancelled = false;
    void (async () => {
      try {
        const rollup = await loadShoppingRollupForRun({
          ...projectRun,
          shopping_checklist_data: {
            ...projectRun.shopping_checklist_data,
            ...(materialRiskLevel ? { materialRiskLevel } : {}),
            ...(qualityTierPreference ? { qualityTierPreference } : {}),
            selectedAlternatives,
            unitPrices,
            quantityOverrides,
            customItems,
          },
        });
        if (!cancelled) {
          setShoppingRollup(rollup);
          setShoppingLoadError(null);
        }
      } catch (error) {
        if (!cancelled) {
          setShoppingRollup(null);
          setShoppingLoadError(error instanceof Error ? error.message : 'Shopping list could not be loaded.');
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [open, projectRun?.id, projectRun?.phases, projectRun?.shopping_checklist_data, materialRiskLevel, qualityTierPreference, selectedAlternatives, unitPrices, quantityOverrides, customItems]);

  const shoppingRowsReady = shoppingRollup != null;
  const uniqueTools = useMemo(() => (shoppingRollup?.tools ?? []).map((row) => {
    const choice = selectedShoppingChoice(row);
    return {
      id: row.id,
      name: choice.name,
      description: choice.description,
      category: choice.category,
      library_id: choice.libraryId,
      alternates: row.alternatives.map((alternative) => alternative.name),
      maxQuantity: choice.quantity,
      quantityError: choice.quantityError,
      unitPrice: choice.unitPrice,
      usedInSteps: row.usedInSteps,
      alternatives: row.alternatives,
      selectedAlternativeId: row.selectedAlternativeId,
      originalItemIds: row.originalItemIds,
      row,
    };
  }), [shoppingRollup]);
  const uniqueMaterials = useMemo(() => (shoppingRollup?.materials ?? []).map((row) => {
    const choice = selectedShoppingChoice(row);
    return {
      id: row.id,
      name: choice.name,
      description: choice.description,
      category: choice.category,
      library_id: choice.libraryId,
      alternates: row.alternatives.map((alternative) => alternative.name),
      unit: choice.quantityDetail?.packSize != null ? 'pack' : row.unit,
      totalQuantity: choice.quantity,
      qtyExplanation: choice.quantityDetail?.explanation ?? choice.quantityError,
      quantityError: choice.quantityError,
      unitPrice: choice.unitPrice,
      usedInSteps: row.usedInSteps,
      alternatives: row.alternatives,
      selectedAlternativeId: row.selectedAlternativeId,
      originalItemIds: row.originalItemIds,
      row,
    };
  }), [shoppingRollup]);

  const ownedToolIds = useMemo(() => {
    const ids = new Set<string>();
    uniqueTools.forEach((tool: ToolRequirementLike & { id: string }) => {
      const row = (tool as { row?: ShoppingRollupRow }).row;
      // A tool added by hand is a deliberate purchase, even when one like it is owned.
      if (row?.isCustom) return;
    const ownedPrimary = isToolRequirementOwned(tool, resolvedOwnedTools);
    const ownedAlternative = row?.alternatives.some((alternative) =>
      isToolRequirementOwned(
        { id: alternative.id, name: alternative.name, library_id: alternative.libraryId },
        resolvedOwnedTools,
      ),
    );
    if (ownedPrimary || ownedAlternative) {
        ids.add(tool.id);
      }
    });
    return ids;
  }, [uniqueTools, resolvedOwnedTools]);

  // Auto-mark owned tools (and owned alternates) as satisfied
  useEffect(() => {
    setOrderedTools((prev) => {
      if (prev.size === ownedToolIds.size && [...ownedToolIds].every((id) => prev.has(id))) return prev;
      return new Set(ownedToolIds);
    });
  }, [ownedToolIds]);
  useEffect(() => {
    if (!shoppingRollup) return;
    setShoppedTools((prev) => {
      const next = new Set<string>();
      for (const row of shoppingRollup.tools) {
        if (shoppingRowIsOrdered(row, prev)) next.add(row.id);
      }
      if (next.size === prev.size && [...next].every((id) => prev.has(id))) return prev;
      return next;
    });
    setShoppedMaterials((prev) => {
      const next = new Set<string>();
      for (const row of shoppingRollup.materials) {
        if (shoppingRowIsOrdered(row, prev)) next.add(row.id);
      }
      if (next.size === prev.size && [...next].every((id) => prev.has(id))) return prev;
      return next;
    });
  }, [shoppingRollup]);
  const handleToolToggle = (toolId: string) => {
    const currentShopped = shoppedToolsRef.current;
    let newShoppedTools: Set<string>;
    let newOrderedTools: Set<string>;

    // Check if item is currently shopped
    if (currentShopped.has(toolId)) {
      // Move from shopped back to active
      newShoppedTools = new Set(currentShopped);
      newShoppedTools.delete(toolId);
      newOrderedTools = new Set(orderedTools);
      newOrderedTools.add(toolId);
    } else {
      // Move to shopped when checked off
      newOrderedTools = new Set(orderedTools);
      newOrderedTools.delete(toolId);
      newShoppedTools = new Set(currentShopped);
      newShoppedTools.add(toolId);
    }
    shoppedToolsRef.current = newShoppedTools;
    setShoppedTools(newShoppedTools);
    setOrderedTools(newOrderedTools);

    // Persist to database
    void saveShoppingData(newShoppedTools, shoppedMaterialsRef.current);
  };
  const handleMaterialToggle = (materialId: string) => {
    const currentShopped = shoppedMaterialsRef.current;
    let newShoppedMaterials: Set<string>;
    let newOrderedMaterials: Set<string>;

    // Check if item is currently shopped
    if (currentShopped.has(materialId)) {
      // Move from shopped back to active
      newShoppedMaterials = new Set(currentShopped);
      newShoppedMaterials.delete(materialId);
      newOrderedMaterials = new Set(orderedMaterials);
      newOrderedMaterials.add(materialId);
    } else {
      // Move to shopped when checked off
      newOrderedMaterials = new Set(orderedMaterials);
      newOrderedMaterials.delete(materialId);
      newShoppedMaterials = new Set(currentShopped);
      newShoppedMaterials.add(materialId);
    }
    shoppedMaterialsRef.current = newShoppedMaterials;
    setShoppedMaterials(newShoppedMaterials);
    setOrderedMaterials(newOrderedMaterials);

    // Persist to database
    void saveShoppingData(shoppedToolsRef.current, newShoppedMaterials);
  };
  const handleItemDetails = (item: any, type: 'tool' | 'material') => {
    setSelectedItem({
      ...item,
      type
    });
    setItemDetailsOpen(true);
  };

  // Get need date for an item
  const getNeedDate = (itemId: string, itemName: string, itemType: 'material' | 'tool') => {
    return needDates.find(nd => (nd.itemId === itemId || nd.itemName === itemName) && nd.itemType === itemType);
  };

  const materialRiskIndex = MATERIAL_RISK_LEVELS.findIndex(level => level.value === materialRiskLevel);
  const qualityTierIndex = QUALITY_TIER_OPTIONS.findIndex(level => level.value === qualityTierPreference);
  const selectedMaterialRisk = MATERIAL_RISK_LEVELS[Math.max(materialRiskIndex, 0)];
  const selectedQualityTier = QUALITY_TIER_OPTIONS[Math.max(qualityTierIndex, 0)];

  const updateMaterialLeadTime = (materialId: string, rawValue: string) => {
    const parsed = Number(rawValue);
    if (Number.isNaN(parsed) || parsed < 0) {
      toast.error('Lead days must be 0 or greater');
      return;
    }
    const nextLeadTimes = { ...materialLeadTimes };
    if (parsed === 0) {
      delete nextLeadTimes[materialId];
    } else {
      nextLeadTimes[materialId] = parsed;
    }
    setMaterialLeadTimes(nextLeadTimes);
    saveShoppingData(shoppedTools, shoppedMaterials, { materialLeadTimes: nextLeadTimes });
  };

  // Filter items for display: owned tools (incl. owned alternates) stay out of the buy list
  const ownedToolsList = uniqueTools.filter((tool) => ownedToolIds.has(tool.id));
  const activeTools = uniqueTools.filter(
    (tool) => !shoppingRowIsOrdered(tool.row, shoppedTools) && !ownedToolIds.has(tool.id)
  );
  const activeMaterials = uniqueMaterials.filter(material => !shoppingRowIsOrdered(material.row, shoppedMaterials));
  const shoppedToolsList = uniqueTools.filter(tool => shoppingRowIsOrdered(tool.row, shoppedTools));
  const shoppedMaterialsList = uniqueMaterials.filter(material => shoppingRowIsOrdered(material.row, shoppedMaterials));
  const listedItemCount = uniqueTools.length + uniqueMaterials.length;
  const orderedItemCount = shoppedToolsList.length + shoppedMaterialsList.length;
  const shoppingRequirementsMet =
    uniqueMaterials.every((material) => shoppingRowIsOrdered(material.row, shoppedMaterials)) &&
    uniqueTools.every((tool) => shoppingRowIsOrdered(tool.row, shoppedTools) || ownedToolIds.has(tool.id));

  const saveUnitPrice = (rowId: string, rawValue: string) => {
    const trimmed = rawValue.trim();
    const price = trimmed ? Number.parseFloat(trimmed) : null;
    if (price != null && (!Number.isFinite(price) || price < 0)) {
      toast.error('Enter a unit price of 0 or greater.');
      return;
    }
    const priceChanges = { [rowId]: price };
    setUnitPrices(mergeRowOverrides(unitPrices, priceChanges));
    void saveShoppingData(shoppedTools, shoppedMaterials, { priceChanges });
  };

  /** A buy quantity was entered for the option on the row, so it does not carry to another one. */
  const chooseAlternative = (rowId: string, optionId: string) => {
    const nextAlternatives = { ...selectedAlternatives };
    if (optionId === rowId) delete nextAlternatives[rowId];
    else nextAlternatives[rowId] = optionId;
    const nextQuantities = mergeRowOverrides(quantityOverrides, { [rowId]: null });
    setSelectedAlternatives(nextAlternatives);
    setQuantityOverrides(nextQuantities);
    void saveShoppingData(shoppedTools, shoppedMaterials, {
      selectedAlternatives: nextAlternatives,
      quantityOverrides: nextQuantities,
    });
  };

  const tableRows: ShoppingRollupRow[] = [
    ...uniqueMaterials.map((material) => material.row),
    ...uniqueTools.filter((tool) => !ownedToolIds.has(tool.id)).map((tool) => tool.row),
  ];

  const isRowOrdered = (row: ShoppingRollupRow) =>
    shoppingRowIsOrdered(row, row.kind === 'tool' ? shoppedTools : shoppedMaterials);

  const setShopped = (tools: Set<string>, materials: Set<string>) => {
    shoppedToolsRef.current = tools;
    shoppedMaterialsRef.current = materials;
    setShoppedTools(tools);
    setShoppedMaterials(materials);
  };

  const saveTableEdits = async (edits: EditableRowEdit<ShoppingRollupRow>[]) => {
    const priceChanges: Record<string, number | null> = {};
    const quantityChanges: Record<string, number | null> = {};
    const leadChanges: Record<string, number | null> = {};
    const nextTools = new Set(shoppedToolsRef.current);
    const nextMaterials = new Set(shoppedMaterialsRef.current);
    let nextCustomItems = customItems;

    for (const { row, values } of edits) {
      if ('unitPrice' in values) priceChanges[row.id] = values.unitPrice as number | null;
      if ('quantity' in values) quantityChanges[row.id] = values.quantity as number | null;
      if ('leadDays' in values) leadChanges[row.id] = (values.leadDays as number | null) || null;
      if ('ordered' in values) {
        const shopped = row.kind === 'tool' ? nextTools : nextMaterials;
        if (values.ordered === true) shopped.add(row.id);
        else shopped.delete(row.id);
      }
      if ('name' in values || 'unit' in values) {
        nextCustomItems = nextCustomItems.map((item) =>
          item.id === row.id
            ? {
                ...item,
                ...('name' in values ? { name: String(values.name) } : {}),
                ...('unit' in values ? { unit: values.unit as string | null } : {}),
              }
            : item
        );
      }
    }

    const pricesChanged = Object.keys(priceChanges).length > 0;
    const quantitiesChanged = Object.keys(quantityChanges).length > 0;
    const leadTimesChanged = Object.keys(leadChanges).length > 0;
    const nextQuantities = mergeRowOverrides(quantityOverrides, quantityChanges);
    const nextLeadTimes = mergeRowOverrides(materialLeadTimes, leadChanges);

    if (pricesChanged) {
      setUnitPrices(mergeRowOverrides(unitPrices, priceChanges));
      setPriceDrafts((drafts) =>
        Object.fromEntries(Object.entries(drafts).filter(([rowId]) => !(rowId in priceChanges)))
      );
    }
    if (quantitiesChanged) setQuantityOverrides(nextQuantities);
    if (leadTimesChanged) setMaterialLeadTimes(nextLeadTimes);
    if (nextCustomItems !== customItems) setCustomItems(nextCustomItems);
    setShopped(nextTools, nextMaterials);

    await saveShoppingData(nextTools, nextMaterials, {
      ...(pricesChanged ? { priceChanges } : {}),
      ...(quantitiesChanged ? { quantityOverrides: nextQuantities } : {}),
      ...(leadTimesChanged ? { materialLeadTimes: nextLeadTimes } : {}),
      ...(nextCustomItems !== customItems ? { customItems: nextCustomItems } : {}),
    });
  };

  const addCustomItems = async (rows: EditableValues[]) => {
    const priceChanges: Record<string, number | null> = {};
    const quantityChanges: Record<string, number | null> = {};
    const leadChanges: Record<string, number | null> = {};
    const added = rows.map((values): CustomShoppingItem => {
      const id = `custom:${crypto.randomUUID()}`;
      const kind = values.kind as ShoppingItemKind;
      quantityChanges[id] = values.quantity as number;
      if (values.unitPrice != null) priceChanges[id] = values.unitPrice as number;
      if (kind === 'material' && values.leadDays) leadChanges[id] = values.leadDays as number;
      return {
        id,
        kind,
        name: String(values.name),
        unit: typeof values.unit === 'string' ? values.unit : null,
      };
    });
    const nextCustomItems = [...customItems, ...added];
    const nextQuantities = mergeRowOverrides(quantityOverrides, quantityChanges);
    const nextLeadTimes = mergeRowOverrides(materialLeadTimes, leadChanges);
    setCustomItems(nextCustomItems);
    setQuantityOverrides(nextQuantities);
    setMaterialLeadTimes(nextLeadTimes);
    setUnitPrices(mergeRowOverrides(unitPrices, priceChanges));
    await saveShoppingData(shoppedToolsRef.current, shoppedMaterialsRef.current, {
      customItems: nextCustomItems,
      quantityOverrides: nextQuantities,
      materialLeadTimes: nextLeadTimes,
      priceChanges,
    });
  };

  const deleteCustomItem = async (row: ShoppingRollupRow) => {
    const nextTools = new Set(shoppedToolsRef.current);
    const nextMaterials = new Set(shoppedMaterialsRef.current);
    nextTools.delete(row.id);
    nextMaterials.delete(row.id);
    const nextCustomItems = customItems.filter((item) => item.id !== row.id);
    const nextQuantities = mergeRowOverrides(quantityOverrides, { [row.id]: null });
    const nextLeadTimes = mergeRowOverrides(materialLeadTimes, { [row.id]: null });
    const priceChanges = { [row.id]: null };
    setShopped(nextTools, nextMaterials);
    setCustomItems(nextCustomItems);
    setQuantityOverrides(nextQuantities);
    setMaterialLeadTimes(nextLeadTimes);
    setUnitPrices(mergeRowOverrides(unitPrices, priceChanges));
    await saveShoppingData(nextTools, nextMaterials, {
      customItems: nextCustomItems,
      quantityOverrides: nextQuantities,
      materialLeadTimes: nextLeadTimes,
      priceChanges,
    });
  };

  const tableColumns: EditableColumn<ShoppingRollupRow>[] = [
    {
      id: 'name',
      header: 'Item',
      type: 'text',
      required: true,
      value: (row) => selectedShoppingChoice(row).name,
      editable: (row) => row.isCustom,
      className: 'min-w-[14rem]',
    },
    {
      id: 'kind',
      header: 'Kind',
      type: 'select',
      required: true,
      options: [
        { value: 'material', label: 'Material' },
        { value: 'tool', label: 'Tool' },
      ],
      value: (row) => row.kind,
      editable: () => false,
      className: 'min-w-[6rem]',
    },
    {
      id: 'quantity',
      header: 'Qty',
      type: 'number',
      min: 0,
      required: true,
      value: (row) => selectedShoppingChoice(row).quantity,
      // Emptying a catalog item returns it to the calculated quantity.
      clearable: (row) => !row.isCustom,
      overridden: (row) => selectedShoppingChoice(row).quantityOverridden,
      className: 'min-w-[5rem]',
    },
    {
      id: 'unit',
      header: 'Unit',
      type: 'text',
      value: (row) => {
        const detail = selectedShoppingChoice(row).quantityDetail;
        return detail?.packSize != null ? 'pack' : selectedShoppingChoice(row).unit;
      },
      editable: (row) => row.isCustom,
      className: 'min-w-[5rem]',
    },
    {
      id: 'unitPrice',
      header: 'Unit price',
      type: 'number',
      min: 0,
      value: (row) => selectedShoppingChoice(row).unitPrice,
      overridden: (row) => !row.isCustom && unitPrices[row.id] != null,
      className: 'min-w-[6rem]',
    },
    {
      id: 'extended',
      header: 'Extended',
      type: 'number',
      value: (row) => {
        const choice = selectedShoppingChoice(row);
        return calculateLineAmount(choice.unitPrice, choice.quantity);
      },
      editable: () => false,
      inNewRow: false,
      className: 'min-w-[6rem]',
    },
    {
      id: 'leadDays',
      header: 'Lead days',
      type: 'number',
      min: 0,
      value: (row) => materialLeadTimes[row.id] ?? null,
      editable: (row) => row.kind === 'material',
      className: 'min-w-[5rem]',
    },
    {
      id: 'neededBy',
      header: 'Needed by',
      type: 'text',
      value: (row) => {
        const startDate = getNeedDate(row.id, selectedShoppingChoice(row).name, row.kind)?.startDate;
        return startDate ? format(startDate, 'MM/dd/yyyy') : null;
      },
      editable: () => false,
      inNewRow: false,
      className: 'min-w-[6rem]',
    },
    {
      id: 'ordered',
      header: 'Ordered',
      type: 'checkbox',
      value: isRowOrdered,
      inNewRow: false,
    },
  ];

  if (shoppingLoadError) {
    return (
      <ResponsiveDialog
        open={open}
        onOpenChange={onOpenChange}
        title="Shopping"
        size="modal-sm"
        planningToolHeader
      >
        <Alert variant="destructive">
          <AlertTriangle className="h-4 w-4" />
          <AlertDescription>{shoppingLoadError}</AlertDescription>
        </Alert>
      </ResponsiveDialog>
    );
  }

  if (open && projectRun?.id && !shoppingRowsReady) {
    return (
      <ResponsiveDialog
        open={open}
        onOpenChange={onOpenChange}
        title="Shopping"
        size="modal-sm"
        planningToolHeader
      >
        <div className="py-8 text-sm text-muted-foreground">Loading shopping list.</div>
      </ResponsiveDialog>
    );
  }

  // Handle case where no tools or materials exist
  if (view === 'cards' && uniqueTools.length === 0 && uniqueMaterials.length === 0) {
    return (
      <ResponsiveDialog
        open={open}
        onOpenChange={onOpenChange}
        title="No Items to Order"
        size="modal-sm"
        planningToolHeader
      >
        <div className="flex flex-col items-center justify-center py-8 text-muted-foreground">
          <ShoppingCart className="w-16 h-16 mx-auto mb-4 opacity-50" />
          <h3 className="text-lg font-medium mb-2">No Items to Order</h3>
          <p className="text-sm text-center">This project doesn&apos;t have any tools or materials defined.</p>
          <TableViewSwitch view={view} onViewChange={setView} className="mt-4" />
        </div>
      </ResponsiveDialog>
    );
  }
  const shoppingTitle =
    selectedMaterials && (selectedMaterials.materials.length > 0 || selectedMaterials.tools.length > 0)
      ? 'Shopping - New Materials Needed'
      : 'Shopping';
  return (
    <ResponsiveDialog
      open={open}
      onOpenChange={onOpenChange}
      title={shoppingTitle}
      description={getPlanningToolById('shopping_list').purpose}
      titleIcon={<ShoppingCart className="h-5 w-5" aria-hidden />}
      size={isMobile ? "content-full" : "large"}
      planningToolHeader
      planningToolOnSave={
        onOrderingComplete
          ? () => {
              onOrderingComplete();
            }
          : undefined
      }
      planningToolSaveDisabled={
        onOrderingComplete
          ? !planningReview && !shoppingRequirementsMet
          : undefined
      }
      planningToolSaveLabel={!onOrderingComplete ? undefined : planningReview ? 'List Reviewed' : 'Complete Shopping'}
    >
      <div className="flex h-full flex-col space-y-3">
        <PlanningToolKeyTakeawayBanner takeaway={getPlanningToolById('shopping_list').keyTakeaway} />
        <PlanningToolContextBanner projectRun={currentProjectRun} flush className="mb-1" />
        <Accordion
          type="multiple"
          value={accordionOpenValues}
          onValueChange={setAccordionOpenValues}
          className="w-full space-y-3"
        >
          <AccordionItem value="shopping-settings" className="rounded-lg border px-3">
            <AccordionTrigger className="py-3 text-sm font-semibold hover:no-underline">
              Shopping Settings
            </AccordionTrigger>
            <AccordionContent className="space-y-4 pb-4 pt-0">
              <div className="rounded-lg border bg-muted/30 p-3">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <h4 className="font-medium text-sm">Tool library</h4>
                    <p className="mt-1 text-xs text-muted-foreground">
                      Open your personal tools library to review what you already own.
                    </p>
                  </div>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => window.dispatchEvent(new CustomEvent('show-tools-library-grid'))}
                  >
                    Edit Tool Library
                  </Button>
                </div>
              </div>

              <div className="space-y-3 rounded-lg border bg-muted/30 p-3">
                <div className="flex items-center justify-between gap-3">
                  <div>
                    <h4 className="font-medium text-sm">Material risk level</h4>
                    <p className="mt-1 text-xs text-muted-foreground">
                      Choose how aggressively to buy extra materials.
                    </p>
                  </div>
                  {materialRiskLevel ? (
                  <Badge variant="secondary" className="text-xs">
                    {selectedMaterialRisk.label}
                  </Badge>
                  ) : null}
                </div>
                <Slider
                  value={[Math.max(materialRiskIndex, 0)]}
                  min={0}
                  max={MATERIAL_RISK_LEVELS.length - 1}
                  step={1}
                  onValueChange={(value) => {
                    const nextLevel = MATERIAL_RISK_LEVELS[value[0] ?? 0];
                    if (!nextLevel || nextLevel.value === materialRiskLevel) return;
                    setMaterialRiskLevel(nextLevel.value);
                    saveShoppingData(shoppedTools, shoppedMaterials, { materialRiskLevel: nextLevel.value });
                  }}
                />
                <div className="grid grid-cols-3 gap-1 text-[11px] leading-tight text-muted-foreground">
                  <span className="text-left">{MATERIAL_RISK_LEVELS[0].label}</span>
                  <span className="text-center">{MATERIAL_RISK_LEVELS[1].label}</span>
                  <span className="text-right">{MATERIAL_RISK_LEVELS[2].label}</span>
                </div>
                {materialRiskLevel ? (
                <p className="text-xs text-muted-foreground">{selectedMaterialRisk.description}</p>
                ) : null}
              </div>

              <div className="space-y-3 rounded-lg border bg-muted/30 p-3">
                <div className="flex items-center justify-between gap-3">
                  <div>
                    <h4 className="font-medium text-sm">Quality tier preference</h4>
                    <p className="mt-1 text-xs text-muted-foreground">
                      Set your default quality target for materials in this project.
                    </p>
                  </div>
                  {qualityTierPreference ? (
                  <Badge variant="secondary" className="text-xs">
                    {selectedQualityTier.label}
                  </Badge>
                  ) : null}
                </div>
                <Slider
                  value={[Math.max(qualityTierIndex, 0)]}
                  min={0}
                  max={QUALITY_TIER_OPTIONS.length - 1}
                  step={1}
                  onValueChange={(value) => {
                    const nextTier = QUALITY_TIER_OPTIONS[value[0] ?? 0];
                    if (!nextTier || nextTier.value === qualityTierPreference) return;
                    setQualityTierPreference(nextTier.value);
                    saveShoppingData(shoppedTools, shoppedMaterials, { qualityTierPreference: nextTier.value });
                  }}
                />
                <div className="grid grid-cols-3 gap-1 text-[11px] leading-tight text-muted-foreground">
                  <span className="text-left">{QUALITY_TIER_OPTIONS[0].label}</span>
                  <span className="text-center">{QUALITY_TIER_OPTIONS[1].label}</span>
                  <span className="text-right">{QUALITY_TIER_OPTIONS[2].label}</span>
                </div>
              </div>

              <div className="space-y-3 rounded-lg border bg-muted/30 p-3">
                <div>
                  <h4 className="font-medium text-sm">Material lead times</h4>
                  <p className="mt-1 text-xs text-muted-foreground">
                    Most materials can be bought same-day. Adjust any that have wait times.
                  </p>
                </div>
                {uniqueMaterials.length === 0 ? (
                  <p className="text-xs text-muted-foreground">No materials found for this project.</p>
                ) : (
                  <div className="space-y-2">
                    {uniqueMaterials.map((material) => {
                      const rawLeadDays = materialLeadTimes[material.id];
                      const leadDaysValue = typeof rawLeadDays === 'number' && !Number.isNaN(rawLeadDays) ? rawLeadDays : 0;
                      const needDate = getNeedDate(material.id, material.name, 'material');
                      return (
                        <div key={`settings-${material.id}`} className="rounded-md border bg-background p-3">
                          <div className="flex items-start justify-between gap-3">
                            <div className="min-w-0 flex-1">
                              <div className="flex items-center gap-2">
                                <span className="text-sm font-medium">{material.name}</span>
                                {material.totalQuantity != null ? (
                                  <Badge variant="outline" className="text-[10px]">
                                    Qty: {material.totalQuantity} {material.unit}
                                  </Badge>
                                ) : null}
                              </div>
                              {needDate?.startDate ? (
                                <p className="mt-1 text-xs text-info">
                                  Needed by {format(needDate.startDate, 'MM/dd/yyyy')}
                                </p>
                              ) : null}
                            </div>
                            <div className="w-24 shrink-0">
                              <Label htmlFor={`lead-time-${material.id}`} className="text-[10px] text-muted-foreground">
                                Lead days
                              </Label>
                              <Input
                                id={`lead-time-${material.id}`}
                                type="number"
                                min={0}
                                step={1}
                                value={leadDaysValue}
                                onChange={(e) => updateMaterialLeadTime(material.id, e.target.value)}
                                className="mt-1 h-8 text-xs"
                              />
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            </AccordionContent>
          </AccordionItem>

          <AccordionItem value="shopping-websites" className="rounded-lg border px-3">
            <AccordionTrigger className="py-3 text-sm font-semibold hover:no-underline">
              Shopping websites
            </AccordionTrigger>
            <AccordionContent className="space-y-4 pb-4 pt-0">
              <div className="space-y-3 rounded-lg border bg-muted/30 p-3">
                <div>
                  <h4 className="font-medium text-xs mb-2">Quick links</h4>
                  <div className="flex flex-wrap gap-1.5">
                    {shoppingSites.map(site => <Button key={site.name} onClick={() => void handleShoppingSite(site)} size="sm" disabled={Boolean(("toolio" in site) && site.toolio && openingToolio)} className={`text-xs px-2 py-1 h-auto ${site.color}`}>
                        <ExternalLink className="w-2.5 h-2.5 mr-1" />
                        {site.name}
                      </Button>)}
                  </div>
                </div>

                <div>
                  <Button onClick={() => window.open('about:blank', '_blank')} size="sm" variant="outline" className="w-full h-8 text-xs">
                    <ExternalLink className="w-3 h-3 mr-1.5" />
                    Open New Tab
                  </Button>
                </div>
              </div>
            </AccordionContent>
          </AccordionItem>

          <AccordionItem value="shopping-checklist" className="rounded-lg border px-3">
            <AccordionTrigger className="py-3 text-sm font-semibold hover:no-underline">
              Shopping List
            </AccordionTrigger>
            <AccordionContent className="space-y-4 pb-4 pt-0">
              {!isScheduled && <Alert className="mb-2">
                  <Calendar className="h-4 w-4" />
                  <AlertDescription className="text-xs">
                    Project not scheduled. Generate a schedule to see when items are needed.
                  </AlertDescription>
                </Alert>}

              {scheduleWarnings.length > 0 && <Alert variant="destructive" className="mb-2">
                  <AlertTriangle className="h-4 w-4" />
                  <AlertDescription>
                    <div className="font-semibold text-xs mb-1">Schedule Changes Detected:</div>
                    <ul className="list-disc list-inside space-y-0.5">
                      {scheduleWarnings.map((warning, idx) => <li key={idx} className="text-xs">{warning.message}</li>)}
                    </ul>
                  </AlertDescription>
                </Alert>}

              <div className="flex items-center justify-between p-4 border rounded-lg bg-muted/30">
                <div className="flex items-center gap-4">
                  <Badge variant="secondary" className="text-xs">
                    {listedItemCount} listed
                  </Badge>
                  <Badge variant="outline" className="text-xs">
                    {orderedItemCount} ordered
                  </Badge>
                  <TableViewSwitch view={view} onViewChange={setView} />
                </div>

                {onOrderingComplete && !planningReview && <Button onClick={onOrderingComplete} disabled={!shoppingRequirementsMet} className={`${PLANNING_TOOL_PRIMARY_CTA_CLASSNAME} text-xs px-3 py-1.5 h-auto`} size="sm">
                    <Check className="w-3 h-3 mr-1.5" />
                    Complete Shopping
                  </Button>}
              </div>

              {view === 'table' ? (
                <EditableTable
                  label="Shopping list"
                  columns={tableColumns}
                  rows={tableRows}
                  getRowId={(row) => row.id}
                  onEdit={saveTableEdits}
                  onAdd={addCustomItems}
                  addLabel="Add custom item"
                  canDelete={(row) => row.isCustom}
                  onDelete={deleteCustomItem}
                />
              ) : (
              <div className="flex-1 min-h-0">
                <Tabs defaultValue="materials" className="flex flex-col h-full">
                  <TabsList className="grid w-full grid-cols-2 mb-4">
                    <TabsTrigger value="materials" className="text-sm">
                      Materials ({activeMaterials.length})
                    </TabsTrigger>
                    <TabsTrigger value="tools" className="text-sm">
                      Tools ({activeTools.length})
                    </TabsTrigger>
                  </TabsList>
            
            <TabsContent value="materials" className="flex-1">
              <ScrollArea className="h-[50vh] md:h-[45vh]">
                <div className="space-y-3 pr-3">
                  {activeMaterials.length === 0 ? <div className="text-center py-8 text-muted-foreground">
                      <ShoppingCart className="w-12 h-12 mx-auto mb-4 opacity-50" />
                      <p className="text-sm">No materials to order for this project</p>
                    </div> : <>
                      {/* Active Materials */}
                      {activeMaterials.map((material, index) => {
                    const needDate = getNeedDate(material.id, material.name, 'material');
                    const rawLeadDays = materialLeadTimes[material.id];
                    const leadDaysValue = (typeof rawLeadDays === 'number' && !Number.isNaN(rawLeadDays)) ? rawLeadDays : 0;
                    return <div key={`active-${material.id}-${index}`} className="border rounded-lg p-1.5 hover:bg-muted/50 transition-colors">
                          <div className="flex items-start justify-between">
                            <div className="flex-1 min-w-0">
                              <div className="flex items-center gap-3">
                                <input type="checkbox" checked={shoppedMaterials.has(material.id)} onChange={() => handleMaterialToggle(material.id)} className="rounded w-4 h-4 flex-shrink-0" />
                                <h4 className="font-medium text-sm">{material.name}</h4>
                              </div>
                              <p className="text-xs text-muted-foreground mt-2 ml-7">
                                {material.description}
                              </p>
                              {needDate && needDate.startDate && <div className="flex items-center gap-2 mt-2 ml-7 text-xs text-info">
                                  <Calendar className="h-3 w-3" />
                                  <span>Needed by: {format(needDate.startDate, 'MM/dd/yyyy')}</span>
                                </div>}
                              <div className="flex items-center gap-2 mt-2 ml-7">
                                <Badge variant="outline" className="text-[10px]">
                                  Lead days: {leadDaysValue}
                                </Badge>
                              </div>
                              {material.totalQuantity != null ? <Badge variant="secondary" className="text-xs mt-2 ml-7">
                                  Qty: {material.totalQuantity} {material.unit}
                                </Badge> : null}
                              {material.quantityError ? (
                                <p className="text-xs text-destructive mt-1 ml-7">{material.quantityError}</p>
                              ) : null}
                              {material.qtyExplanation && !material.quantityError ? (
                                <p className="text-[10px] text-muted-foreground mt-1 ml-7" title={material.qtyExplanation}>
                                  {material.qtyExplanation}
                                </p>
                              ) : null}
                              {material.alternatives.length > 0 ? (
                                <div className="mt-2 ml-7">
                                  <Label className="text-[10px] text-muted-foreground">Option</Label>
                                  <Select
                                    value={material.selectedAlternativeId ?? material.id}
                                    onValueChange={(value) => chooseAlternative(material.id, value)}
                                  >
                                    <SelectTrigger className="mt-1 h-8 text-xs">
                                      <SelectValue />
                                    </SelectTrigger>
                                    <SelectContent>
                                      <SelectItem value={material.id}>{material.row.name}</SelectItem>
                                      {material.alternatives.map((alternative) => (
                                        <SelectItem key={alternative.id} value={alternative.id}>{alternative.name}</SelectItem>
                                      ))}
                                    </SelectContent>
                                  </Select>
                                </div>
                              ) : null}
                              <div className="mt-2 ml-7 w-28">
                                <Label htmlFor={`price-${material.id}`} className="text-[10px] text-muted-foreground">
                                  Unit price
                                </Label>
                                <Input
                                  id={`price-${material.id}`}
                                  type="number"
                                  min={0}
                                  step="0.01"
                                  value={priceDrafts[material.id] ?? (material.unitPrice != null ? String(material.unitPrice) : '')}
                                  placeholder={material.unitPrice == null ? 'Price needed' : undefined}
                                  onChange={(e) => setPriceDrafts((prev) => ({ ...prev, [material.id]: e.target.value }))}
                                  onBlur={(e) => saveUnitPrice(material.id, e.target.value)}
                                  className="mt-1 h-8 text-xs"
                                />
                              </div>
                            </div>
                            <Button variant="outline" size="sm" onClick={() => handleItemDetails(material, 'material')} className="ml-2 flex-shrink-0">
                              <Info className="w-4 h-4" />
                            </Button>
                          </div>
                        </div>;
                  })}
                    </>}
                </div>
              </ScrollArea>
            </TabsContent>
            
            <TabsContent value="tools" className="flex-1">
              <ScrollArea className="h-[50vh] md:h-[45vh]">
                <div className="space-y-3 pr-3">
                  {activeTools.length === 0 ? <div className="text-center py-8 text-muted-foreground">
                      <ShoppingCart className="w-12 h-12 mx-auto mb-4 opacity-50" />
                      <p className="text-sm">No tools to order for this project</p>
                    </div> : <>
                      {/* Active Tools */}
                      {activeTools.map((tool, index) => {
                    const needDate = getNeedDate(tool.id, tool.name, 'tool');
                    return <div key={`active-${tool.id}-${index}`} className="border rounded-lg p-1.5 hover:bg-muted/50 transition-colors">
                          <div className="flex items-start justify-between">
                            <div className="flex-1 min-w-0">
                              <div className="flex items-center gap-3">
                                <input type="checkbox" checked={shoppedTools.has(tool.id)} onChange={() => handleToolToggle(tool.id)} className="rounded w-4 h-4 flex-shrink-0" />
                                <h4 className="font-medium text-sm">{tool.name}</h4>
                                <Badge variant="outline" className="text-xs">Need</Badge>
                              </div>
                              <p className="text-xs text-muted-foreground mt-2 ml-7">
                                {tool.description}
                              </p>
                              {needDate && needDate.startDate && needDate.endDate && <div className="flex items-center gap-2 mt-2 ml-7 text-xs text-info">
                                  <Calendar className="h-3 w-3" />
                                  <span>
                                    Need between {format(needDate.startDate, 'MM/dd/yyyy')} and {format(needDate.endDate, 'MM/dd/yyyy')}
                                  </span>
                                </div>}
                              {tool.maxQuantity != null ? <Badge variant="secondary" className="text-xs mt-2 ml-7">
                                  Qty: {tool.maxQuantity}
                                </Badge> : null}
                              {tool.quantityError ? (
                                <p className="text-xs text-destructive mt-1 ml-7">{tool.quantityError}</p>
                              ) : null}
                              {tool.alternatives.length > 0 ? (
                                <div className="mt-2 ml-7">
                                  <Label className="text-[10px] text-muted-foreground">Option</Label>
                                  <Select
                                    value={tool.selectedAlternativeId ?? tool.id}
                                    onValueChange={(value) => chooseAlternative(tool.id, value)}
                                  >
                                    <SelectTrigger className="mt-1 h-8 text-xs">
                                      <SelectValue />
                                    </SelectTrigger>
                                    <SelectContent>
                                      <SelectItem value={tool.id}>{tool.row.name}</SelectItem>
                                      {tool.alternatives.map((alternative) => (
                                        <SelectItem key={alternative.id} value={alternative.id}>{alternative.name}</SelectItem>
                                      ))}
                                    </SelectContent>
                                  </Select>
                                </div>
                              ) : null}
                              <div className="mt-2 ml-7 w-28">
                                <Label htmlFor={`price-${tool.id}`} className="text-[10px] text-muted-foreground">
                                  Unit price
                                </Label>
                                <Input
                                  id={`price-${tool.id}`}
                                  type="number"
                                  min={0}
                                  step="0.01"
                                  value={priceDrafts[tool.id] ?? (tool.unitPrice != null ? String(tool.unitPrice) : '')}
                                  placeholder={tool.unitPrice == null ? 'Price needed' : undefined}
                                  onChange={(e) => setPriceDrafts((prev) => ({ ...prev, [tool.id]: e.target.value }))}
                                  onBlur={(e) => saveUnitPrice(tool.id, e.target.value)}
                                  className="mt-1 h-8 text-xs"
                                />
                              </div>
                            </div>
                            <Button variant="outline" size="sm" onClick={() => handleItemDetails(tool, 'tool')} className="ml-2 flex-shrink-0">
                              <Info className="w-4 h-4" />
                            </Button>
                          </div>
                        </div>;
                  })}
                      {ownedToolsList.length > 0 ? (
                        <div className="pt-2 space-y-2">
                          <p className="text-xs font-medium text-muted-foreground px-1">
                            Covered by tools you own (removed from buy list)
                          </p>
                          {ownedToolsList.map((tool, index) => (
                            <div
                              key={`owned-${tool.id}-${index}`}
                              className="border border-dashed rounded-lg p-1.5 bg-muted/20"
                            >
                              <div className="flex items-center gap-2">
                                <h4 className="font-medium text-sm">{tool.name}</h4>
                                <Badge variant="secondary" className="text-xs">Owned</Badge>
                              </div>
                              {tool.description ? (
                                <p className="text-xs text-muted-foreground mt-1">{tool.description}</p>
                              ) : null}
                            </div>
                          ))}
                        </div>
                      ) : null}
                    </>}
                </div>
              </ScrollArea>
            </TabsContent>
          </Tabs>
        </div>
              )}
            </AccordionContent>
          </AccordionItem>
        </Accordion>
      </div>
      
      {/* Item Details Dialog */}
      <Dialog open={itemDetailsOpen} onOpenChange={setItemDetailsOpen}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <Info className="w-5 h-5" />
              {selectedItem?.type === 'tool' ? 'Tool' : 'Material'} Details
            </DialogTitle>
          </DialogHeader>
          <div className="space-y-4">
            <div>
              <h3 className="font-medium text-lg">{selectedItem?.name}</h3>
              <p className="text-sm text-muted-foreground mt-1">{selectedItem?.description}</p>
            </div>
            
            <div className="grid grid-cols-2 gap-4 text-sm">
              <div>
                <span className="font-medium">Category:</span>
                <p className="text-muted-foreground">{selectedItem?.category || 'N/A'}</p>
              </div>
              <div>
                <span className="font-medium">Alternates:</span>
                <p className="text-muted-foreground">{selectedItem?.alternates?.length > 0 ? selectedItem.alternates.join(', ') : 'None'}</p>
              </div>
              {selectedItem?.totalQuantity && <div>
                  <span className="font-medium">Total Quantity:</span>
                  <p className="text-muted-foreground">{selectedItem.totalQuantity} {selectedItem.unit || 'pieces'}</p>
                </div>}
              {selectedItem?.maxQuantity && <div>
                  <span className="font-medium">Max Quantity:</span>
                  <p className="text-muted-foreground">{selectedItem.maxQuantity}</p>
                </div>}
            </div>
            
            {selectedItem?.usedInSteps && selectedItem.usedInSteps.length > 0 && <div>
                <span className="font-medium text-sm">Used in steps:</span>
                <div className="flex flex-wrap gap-1 mt-1">
                  {selectedItem.usedInSteps.map((step: string, index: number) => <Badge key={index} variant="outline" className="text-xs">
                      {step}
                    </Badge>)}
                </div>
              </div>}
          </div>
        </DialogContent>
      </Dialog>
    </ResponsiveDialog>
  );
}