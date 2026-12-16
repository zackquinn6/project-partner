import React, { useState, useEffect } from 'react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Check } from 'lucide-react';
import { cn } from '@/lib/utils';
import {
  isExpertSupportVisible,
  isToolRentalsVisible,
  isWasteRemovalVisible,
  usePartnerAppSettings,
} from '@/hooks/usePartnerAppSettings';
import { useAuth } from '@/contexts/AuthContext';
import { useUserRole } from '@/hooks/useUserRole';
import { supabase } from '@/integrations/supabase/client';

export const PLANNING_TOOL_IDS = [
  'scope',
  'assumptions',
  'schedule',
  'communication_plan',
  'risk',
  'budget',
  'shopping_list',
  'tool_rentals',
  'waste_removal',
  'quality_control',
  'expert_support'
] as const;

export const PLANNING_TOOLS: {
  id: (typeof PLANNING_TOOL_IDS)[number];
  label: string;
  benefit: string;
  /** Short purpose line under the tool window title. */
  purpose: string;
  /** Memorable key takeaway for the planning-tool header banner. */
  keyTakeaway: string;
  /** One-line Definition of Done for the Planning Studio step. */
  doneWhen: string;
  /** Short label for the Planning Studio step strip (icons); defaults to `label`. */
  trackerLabel?: string;
}[] = [
  {
    id: 'scope',
    label: 'Scope',
    benefit: 'Decide home, spaces, and what work is in this run',
    purpose: 'Decide home, spaces, and what work is in this run',
    keyTakeaway: 'Lock the job before you buy or build',
    doneWhen: 'Home, spaces, and required decisions are complete',
  },
  {
    id: 'assumptions',
    label: 'Context',
    benefit: 'Align on what success needs for this run',
    purpose: 'Align on what success needs for this run',
    keyTakeaway: 'Set expectations up front',
    doneWhen: 'Every condition is agreed or marked Can\'t confirm',
  },
  {
    id: 'schedule',
    label: 'Schedule',
    benefit: 'Turn availability and target dates into a work timeline',
    purpose: 'Turn availability and target dates into a work timeline',
    keyTakeaway: 'A real calendar beats a hopeful end date',
    doneWhen: 'A schedule is generated and saved',
  },
  {
    id: 'communication_plan',
    label: 'Communication Plan',
    trackerLabel: 'Comms',
    benefit: 'Keep people in the loop',
    purpose: 'Keep people in the loop',
    keyTakeaway: 'Make important information known',
    doneWhen: 'Recipients and update method are set',
  },
  {
    id: 'risk',
    label: 'Risk Radar',
    benefit: 'Spot uncertainties that could hit timeline or budget',
    purpose: 'Spot uncertainties that could hit timeline or budget',
    keyTakeaway: 'Go as far as you can - Every step makes the finish line more likely',
    doneWhen: 'Key risks have a handling plan',
  },
  {
    id: 'budget',
    label: 'Budget',
    benefit: 'Set a plan target against the cost lines for this run',
    purpose: 'Set a plan target against the cost lines for this run',
    keyTakeaway: 'Know the number before the spend',
    doneWhen: 'Plan target is set for this run',
  },
  {
    id: 'shopping_list',
    label: 'Shopping',
    benefit: 'Set buy preferences and work the tools-and-materials list',
    purpose: 'Set buy preferences and work the tools-and-materials list',
    keyTakeaway: 'Buy the right kit once',
    doneWhen: 'Shopping settings are saved for this run',
  },
  {
    id: 'tool_rentals',
    label: 'Tool Rental',
    benefit: 'Open Toolio so a rental order can link to this run',
    purpose: 'Open Toolio so a rental order can link to this run',
    keyTakeaway: 'Rent what you need for this run',
    doneWhen: 'Toolio handoff for this run is ready',
  },
  {
    id: 'waste_removal',
    label: 'Waste Removal',
    benefit: 'Reserve disposal planning for this run',
    purpose: 'Reserve disposal planning for this run',
    keyTakeaway: 'Plan disposal before demo day',
    doneWhen: 'Waste step noted until tools ship',
  },
  {
    id: 'quality_control',
    label: 'Quality',
    benefit: 'Set the quality goal and how critical steps get documented',
    purpose: 'Set the quality goal and how critical steps get documented',
    keyTakeaway: 'Prove the critical steps',
    doneWhen: 'Quality goal and documentation scope are set',
  },
  {
    id: 'expert_support',
    label: 'Expert Support',
    trackerLabel: 'Support',
    benefit: 'Book a live pro when in-step AI is not enough',
    purpose: 'Book a live pro when in-step AI is not enough',
    keyTakeaway: 'Escalate when stuck beats guessing',
    doneWhen: 'Pro booking path is available for this run',
  },
];

