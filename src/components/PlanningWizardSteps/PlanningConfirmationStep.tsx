import React, { useEffect, useMemo, useState } from 'react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Separator } from '@/components/ui/separator';
import { CheckCircle, Circle } from 'lucide-react';
import type { PlanningToolId } from '@/components/KickoffSteps/ProjectToolsStep';
import type { Phase } from '@/interfaces/Project';
import { parseCustomizationDecisions } from '@/utils/customizationDecisions';
import { format } from 'date-fns';
import { cn } from '@/lib/utils';
import {
  PLANNING_TOOL_SUCCESS_SURFACE_CLASSNAME,
  PLANNING_TOOL_WARNING_SURFACE_CLASSNAME,
} from '@/components/PlanningWizardSteps/planningToolWindowChrome';
import { useProject } from '@/contexts/ProjectContext';
import { supabase } from '@/integrations/supabase/client';
import {
  parseQualityGoalColumn,
  qualityGoalLabel,
  type QualityGoal,
} from '@/utils/qualityGoal';
import { isActionPriority } from '@/utils/riskDimensions';

function phaseTitle(phases: Phase[], phaseId: string): string {
  const p = phases.find((ph) => ph.id === phaseId);
  return typeof p?.name === 'string' && p.name.trim() ? p.name.trim() : phaseId;
}

function resolveChoiceLabel(phases: Phase[], choice: string): string {
  const parts = choice.split(':');
  const opId = parts.length > 1 ? parts[parts.length - 1] : choice;
  for (const phase of phases) {
    const op = phase.operations?.find((operation) => operation.id === opId);
    if (op && typeof op.name === 'string' && op.name.trim()) {
      return op.name.trim();
    }
  }
  return choice;
}

function appendPhaseChoices(
  target: Record<string, string[]>,
  phaseId: string,
  choices: string[],
  phases: Phase[]
) {
  if (!Array.isArray(choices) || choices.length === 0) return;
  const labels = choices.map((choice) => resolveChoiceLabel(phases, choice));
  const existing = target[phaseId] || [];
  target[phaseId] = Array.from(new Set([...existing, ...labels]));
}

const MATERIAL_RISK_LABELS = {
  'basics-only': 'Just essentials',
  balanced: 'Practical buffer',
  'contingency-on-everything': 'Full contingency',
} as const;

const QUALITY_TIER_LABELS = {
  economy: 'Budget grade',
  mid: 'Solid midrange',
  premium: 'Top quality',
} as const;

export type ShoppingMaterialRiskLevel = keyof typeof MATERIAL_RISK_LABELS;
export type ShoppingQualityTier = keyof typeof QUALITY_TIER_LABELS;

export interface PlanningConfirmationToolStatus {
  toolId: PlanningToolId;
  label: string;
  doneWhen: string;
  complete: boolean;
}

export interface PlanningConfirmationStepProps {
  selectedTools: PlanningToolId[];
  /** Per-tool Planning Summary checklist for this review. */
  toolStatuses: PlanningConfirmationToolStatus[];
  phases: Phase[];
  customizationDecisionsRaw: unknown;
  initialBudget?: string;
  initialTimeline?: string;
  /** Latest end date from schedule_events after scheduling. */
  scheduledTimelineEnd?: Date | null;
  /** Sum of budget_data.lineItems budgeted amounts. */
  calculatedBudgetTotal?: number | null;
  /** Kickoff / Quality Control quality goal when stored on the run. */
  initialQualityGoal?: string | null;
  shoppingMaterialRiskLevel?: ShoppingMaterialRiskLevel | null;
  shoppingQualityTier?: ShoppingQualityTier | null;
  shoppingOrderedItemCount?: number | null;
  onOpenTool?: (toolId: PlanningToolId) => void;
}

function formatMoney(amount: number): string {
  return new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency: 'USD',
    maximumFractionDigits: 0,
  }).format(amount);
}

function formatTimelineDate(value: string | Date | null | undefined): string | null {
  if (value === undefined || value === null || value === '') return null;
  const d = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(d.getTime())) return typeof value === 'string' ? value : null;
  return format(d, 'MMM d, yyyy');
}

function severityToTriage(value: unknown): 'high' | 'medium' | 'low' | null {
  if (typeof value !== 'string') return null;
  const raw = value.trim().toLowerCase();
  if (raw === 'high' || raw === 'medium' || raw === 'low') return raw;
  return null;
}

