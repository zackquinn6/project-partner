import React, { useState, useEffect, useMemo } from "react";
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
import { extractNeedDatesFromSchedule, detectScheduleChanges, createScheduleSnapshot } from "@/utils/shoppingUtils";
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
import {
  addMaterialOccurrence,
  resolveScopeScale,
  type MaterialRiskLevel as QtyRiskLevel,
} from "@/utils/materialQuantity";
import { useAuth } from "@/contexts/AuthContext";
import { openToolioForProjectRun } from "@/utils/toolioHandoff";
import { usePartnerAppSettings } from "@/hooks/usePartnerAppSettings";
import {
  applyShoppingQualityTierToBudgetLines,
  buildHydrateContextFromRun,
  refreshBudgetLineQuantities,
} from "@/utils/projectBudgetSync";
import { isBudgetMaterialTier } from "@/utils/projectBudget";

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
  /** When true (e.g. opened from Planning Studio), all accordion sections start collapsed. */
  collapseAllAccordionSectionsOnOpen?: boolean;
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
  collapseAllAccordionSectionsOnOpen = false,
}: OrderingWindowProps) {
  const {
    updateProjectRun,
    currentProjectRun,
  } = useProject();
  const { user } = useAuth();
  const { isToolRentalsVisible } = usePartnerAppSettings();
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
  const [materialRiskLevel, setMaterialRiskLevel] = useState<MaterialRiskLevel>('balanced');
  const [qualityTierPreference, setQualityTierPreference] = useState<QualityTierPreference>('mid');

  useEffect(() => {
    if (!open) return;
    setAccordionOpenValues(["shopping-settings"]);
  }, [open, expandSettingsAccordionWhenOpen, collapseAllAccordionSectionsOnOpen]);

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

  // Load shopping checklist data from database on mount
  useEffect(() => {
    if (!open) return;
    if (!projectRun?.shopping_checklist_data) {
      setMaterialLeadTimes({});
      setMaterialRiskLevel('balanced');
      setQualityTierPreference('mid');
      return;
    }
    const savedData = projectRun.shopping_checklist_data;
    if (savedData.materialLeadTimes && typeof savedData.materialLeadTimes === 'object') {
      setMaterialLeadTimes(savedData.materialLeadTimes);
    }
    setMaterialRiskLevel(
      savedData.materialRiskLevel === 'basics-only' ||
      savedData.materialRiskLevel === 'balanced' ||
      savedData.materialRiskLevel === 'contingency-on-everything'
        ? savedData.materialRiskLevel
        : 'balanced'
    );
    setQualityTierPreference(
      savedData.qualityTierPreference === 'economy' ||
      savedData.qualityTierPreference === 'mid' ||
      savedData.qualityTierPreference === 'premium'
        ? savedData.qualityTierPreference
        : 'mid'
    );
    if (savedData.orderedItems && Array.isArray(savedData.orderedItems)) {
      const shoppedToolIds = new Set<string>();
      const shoppedMaterialIds = new Set<string>();
      savedData.orderedItems.forEach((item: any) => {
        if (item.itemType === 'tool') {
          shoppedToolIds.add(item.itemId);
        } else if (item.itemType === 'material') {
          shoppedMaterialIds.add(item.itemId);
        }
      });
      setShoppedTools(shoppedToolIds);
      setShoppedMaterials(shoppedMaterialIds);
    }
  }, [open, projectRun]);

  // Save shopping checklist data to database
  const saveShoppingData = async (
    shoppedToolsSet: Set<string>,
    shoppedMaterialsSet: Set<string>,
    overrides?: {
      materialLeadTimes?: Record<string, number>;
      materialRiskLevel?: MaterialRiskLevel;
      qualityTierPreference?: QualityTierPreference;
    }
  ) => {
    if (!projectRun) return;
    try {
      const prevShoppingData = projectRun.shopping_checklist_data || {};
      const nextMaterialLeadTimes = overrides?.materialLeadTimes ?? materialLeadTimes;
      const nextMaterialRiskLevel = overrides?.materialRiskLevel ?? materialRiskLevel;
      const nextQualityTierPreference = overrides?.qualityTierPreference ?? qualityTierPreference;

      const orderedItems = [...Array.from(shoppedToolsSet).map(toolId => {
        const tool = uniqueTools.find(t => t.id === toolId);
        return {
          itemId: toolId,
          itemName: tool?.name || 'Unknown Tool',
          itemType: 'tool',
          orderedDate: new Date().toISOString()
        };
      }), ...Array.from(shoppedMaterialsSet).map(materialId => {
        const material = uniqueMaterials.find(m => m.id === materialId);
        return {
          itemId: materialId,
          itemName: material?.name || 'Unknown Material',
          itemType: 'material',
          orderedDate: new Date().toISOString()
        };
      })];
      const allItemsOrdered = orderedItems.length >= uniqueTools.length + uniqueMaterials.length;

      // Create schedule snapshot if scheduled
      const scheduleSnapshot = isScheduled ? createScheduleSnapshot(needDates) : null;
      await updateProjectRun({
        ...projectRun,
        shopping_checklist_data: {
          ...prevShoppingData,
          orderedItems,
          completedDate: allItemsOrdered ? new Date().toISOString() : null,
          scheduleSnapshot: scheduleSnapshot,
          materialLeadTimes: nextMaterialLeadTimes,
          materialRiskLevel: nextMaterialRiskLevel,
          qualityTierPreference: nextQualityTierPreference,
        }
      });

      // Keep calculated budget lines aligned with shopping material grade and waste qty.
      if (projectRun.id) {
        const tierChanged =
          overrides?.qualityTierPreference != null &&
          overrides.qualityTierPreference !== prevShoppingData.qualityTierPreference;
        const riskChanged =
          overrides?.materialRiskLevel != null &&
          overrides.materialRiskLevel !== prevShoppingData.materialRiskLevel;

        if (tierChanged && isBudgetMaterialTier(nextQualityTierPreference)) {
          await applyShoppingQualityTierToBudgetLines(projectRun.id, nextQualityTierPreference, {
            respectOverrides: true,
          });
        }
        if (riskChanged || tierChanged) {
          const ctx = await buildHydrateContextFromRun(projectRun.id);
          await refreshBudgetLineQuantities(projectRun.id, {
            ...ctx,
            materialRiskLevel: nextMaterialRiskLevel,
            materialTier: isBudgetMaterialTier(nextQualityTierPreference)
              ? nextQualityTierPreference
              : ctx.materialTier,
          });
        }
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

  // Extract all tools and materials from project using rollup logic with proper aggregation
  const projectRollup = React.useMemo(() => {
    const activeProject = project || projectRun;
    if (!activeProject) {
      return {
        materials: [],
        tools: []
      };
    }

    // If we have selected materials from MaterialsSelectionWindow, use those instead
    if (selectedMaterials && (selectedMaterials.materials.length > 0 || selectedMaterials.tools.length > 0)) {

      // Convert selected items to the format expected by OrderingWindow
      const materials = selectedMaterials.materials.map((material, index) => ({
        id: material.id || `selected-material-${index}`,
        name: material.name,
        description: material.description || '',
        category: typeof material.category === 'string' ? material.category : '',
        alternates: material.alternates || [],
        unit: material.unit || 'pieces',
        totalQuantity: material.quantity || 1,
        usedInSteps: [material.stepName || 'Selected Step']
      }));
      const tools = selectedMaterials.tools.map((tool, index) => ({
        id: tool.id || `selected-tool-${index}`,
        name: tool.name,
        description: tool.description || '',
        category: tool.category || 'Other',
        alternates: tool.alternates || [],
        maxQuantity: tool.quantity || 1,
        usedInSteps: [tool.stepName || 'Selected Step']
      }));
      return {
        materials,
        tools
      };
    }

    // Original logic for when no materials are pre-selected
    // Get phases directly from project - no dynamic addition needed
    const processedPhases = activeProject.phases || [];
    const initialSizing = projectRun?.initial_sizing ?? projectRun?.initialSizing;
    const scopeScale = resolveScopeScale({
      initialSizing,
      typicalProjectSize:
        projectRun?.typical_project_size ??
        (project as { typical_project_size?: number; typicalProjectSize?: number } | null)
          ?.typical_project_size ??
        (project as { typicalProjectSize?: number } | null)?.typicalProjectSize,
    });
    const parsedScopeAmount =
      typeof initialSizing === 'number'
        ? initialSizing
        : typeof initialSizing === 'string'
          ? Number.parseFloat(initialSizing)
          : NaN;
    const scopeAmount = Number.isFinite(parsedScopeAmount) && parsedScopeAmount > 0 ? parsedScopeAmount : null;
    const riskForQty = materialRiskLevel as QtyRiskLevel;

    // For materials: count total quantity needed (sum across all steps)
    const materialsMap = new Map<string, any>();
    // For tools: track max quantity needed in any single step
    const toolsMap = new Map<string, any>();
    processedPhases.forEach((phase, phaseIndex) => {
      if (!phase.operations || !Array.isArray(phase.operations)) {
        return;
      }
      phase.operations.forEach((operation, opIndex) => {
        if (!operation.steps || !Array.isArray(operation.steps)) {
          return;
        }
        operation.steps.forEach((step, stepIndex) => {
          // Include materials/tools from ALL steps for the shopping cart
          const stepId = step.id || `step-${phaseIndex}-${opIndex}-${stepIndex}`;

          let materials = step.materials || [];
          let tools = step.tools || [];

          // Process materials with scope × waste × pack math
          if (materials && Array.isArray(materials) && materials.length > 0) {
            materials.forEach((material, materialIndex) => {
              const key = material.id || material.name || `material-${materialIndex}-${Date.now()}`;
              const prior = materialsMap.has(key) ? materialsMap.get(key).totalQuantity || 0 : 0;
              const { total, last } = addMaterialOccurrence(
                prior,
                {
                  quantity: (material as { quantity?: number }).quantity,
                  unit: material.unit,
                  unit_size: material.unit_size,
                  coveragePerUnit: (material as { coveragePerUnit?: number }).coveragePerUnit,
                  wasteFactor: (material as { wasteFactor?: number }).wasteFactor,
                  packSize: (material as { packSize?: number }).packSize,
                },
                { scopeScale, scopeAmount, riskLevel: riskForQty }
              );
              if (materialsMap.has(key)) {
                const existing = materialsMap.get(key);
                existing.totalQuantity = total;
                existing.qtyExplanation = last.explanation;
                existing.unit = last.packSize > 1 ? 'pack' : existing.unit;
                existing.usedInSteps.push(step.step);
              } else {
                materialsMap.set(key, {
                  id: material.id || key,
                  name: material.name,
                  description: material.description || '',
                  category: typeof material.category === 'string' ? material.category : '',
                  alternates: material.alternates || [],
                  unit: last.packSize > 1 ? 'pack' : material.unit || 'pieces',
                  unit_size: material.unit_size,
                  totalQuantity: total,
                  qtyExplanation: last.explanation,
                  usedInSteps: [step.step],
                });
              }
            });
          }

          // Process tools - include from all steps (completed or not) since we need to buy everything
          if (tools && Array.isArray(tools) && tools.length > 0) {
            tools.forEach((tool, toolIndex) => {
              const key = tool.id || tool.name || `tool-${toolIndex}-${Date.now()}`;
              const toolQuantity = 1; // Default quantity per step

              if (toolsMap.has(key)) {
                const existing = toolsMap.get(key);
                existing.maxQuantity = Math.max(existing.maxQuantity || 1, toolQuantity);
                existing.usedInSteps.push(step.step);
              } else {
                const newTool = {
                  id: tool.id || key,
                  name: tool.name,
                  description: tool.description || '',
                  category: tool.category || 'Other',
                  alternates: tool.alternates || [],
                  maxQuantity: toolQuantity,
                  usedInSteps: [step.step]
                };
                toolsMap.set(key, newTool);
              }
            });
          }
        });
      });
    });
    return {
      materials: Array.from(materialsMap.values()),
      tools: Array.from(toolsMap.values())
    };
  }, [project, projectRun, selectedMaterials, materialRiskLevel]);
  const uniqueTools = projectRollup.tools;
  const uniqueMaterials = projectRollup.materials;

  const ownedToolIds = useMemo(() => {
    const ids = new Set<string>();
    uniqueTools.forEach((tool: ToolRequirementLike & { id: string }) => {
      if (isToolRequirementOwned(tool, resolvedOwnedTools)) {
        ids.add(tool.id);
      }
    });
    return ids;
  }, [uniqueTools, resolvedOwnedTools]);

  // Auto-mark owned tools (and owned alternates) as satisfied
  useEffect(() => {
    setOrderedTools(new Set(ownedToolIds));
  }, [ownedToolIds]);
  const handleToolToggle = (toolId: string) => {
    let newShoppedTools: Set<string>;
    let newOrderedTools: Set<string>;

    // Check if item is currently shopped
    if (shoppedTools.has(toolId)) {
      // Move from shopped back to active
      newShoppedTools = new Set(shoppedTools);
      newShoppedTools.delete(toolId);
      newOrderedTools = new Set(orderedTools);
      newOrderedTools.add(toolId);
    } else {
      // Move to shopped when checked off
      newOrderedTools = new Set(orderedTools);
      newOrderedTools.delete(toolId);
      newShoppedTools = new Set(shoppedTools);
      newShoppedTools.add(toolId);
    }
    setShoppedTools(newShoppedTools);
    setOrderedTools(newOrderedTools);

    // Persist to database
    saveShoppingData(newShoppedTools, shoppedMaterials);
  };
  const handleMaterialToggle = (materialId: string) => {
    let newShoppedMaterials: Set<string>;
    let newOrderedMaterials: Set<string>;

    // Check if item is currently shopped
    if (shoppedMaterials.has(materialId)) {
      // Move from shopped back to active
      newShoppedMaterials = new Set(shoppedMaterials);
      newShoppedMaterials.delete(materialId);
      newOrderedMaterials = new Set(orderedMaterials);
      newOrderedMaterials.add(materialId);
    } else {
      // Move to shopped when checked off
      newOrderedMaterials = new Set(orderedMaterials);
      newOrderedMaterials.delete(materialId);
      newShoppedMaterials = new Set(shoppedMaterials);
      newShoppedMaterials.add(materialId);
    }
    setShoppedMaterials(newShoppedMaterials);
    setOrderedMaterials(newOrderedMaterials);

    // Persist to database
    saveShoppingData(shoppedTools, newShoppedMaterials);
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

  // Filter items for display — owned tools (incl. owned alternates) stay out of the buy list
  const ownedToolsList = uniqueTools.filter((tool) => ownedToolIds.has(tool.id));
  const activeTools = uniqueTools.filter(
    (tool) => !shoppedTools.has(tool.id) && !ownedToolIds.has(tool.id)
  );
  const activeMaterials = uniqueMaterials.filter(material => !shoppedMaterials.has(material.id));
  const shoppedToolsList = uniqueTools.filter(tool => shoppedTools.has(tool.id));
  const shoppedMaterialsList = uniqueMaterials.filter(material => shoppedMaterials.has(material.id));

  // Handle case where no tools or materials exist
  if (uniqueTools.length === 0 && uniqueMaterials.length === 0) {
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
        </div>
      </ResponsiveDialog>
    );
  }
  const {
    isMobile
  } = useResponsive();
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
          ? shoppedTools.size + shoppedMaterials.size < uniqueTools.length + uniqueMaterials.length
          : undefined
      }
      planningToolSaveLabel={onOrderingComplete ? 'Complete Shopping' : undefined}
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
                  <Badge variant="secondary" className="text-xs">
                    {selectedMaterialRisk.label}
                  </Badge>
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
                <p className="text-xs text-muted-foreground">{selectedMaterialRisk.description}</p>
              </div>

              <div className="space-y-3 rounded-lg border bg-muted/30 p-3">
                <div className="flex items-center justify-between gap-3">
                  <div>
                    <h4 className="font-medium text-sm">Quality tier preference</h4>
                    <p className="mt-1 text-xs text-muted-foreground">
                      Set your default quality target for materials in this project.
                    </p>
                  </div>
                  <Badge variant="secondary" className="text-xs">
                    {selectedQualityTier.label}
                  </Badge>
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
                                {material.totalQuantity ? (
                                  <Badge variant="outline" className="text-[10px]">
                                    Qty: {material.totalQuantity} {material.unit || 'pieces'}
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
                    Project not scheduled. Generate a schedule to see when items are needed - this can be beneficial for tool rentals / borrowing.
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
                    {uniqueTools.length + uniqueMaterials.length} items
                  </Badge>
                  <Badge variant="outline" className="text-xs">
                    {shoppedToolsList.length + shoppedMaterialsList.length} shopped
                  </Badge>
                </div>

                {onOrderingComplete && <Button onClick={onOrderingComplete} disabled={shoppedTools.size + shoppedMaterials.size < uniqueTools.length + uniqueMaterials.length} className={`${PLANNING_TOOL_PRIMARY_CTA_CLASSNAME} text-xs px-3 py-1.5 h-auto`} size="sm">
                    <Check className="w-3 h-3 mr-1.5" />
                    Complete Shopping
                  </Button>}
              </div>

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
                              {material.totalQuantity && <Badge variant="secondary" className="text-xs mt-2 ml-7">
                                  Qty: {material.totalQuantity} {material.unit || 'pieces'}
                                </Badge>}
                              {material.qtyExplanation ? (
                                <p className="text-[10px] text-muted-foreground mt-1 ml-7" title={material.qtyExplanation}>
                                  Why this qty: {material.qtyExplanation}
                                </p>
                              ) : null}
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
                              {tool.maxQuantity && <Badge variant="secondary" className="text-xs mt-2 ml-7">
                                  Qty: {tool.maxQuantity}
                                </Badge>}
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