export function getPlanningToolById(id: PlanningToolId) {
  const tool = PLANNING_TOOLS.find((t) => t.id === id);
  if (!tool) {
    throw new Error(`Unknown planning tool: ${id}`);
  }
  return tool;
}

export type PlanningToolId = (typeof PLANNING_TOOL_IDS)[number];

/** Always included in Planning Studio; not removable in kickoff or Adjust tools. */
export const REQUIRED_PLANNING_TOOL_IDS: PlanningToolId[] = ['scope', 'assumptions'];

/** Kickoff selection card artwork under /public/planning-tools. */
export const PLANNING_TOOL_GRAPHICS: Record<PlanningToolId, string> = {
  scope: '/planning-tools/scope.svg',
  assumptions: '/planning-tools/assumptions.svg',
  schedule: '/planning-tools/schedule.svg',
  communication_plan: '/planning-tools/communication_plan.svg',
  risk: '/planning-tools/risk.svg',
  budget: '/planning-tools/budget.svg',
  shopping_list: '/planning-tools/shopping_list.svg',
  tool_rentals: '/planning-tools/tool_rentals.svg',
  waste_removal: '/planning-tools/waste_removal.svg',
  quality_control: '/planning-tools/quality_control.svg',
  expert_support: '/planning-tools/expert_support.svg',
};

/** Shared display/walk-through order for Discover step 4 and Planning Studio. */
export const PLANNING_TOOLS_DISPLAY_ORDER: PlanningToolId[] = [
  'scope',
  'assumptions',
  'risk',
  'schedule',
  'budget',
  'shopping_list',
  'quality_control',
  'communication_plan',
  'tool_rentals',
  'waste_removal',
  'expert_support',
];

/** @deprecated Prefer PLANNING_TOOLS_DISPLAY_ORDER - same sequence. */
const KICKOFF_TOOLS_GRID_ORDER = PLANNING_TOOLS_DISPLAY_ORDER;

export const DEFAULT_PLANNING_TOOLS_SELECTION: PlanningToolId[] = ['scope', 'assumptions', 'risk'];

/** Preset tool sets by project focus. Scope and Context are always included. */
const FOCUS_PRESETS: Record<string, PlanningToolId[]> = {
  savings: ['scope', 'assumptions', 'budget', 'shopping_list', 'tool_rentals', 'risk'],
  quality: ['scope', 'assumptions', 'quality_control', 'risk'],
  schedule: ['scope', 'assumptions', 'schedule', 'communication_plan', 'risk'],
};

interface ProjectToolsStepProps {
  onComplete: () => void;
  isCompleted: boolean;
  initialSelected?: PlanningToolId[];
  onSelectionChange?: (selected: PlanningToolId[]) => void;
  /** Kickoff step 4: smaller type and spacing so more fits in the viewport */
  compact?: boolean;
}