type RiskTriageCounts = {
  high: number;
  medium: number;
  low: number;
  unscored: number;
  total: number;
  unhandledHigh: number;
};

const HIGHLIGHT_CARD_CLASSNAME = 'rounded-md border bg-muted/30 px-2.5 py-1.5';

export function PlanningConfirmationStep({
  selectedTools,
  toolStatuses,
  phases,
  customizationDecisionsRaw,
  initialBudget,
  initialTimeline,
  scheduledTimelineEnd = null,
  calculatedBudgetTotal = null,
  initialQualityGoal = null,
  shoppingMaterialRiskLevel = null,
  shoppingQualityTier = null,
  shoppingOrderedItemCount = null,
  onOpenTool,
}: PlanningConfirmationStepProps) {
  const { currentProjectRun } = useProject();
  const projectRunId = currentProjectRun?.id ?? null;

  const decisions = useMemo(() => parseCustomizationDecisions(customizationDecisionsRaw), [customizationDecisionsRaw]);

  const { standardRows, necessaryRows, generalRows, spaceRows, hasStoredScopeContext } = useMemo(() => {
    const standardMap: Record<string, string[]> = {};
    const necessaryMap: Record<string, string[]> = {};

    const topStandard =
      decisions.standardDecisions &&
      typeof decisions.standardDecisions === 'object' &&
      !Array.isArray(decisions.standardDecisions)
        ? (decisions.standardDecisions as Record<string, string[]>)
        : {};
    const topNecessary =
      decisions.ifNecessaryWork &&
      typeof decisions.ifNecessaryWork === 'object' &&
      !Array.isArray(decisions.ifNecessaryWork)
        ? (decisions.ifNecessaryWork as Record<string, string[]>)
        : {};

    Object.entries(topStandard).forEach(([phaseId, vals]) => {
      appendPhaseChoices(standardMap, phaseId, vals, phases);
    });
    Object.entries(topNecessary).forEach(([phaseId, vals]) => {
      appendPhaseChoices(necessaryMap, phaseId, vals, phases);
    });

    const spaceDecisions =
      decisions.spaceDecisions &&
      typeof decisions.spaceDecisions === 'object' &&
      !Array.isArray(decisions.spaceDecisions)
        ? (decisions.spaceDecisions as Record<
            string,
            {
              standardDecisions?: Record<string, string[]>;
              ifNecessaryWork?: Record<string, string[]>;
            }
          >)
        : {};

    Object.values(spaceDecisions).forEach((spaceState) => {
      const spaceStandard =
        spaceState?.standardDecisions &&
        typeof spaceState.standardDecisions === 'object' &&
        !Array.isArray(spaceState.standardDecisions)
          ? spaceState.standardDecisions
          : {};
      const spaceNecessary =
        spaceState?.ifNecessaryWork &&
        typeof spaceState.ifNecessaryWork === 'object' &&
        !Array.isArray(spaceState.ifNecessaryWork)
          ? spaceState.ifNecessaryWork
          : {};
      Object.entries(spaceStandard).forEach(([phaseId, vals]) => {
        appendPhaseChoices(standardMap, phaseId, vals, phases);
      });
      Object.entries(spaceNecessary).forEach(([phaseId, vals]) => {
        appendPhaseChoices(necessaryMap, phaseId, vals, phases);
      });
    });

    const generalChoices =
      decisions.generalProjectChoices &&
      typeof decisions.generalProjectChoices === 'object' &&
      !Array.isArray(decisions.generalProjectChoices)
        ? (decisions.generalProjectChoices as Record<string, string>)
        : {};
    const general = Object.entries(generalChoices).filter(
      ([, value]) => typeof value === 'string' && value.trim() !== ''
    );

    const spaces = Array.isArray(decisions.spaces) ? decisions.spaces : [];
    const spaceNames = spaces
      .map((space) => {
        if (!space || typeof space !== 'object') return null;
        const record = space as Record<string, unknown>;
        const name = record.space_name ?? record.name;
        return typeof name === 'string' && name.trim() ? name.trim() : null;
      })
      .filter((name): name is string => name != null);

    const completedTools = Array.isArray(decisions.planning_wizard_completed_tools)
      ? decisions.planning_wizard_completed_tools
      : [];
    const scopeComplete = completedTools.includes('scope');

    return {
      standardRows: Object.entries(standardMap).filter(([, vals]) => vals.length > 0),
      necessaryRows: Object.entries(necessaryMap).filter(([, vals]) => vals.length > 0),
      generalRows: general,
      spaceRows: spaceNames,
      hasStoredScopeContext:
        scopeComplete || spaces.length > 0 || Object.keys(spaceDecisions).length > 0,
    };
  }, [decisions, phases]);

  const incompleteCount = toolStatuses.filter((t) => !t.complete).length;
  const allComplete = toolStatuses.length > 0 && incompleteCount === 0;
  const scheduleToolSelected = selectedTools.includes('schedule');
  const budgetToolSelected = selectedTools.includes('budget');
  const qualityToolSelected = selectedTools.includes('quality_control');
  const communicationToolSelected = selectedTools.includes('communication_plan');
  const riskToolSelected = selectedTools.includes('risk');
  const shoppingToolSelected = selectedTools.includes('shopping_list');
  const scopeToolSelected = selectedTools.includes('scope');

  const originalTimelineLabel = formatTimelineDate(initialTimeline);
  const scheduledTimelineLabel = formatTimelineDate(scheduledTimelineEnd);
  const originalBudgetLabel =
    initialBudget !== undefined && initialBudget !== '' ? initialBudget.trim() : null;
  const calculatedBudgetLabel =
    calculatedBudgetTotal !== null && !Number.isNaN(calculatedBudgetTotal)
      ? formatMoney(calculatedBudgetTotal)
      : null;

  const parsedQualityGoal: QualityGoal | undefined = parseQualityGoalColumn(initialQualityGoal);

  const [stakeholderCount, setStakeholderCount] = useState<number | null>(null);
  const [riskCounts, setRiskCounts] = useState<RiskTriageCounts | null>(null);

  useEffect(() => {
    if (!projectRunId || !communicationToolSelected) {
      setStakeholderCount(null);
      return;
    }

    let cancelled = false;
    (async () => {
      const { data: plan, error: planError } = await supabase
        .from('project_communication_plans')
        .select('id')
        .eq('project_run_id', projectRunId)
        .maybeSingle();

      if (cancelled) return;
      if (planError || !plan?.id) {
        setStakeholderCount(0);
        return;
      }

      const { count, error: countError } = await supabase
        .from('communication_stakeholders')
        .select('id', { count: 'exact', head: true })
        .eq('plan_id', plan.id);

      if (cancelled) return;
      if (countError || count == null) {
        setStakeholderCount(0);
        return;
      }
      setStakeholderCount(count);
    })();

    return () => {
      cancelled = true;
    };
  }, [projectRunId, communicationToolSelected]);

  useEffect(() => {
    if (!projectRunId || !riskToolSelected) {
      setRiskCounts(null);
      return;
    }

    let cancelled = false;
    (async () => {
      const { data, error } = await supabase
        .from('project_run_risks')
        .select('action_priority, severity, hidden_from_register, excluded_by_customization, mitigation_strategy, mitigation_actions')
        .eq('project_run_id', projectRunId);

      if (cancelled) return;
      if (error || !Array.isArray(data)) {
        setRiskCounts({ high: 0, medium: 0, low: 0, unscored: 0, total: 0, unhandledHigh: 0 });
        return;
      }

      let high = 0;
      let medium = 0;
      let low = 0;
      let unscored = 0;
      let total = 0;
      let unhandledHigh = 0;
      for (const row of data) {
        if (row.hidden_from_register === true || row.excluded_by_customization === true) continue;
        total += 1;
        const isHigh =
          row.action_priority === 'H' ||
          (!isActionPriority(row.action_priority) && severityToTriage(row.severity) === 'high');
        if (isActionPriority(row.action_priority)) {
          if (row.action_priority === 'H') high += 1;
          else if (row.action_priority === 'M') medium += 1;
          else low += 1;
        } else {
          const fromSeverity = severityToTriage(row.severity);
          if (fromSeverity === 'high') high += 1;
          else if (fromSeverity === 'medium') medium += 1;
          else if (fromSeverity === 'low') low += 1;
          else unscored += 1;
        }
        if (isHigh) {
          const actions = Array.isArray(row.mitigation_actions) ? row.mitigation_actions : [];
          const hasHandling =
            actions.some((action) => String((action as { action?: string }).action ?? '').trim()) ||
            Boolean(typeof row.mitigation_strategy === 'string' && row.mitigation_strategy.trim());
          if (!hasHandling) unhandledHigh += 1;
        }
      }
      setRiskCounts({ high, medium, low, unscored, total, unhandledHigh });
    })();

    return () => {
      cancelled = true;
    };
  }, [projectRunId, riskToolSelected]);

  const shoppingSummaryParts: string[] = [];
  if (
    shoppingMaterialRiskLevel != null &&
    Object.prototype.hasOwnProperty.call(MATERIAL_RISK_LABELS, shoppingMaterialRiskLevel)
  ) {
    shoppingSummaryParts.push(MATERIAL_RISK_LABELS[shoppingMaterialRiskLevel]);
  }
  if (
    shoppingQualityTier != null &&
    Object.prototype.hasOwnProperty.call(QUALITY_TIER_LABELS, shoppingQualityTier)
  ) {
    shoppingSummaryParts.push(QUALITY_TIER_LABELS[shoppingQualityTier]);
  }
  if (shoppingOrderedItemCount != null && shoppingOrderedItemCount > 0) {
    shoppingSummaryParts.push(
      `${shoppingOrderedItemCount} item${shoppingOrderedItemCount === 1 ? '' : 's'} listed`
    );
  }

  const hasReflectContent =
    scheduleToolSelected ||
    budgetToolSelected ||
    qualityToolSelected ||
    communicationToolSelected ||
    riskToolSelected ||
    shoppingToolSelected ||
    originalTimelineLabel !== null ||
    originalBudgetLabel !== null ||
    scheduledTimelineLabel !== null ||
    calculatedBudgetLabel !== null;

  const hasScopeDetails =
    standardRows.length > 0 ||
    necessaryRows.length > 0 ||
    generalRows.length > 0 ||
    spaceRows.length > 1;

  return (
    <div className="space-y-3">
      <Card>
        <CardHeader className="p-3 sm:p-4">
          <CardTitle className="text-base sm:text-lg">Planning Summary</CardTitle>
          <p className="text-sm text-muted-foreground">
            Starting the project locks this plan as your baseline. Reflect on kickoff goals, then start, or edit the plan
            for any incomplete tools.
          </p>
        </CardHeader>
        <CardContent className="space-y-3 p-3 pt-0 sm:p-4 sm:pt-0">
          <div className="flex flex-col gap-4 md:flex-row md:items-start md:gap-6">
            <section className="shrink-0">
              <h3 className="mb-1.5 text-sm font-semibold text-foreground">Planning checklist</h3>
              {toolStatuses.length === 0 ? (
                <p className="text-sm text-muted-foreground">
                  No planning tools are selected. Select Planning Studio Tools, or start if you intentionally have none.
                </p>
              ) : (
                <ul className="inline-grid grid-cols-1 gap-1.5">
                  {toolStatuses.map((tool) => (
                    <li key={tool.toolId}>
                      <button
                        type="button"
                        onClick={() => onOpenTool?.(tool.toolId)}
                        className={cn(
                          'flex w-full items-center gap-2 rounded-md border px-3 py-1.5 text-left text-sm transition-colors',
                          'hover:bg-muted/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2',
                          tool.complete
                            ? PLANNING_TOOL_SUCCESS_SURFACE_CLASSNAME
                            : PLANNING_TOOL_WARNING_SURFACE_CLASSNAME
                        )}
                        aria-label={`Open ${tool.label}`}
                      >
                        {tool.complete ? (
                          <CheckCircle className="h-4 w-4 shrink-0 text-success" aria-hidden />
                        ) : (
                          <Circle className="h-4 w-4 shrink-0 text-warning-soft" aria-hidden />
                        )}
                        <span className="whitespace-nowrap font-medium text-foreground">{tool.label}</span>
                      </button>
                    </li>
                  ))}
                </ul>
              )}
              {toolStatuses.length > 0 && !allComplete ? (
                <p className="mt-2 text-xs text-warning-soft">
                  {incompleteCount} tool{incompleteCount === 1 ? '' : 's'} still incomplete. Finish them or remove them from
                  Planning Studio tools before starting.
                </p>
              ) : null}
            </section>

            <div className="min-w-0 flex-1 space-y-3">
              <section>
                <h3 className="mb-1.5 text-sm font-semibold text-foreground">Reflect</h3>
                <p className="mb-2 text-sm text-muted-foreground">
                  Compare your original ambitions with what planning produced. If the gap is too large, edit the plan
                  before you start.
                </p>
                {hasReflectContent ? (
                  <div className="space-y-2">
                    {scheduleToolSelected ||
                    originalTimelineLabel !== null ||
                    scheduledTimelineLabel !== null ? (
                      <div className={cn(HIGHLIGHT_CARD_CLASSNAME, 'grid gap-3 text-sm sm:grid-cols-2')}>
                        <div>
                          <p className="text-xs text-muted-foreground">Goal Timeline</p>
                          <p className="font-medium text-foreground">
                            {originalTimelineLabel ?? (
                              <span className="font-normal text-muted-foreground">Not set at kickoff</span>
                            )}
                          </p>
                        </div>
                        <div>
                          <p className="text-xs text-muted-foreground">Scheduled timeline</p>
                          <p className="font-medium text-foreground">
                            {!scheduleToolSelected ? (
                              <span className="font-normal text-muted-foreground">N/A</span>
                            ) : (
                              scheduledTimelineLabel ?? (
                                <span className="font-normal text-muted-foreground">Not scheduled yet</span>
                              )
                            )}
                          </p>
                        </div>
                      </div>
                    ) : null}

                    {budgetToolSelected ||
                    originalBudgetLabel !== null ||
                    calculatedBudgetLabel !== null ? (
                      <div className={cn(HIGHLIGHT_CARD_CLASSNAME, 'grid gap-3 text-sm sm:grid-cols-2')}>
                        <div>
                          <p className="text-xs text-muted-foreground">Kickoff goal</p>
                          <p className="font-medium text-foreground">
                            {originalBudgetLabel ?? (
                              <span className="font-normal text-muted-foreground">Not set at kickoff</span>
                            )}
                          </p>
                        </div>
                        <div>
                          <p className="text-xs text-muted-foreground">Plan target</p>
                          <p className="font-medium text-foreground">
                            {!budgetToolSelected ? (
                              <span className="font-normal text-muted-foreground">N/A</span>
                            ) : (
                              calculatedBudgetLabel ?? (
                                <span className="font-normal text-muted-foreground">No budget line items yet</span>
                              )
                            )}
                          </p>
                        </div>
                      </div>
                    ) : null}

                    {qualityToolSelected ? (
                      <div className={cn(HIGHLIGHT_CARD_CLASSNAME, 'text-sm')}>
                        <p className="text-xs text-muted-foreground">Quality</p>
                        <p className="font-medium text-foreground">
                          {parsedQualityGoal ? (
                            `${qualityGoalLabel(parsedQualityGoal)} quality selected.`
                          ) : (
                            <span className="font-normal text-muted-foreground">Quality goal not set</span>
                          )}
                        </p>
                      </div>
                    ) : null}

                    {communicationToolSelected ? (
                      <div className={cn(HIGHLIGHT_CARD_CLASSNAME, 'text-sm')}>
                        <p className="text-xs text-muted-foreground">Communication Plan</p>
                        <p className="font-medium text-foreground">
                          {stakeholderCount == null ? (
                            <span className="font-normal text-muted-foreground">Loading people…</span>
                          ) : stakeholderCount === 0 ? (
                            <span className="font-normal text-muted-foreground">
                              No people identified for updates
                            </span>
                          ) : (
                            `${stakeholderCount} people identified for updates`
                          )}
                        </p>
                      </div>
                    ) : null}

                    {riskToolSelected ? (
                      <div className={cn(HIGHLIGHT_CARD_CLASSNAME, 'text-sm')}>
                        <p className="text-xs text-muted-foreground">Risk Radar</p>
                        <p className="font-medium text-foreground">
                          {riskCounts == null ? (
                            <span className="font-normal text-muted-foreground">Loading risks…</span>
                          ) : riskCounts.total === 0 ? (
                            <span className="font-normal text-muted-foreground">No risks on the register</span>
                          ) : (
                            [
                              `${riskCounts.high} high`,
                              `${riskCounts.medium} medium`,
                              `${riskCounts.low} low priority`,
                              riskCounts.unscored > 0 ? `${riskCounts.unscored} unscored` : null,
                            ]
                              .filter((part): part is string => part != null)
                              .join(' · ')
                          )}
                        </p>
                        {riskCounts != null && riskCounts.unhandledHigh > 0 ? (
                          <p className="mt-1 text-xs text-warning-soft">
                            {riskCounts.unhandledHigh} high {riskCounts.unhandledHigh === 1 ? 'uncertainty has' : 'uncertainties have'} no handling plan yet.
                          </p>
                        ) : null}
                      </div>
                    ) : null}

                    {shoppingToolSelected ? (
                      <div className={cn(HIGHLIGHT_CARD_CLASSNAME, 'text-sm')}>
                        <p className="text-xs text-muted-foreground">Shopping</p>
                        <p className="font-medium text-foreground">
                          {shoppingSummaryParts.length > 0 ? (
                            shoppingSummaryParts.join(' · ')
                          ) : (
                            <span className="font-normal text-muted-foreground">
                              No shopping preferences stored yet
                            </span>
                          )}
                        </p>
                      </div>
                    ) : null}
                  </div>
                ) : (
                  <p className="text-sm text-muted-foreground">
                    No kickoff targets or planned timeline/budget values are available to compare yet.
                  </p>
                )}
              </section>

              {scopeToolSelected || hasScopeDetails || hasStoredScopeContext ? (
                <>
                  <Separator />
                  <section>
                    <h3 className="mb-1.5 text-sm font-semibold text-foreground">Scope Decisions</h3>
                    {!hasScopeDetails ? (
                      <p className="text-sm text-muted-foreground">
                        {hasStoredScopeContext
                          ? 'No alternate or optional scope choices were needed for this run.'
                          : 'No scope choices are stored yet. Open Scope and save your selections, or continue if scope is unchanged.'}
                      </p>
                    ) : (
                      <div className="space-y-2">
                        {spaceRows.length > 1 ? (
                          <div>
                            <p className="mb-1 text-xs font-medium uppercase tracking-wide text-muted-foreground">
                              Spaces
                            </p>
                            <ul className="space-y-1.5 text-sm">
                              <li className={cn(HIGHLIGHT_CARD_CLASSNAME, 'text-muted-foreground')}>
                                {spaceRows.join(', ')}
                              </li>
                            </ul>
                          </div>
                        ) : null}
                        {generalRows.length > 0 ? (
                          <div>
                            <p className="mb-1 text-xs font-medium uppercase tracking-wide text-muted-foreground">
                              Project choices
                            </p>
                            <ul className="space-y-1.5 text-sm">
                              {generalRows.map(([decisionId, value]) => (
                                <li key={decisionId} className={HIGHLIGHT_CARD_CLASSNAME}>
                                  <span className="font-medium text-foreground">{decisionId}</span>
                                  <p className="mt-0.5 text-muted-foreground">{value}</p>
                                </li>
                              ))}
                            </ul>
                          </div>
                        ) : null}
                        {standardRows.length > 0 ? (
                          <div>
                            <ul className="space-y-1.5 text-sm">
                              {standardRows.map(([phaseId, vals]) => (
                                <li key={phaseId} className={HIGHLIGHT_CARD_CLASSNAME}>
                                  <span className="font-medium text-foreground">
                                    {phaseTitle(phases, phaseId)}
                                  </span>
                                  <ul className="mt-0.5 list-inside list-disc text-muted-foreground">
                                    {vals.map((v) => (
                                      <li key={v}>{v}</li>
                                    ))}
                                  </ul>
                                </li>
                              ))}
                            </ul>
                          </div>
                        ) : null}
                        {necessaryRows.length > 0 ? (
                          <div>
                            <p className="mb-1 text-xs font-medium uppercase tracking-wide text-muted-foreground">
                              If necessary
                            </p>
                            <ul className="space-y-1.5 text-sm">
                              {necessaryRows.map(([phaseId, vals]) => (
                                <li key={phaseId} className={HIGHLIGHT_CARD_CLASSNAME}>
                                  <span className="font-medium text-foreground">
                                    {phaseTitle(phases, phaseId)}
                                  </span>
                                  <ul className="mt-0.5 list-inside list-disc text-muted-foreground">
                                    {vals.map((v) => (
                                      <li key={v}>{v}</li>
                                    ))}
                                  </ul>
                                </li>
                              ))}
                            </ul>
                          </div>
                        ) : null}
                      </div>
                    )}
                  </section>
                </>
              ) : null}
            </div>
          </div>

          {selectedTools.length === 0 ? null : (
            <>
              <Separator />
              <p className="text-xs text-muted-foreground">
                Starting locks scope, schedule, and budget as the planning baseline for change tracking.
              </p>
            </>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