/** Exported for kickoff step 4 save when parent state has not received onSelectionChange yet. */
export function filterByPartnerAvailability(
  ids: PlanningToolId[],
  partnerAppsEnabled: boolean,
  expertSupportEnabled: boolean,
  toolRentalsEnabled: boolean,
  wasteRemovalEnabled: boolean,
  isAdmin: boolean
): PlanningToolId[] {
  const flags = {
    partnerAppsEnabled,
    expertSupportEnabled,
    toolRentalsEnabled,
    wasteRemovalEnabled,
  };
  return ids.filter(id => {
    if (id === 'expert_support') return isExpertSupportVisible(flags);
    if (id === 'tool_rentals') return isToolRentalsVisible(flags);
    // Future-state shell: admins only, and only when the admin toggle is on.
    if (id === 'waste_removal') return isAdmin && isWasteRemovalVisible(flags);
    return true;
  });
}

/**
 * Product invariant: Planning Studio always includes Scope and Context.
 * Partner-gated tools and admin-only Waste are filtered; empty input becomes the required pair.
 */
export function normalizePlanningToolsSelection(
  ids: PlanningToolId[],
  partnerAppsEnabled: boolean,
  expertSupportEnabled: boolean,
  toolRentalsEnabled: boolean,
  wasteRemovalEnabled: boolean,
  isAdmin: boolean
): PlanningToolId[] {
  const filtered = filterByPartnerAvailability(
    ids,
    partnerAppsEnabled,
    expertSupportEnabled,
    toolRentalsEnabled,
    wasteRemovalEnabled,
    isAdmin
  );
  const requiredMissing = REQUIRED_PLANNING_TOOL_IDS.filter((id) => !filtered.includes(id));
  if (requiredMissing.length === 0) return filtered;
  return [...REQUIRED_PLANNING_TOOL_IDS, ...filtered.filter((id) => !REQUIRED_PLANNING_TOOL_IDS.includes(id))];
}

function sortToolsForKickoffGrid(
  tools: (typeof PLANNING_TOOLS)[number][]
): (typeof PLANNING_TOOLS)[number][] {
  const order = new Map(KICKOFF_TOOLS_GRID_ORDER.map((id, i) => [id, i]));
  return [...tools].sort((a, b) => (order.get(a.id) ?? 99) - (order.get(b.id) ?? 99));
}

export const ProjectToolsStep: React.FC<ProjectToolsStepProps> = ({
  onComplete: _onComplete,
  isCompleted: _isCompleted,
  initialSelected = [],
  onSelectionChange,
  compact = false,
}) => {
  const { user } = useAuth();
  const { isAdmin } = useUserRole();
  const {
    partnerAppsEnabled,
    expertSupportEnabled,
    toolRentalsEnabled,
    wasteRemovalEnabled,
  } = usePartnerAppSettings();
  const [projectFocus, setProjectFocus] = useState<string | null>(null);

  const toolsToShow = React.useMemo(() => {
    const filtered = PLANNING_TOOLS.filter(t =>
      filterByPartnerAvailability(
        [t.id],
        partnerAppsEnabled,
        expertSupportEnabled,
        toolRentalsEnabled,
        wasteRemovalEnabled,
        isAdmin
      ).length > 0
    );
    return sortToolsForKickoffGrid(filtered);
  }, [partnerAppsEnabled, expertSupportEnabled, toolRentalsEnabled, wasteRemovalEnabled, isAdmin]);

  const [selected, setSelected] = useState<Set<PlanningToolId>>(() => {
    const initial = initialSelected.length > 0 ? initialSelected : DEFAULT_PLANNING_TOOLS_SELECTION;
    const filtered = filterByPartnerAvailability(
      initial,
      partnerAppsEnabled,
      expertSupportEnabled,
      toolRentalsEnabled,
      wasteRemovalEnabled,
      isAdmin
    );
    return new Set(filtered as PlanningToolId[]);
  });

  useEffect(() => {
    if (!user?.id) return;
    let cancelled = false;
    (async () => {
      const { data } = await supabase
        .from('user_profiles')
        .select('project_focus')
        .eq('user_id', user.id)
        .maybeSingle();
      if (!cancelled && data?.project_focus != null) setProjectFocus(data.project_focus);
    })();
    return () => { cancelled = true; };
  }, [user?.id]);

  useEffect(() => {
    const fromPersisted =
      initialSelected.length > 0 ? initialSelected : DEFAULT_PLANNING_TOOLS_SELECTION;
    const next = normalizePlanningToolsSelection(
      fromPersisted as PlanningToolId[],
      partnerAppsEnabled,
      expertSupportEnabled,
      toolRentalsEnabled,
      wasteRemovalEnabled,
      isAdmin
    );
    setSelected(new Set(next));
    // Keep KickoffWorkflow.selectedPlanningTools aligned with what the user sees (defaults
    // included). Otherwise step 4 complete can save selected_planning_tools: [] and the
    // Planning Studio shows "no tools selected".
    onSelectionChange?.(next);
  }, [
    initialSelected.join(','),
    partnerAppsEnabled,
    expertSupportEnabled,
    toolRentalsEnabled,
    wasteRemovalEnabled,
    isAdmin,
    onSelectionChange,
  ]);

  const notifySelection = (next: Set<PlanningToolId>) => {
    const validToolIds = new Set(PLANNING_TOOL_IDS as unknown as string[]);
    const withRequired = new Set(next);
    for (const id of REQUIRED_PLANNING_TOOL_IDS) withRequired.add(id);
    if (!partnerAppsEnabled) {
      withRequired.delete('expert_support');
      withRequired.delete('tool_rentals');
      withRequired.delete('waste_removal');
    } else {
      if (!expertSupportEnabled) withRequired.delete('expert_support');
      if (!toolRentalsEnabled) withRequired.delete('tool_rentals');
      if (!wasteRemovalEnabled || !isAdmin) withRequired.delete('waste_removal');
    }
    const cleaned = Array.from(withRequired).filter(id => validToolIds.has(id as any)) as PlanningToolId[];
    onSelectionChange?.(cleaned);
  };

  const handleToggle = (id: PlanningToolId) => {
    if (REQUIRED_PLANNING_TOOL_IDS.includes(id)) return;
    setSelected(prev => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      notifySelection(next);
      return next;
    });
  };

  const handleSelectAll = () => {
    const all = new Set(
      filterByPartnerAvailability(
        [...PLANNING_TOOL_IDS],
        partnerAppsEnabled,
        expertSupportEnabled,
        toolRentalsEnabled,
        wasteRemovalEnabled,
        isAdmin
      )
    );
    setSelected(all);
    notifySelection(all);
  };

  const handleDeselectAll = () => {
    const next = new Set<PlanningToolId>(REQUIRED_PLANNING_TOOL_IDS);
    setSelected(next);
    notifySelection(next);
  };

  const allSelectableIds = React.useMemo(
    () => toolsToShow.map((t) => t.id),
    [toolsToShow]
  );

  const allSelected =
    allSelectableIds.length > 0 && allSelectableIds.every((id) => selected.has(id));

  const handleToggleSelectAll = () => {
    if (allSelected) handleDeselectAll();
    else handleSelectAll();
  };

  const recommendedIds = React.useMemo(() => {
    if (projectFocus === 'savings' || projectFocus === 'quality' || projectFocus === 'schedule') {
      return filterByPartnerAvailability(
        FOCUS_PRESETS[projectFocus],
        partnerAppsEnabled,
        expertSupportEnabled,
        toolRentalsEnabled,
        wasteRemovalEnabled,
        isAdmin
      );
    }
    return filterByPartnerAvailability(
      [...DEFAULT_PLANNING_TOOLS_SELECTION],
      partnerAppsEnabled,
      expertSupportEnabled,
      toolRentalsEnabled,
      wasteRemovalEnabled,
      isAdmin
    );
  }, [
    projectFocus,
    partnerAppsEnabled,
    expertSupportEnabled,
    toolRentalsEnabled,
    wasteRemovalEnabled,
    isAdmin,
  ]);

  const handleUseRecommended = () => {
    const next = new Set(recommendedIds as PlanningToolId[]);
    setSelected(next);
    notifySelection(next);
  };

  const inner = (
    <>
      <div className="flex flex-wrap items-center gap-2">
        <Button
          type="button"
          size="sm"
          className="h-9"
          onClick={handleUseRecommended}
        >
          Apply Recommended Planning Tools
        </Button>
        <Button
          type="button"
          variant="outline"
          size="sm"
          className="h-9 text-xs"
          onClick={handleToggleSelectAll}
        >
          {allSelected ? 'Deselect all' : 'Select all'}
        </Button>
      </div>

      <div
        className={
          compact
            ? // Desktop: 5 cols / 2 rows so every tool fits the kickoff shell without scrolling.
              'grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-5 lg:gap-1.5'
            : 'grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4'
        }
      >
        {toolsToShow.map(({ id, label, benefit }) => {
          const isRequired = REQUIRED_PLANNING_TOOL_IDS.includes(id);
          const isChecked = selected.has(id);
          return (
            <button
              key={id}
              type="button"
              disabled={isRequired}
              aria-pressed={isChecked}
              aria-label={`${label}${isChecked ? ', selected' : ''}`}
              onClick={isRequired ? undefined : () => handleToggle(id)}
              className={cn(
                'group flex flex-col overflow-hidden rounded-xl border bg-card text-left transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2',
                isChecked
                  ? 'border-primary ring-2 ring-primary/30 shadow-sm'
                  : 'border-border hover:border-primary/40 hover:shadow-sm',
                isRequired && 'cursor-default'
              )}
            >
              <div
                className={cn(
                  'relative overflow-hidden bg-muted/40',
                  compact ? 'aspect-[5/4] lg:aspect-[3/2]' : 'aspect-[5/4]'
                )}
              >
                <img
                  src={PLANNING_TOOL_GRAPHICS[id]}
                  alt=""
                  className="h-full w-full object-cover"
                  loading="lazy"
                  draggable={false}
                />
                <span
                  className={cn(
                    'absolute right-2 top-2 flex items-center justify-center rounded-full border shadow-sm transition-colors',
                    compact ? 'h-6 w-6 lg:h-5 lg:w-5 lg:right-1.5 lg:top-1.5' : 'h-7 w-7',
                    isChecked
                      ? 'border-primary bg-primary text-primary-foreground'
                      : 'border-border/80 bg-background/90 text-transparent'
                  )}
                  aria-hidden
                >
                  <Check className={cn(compact ? 'h-3 w-3 lg:h-2.5 lg:w-2.5' : 'h-3.5 w-3.5')} strokeWidth={3} />
                </span>
              </div>
              <div
                className={cn(
                  'flex min-h-0 flex-1 flex-col gap-0.5',
                  compact ? 'p-2 lg:p-1.5' : 'p-3'
                )}
              >
                <span
                  className={cn(
                    'font-display font-semibold leading-tight text-foreground',
                    compact ? 'text-sm lg:text-xs' : 'text-base'
                  )}
                >
                  {label}
                </span>
                <span
                  className={cn(
                    'text-muted-foreground',
                    compact
                      ? 'line-clamp-2 text-[11px] leading-snug lg:line-clamp-1 lg:text-[10px]'
                      : 'line-clamp-2 text-xs leading-snug'
                  )}
                >
                  {benefit}
                </span>
              </div>
            </button>
          );
        })}
      </div>
    </>
  );

  if (compact) {
    return (
      <Card>
        <CardHeader className="shrink-0 p-2 sm:p-3 lg:pb-1">
          <CardTitle className="font-display text-xl font-semibold lg:text-lg">Plan Setup</CardTitle>
        </CardHeader>
        <CardContent className="space-y-3 p-2 sm:space-y-3 sm:p-3 lg:space-y-2">
          {inner}
        </CardContent>
      </Card>
    );
  }

  return <div className="space-y-4">{inner}</div>;
};
