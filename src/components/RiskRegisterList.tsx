import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type PointerEvent as ReactPointerEvent,
  type ReactNode,
} from 'react';
import { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from '@/components/ui/accordion';
import {
  formatRiskPossibleExpense,
  riskBudgetImpactForRanking,
  type RiskRadarPhaseGroup,
} from '@/utils/riskRadarGrouping';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Checkbox } from '@/components/ui/checkbox';
import { Badge } from '@/components/ui/badge';
import { Edit, Trash2, Plus, Info } from 'lucide-react';
import { cn } from '@/lib/utils';
import {
  currentRiskLevelBadgeClass,
  registerRiskLevelOrHigh,
  riskFocusSeveritySelectItemClass,
  riskFocusSeveritySelectTriggerClass,
  type RiskSeverityLevel,
} from '@/utils/riskSeverityStyles';

const RISK_RADAR_COL_WIDTHS_KEY = 'risk-radar-register-col-widths-v1';

type RiskRadarColKey = 'risk' | 'likelihood' | 'impact' | 'mitigation' | 'status';

/** Defaults in px. Status is ~half of the prior fixed width - just enough for High/Med/Low. */
const RISK_RADAR_DEFAULT_COL_WIDTHS: Record<RiskRadarColKey, number> = {
  risk: 168,
  likelihood: 100,
  impact: 200,
  mitigation: 280,
  status: 88,
};

const RISK_RADAR_COL_MIN: Record<RiskRadarColKey, number> = {
  risk: 96,
  likelihood: 72,
  impact: 120,
  mitigation: 140,
  status: 72,
};

function formatRiskLevelShort(level: RiskSeverityLevel): string {
  if (level === 'high') return 'High';
  if (level === 'low') return 'Low';
  return 'Med';
}

function readStoredColWidths(): Partial<Record<RiskRadarColKey, number>> {
  try {
    const raw = localStorage.getItem(RISK_RADAR_COL_WIDTHS_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as Record<string, unknown>;
    const next: Partial<Record<RiskRadarColKey, number>> = {};
    for (const key of Object.keys(RISK_RADAR_DEFAULT_COL_WIDTHS) as RiskRadarColKey[]) {
      const value = parsed[key];
      if (typeof value === 'number' && Number.isFinite(value) && value > 0) {
        next[key] = value;
      }
    }
    return next;
  } catch {
    return {};
  }
}

function ResizableRiskTableHead({
  colKey,
  width,
  onResize,
  className,
  children,
}: {
  colKey: RiskRadarColKey;
  width: number;
  onResize: (key: RiskRadarColKey, nextWidth: number) => void;
  className?: string;
  children: ReactNode;
}) {
  const dragRef = useRef<{ startX: number; startWidth: number } | null>(null);

  const onPointerDown = useCallback(
    (event: ReactPointerEvent<HTMLSpanElement>) => {
      event.preventDefault();
      event.stopPropagation();
      dragRef.current = { startX: event.clientX, startWidth: width };
      const target = event.currentTarget;
      target.setPointerCapture(event.pointerId);

      const onMove = (moveEvent: globalThis.PointerEvent) => {
        const drag = dragRef.current;
        if (!drag) return;
        const delta = moveEvent.clientX - drag.startX;
        onResize(colKey, drag.startWidth + delta);
      };
      const onUp = (upEvent: globalThis.PointerEvent) => {
        dragRef.current = null;
        target.releasePointerCapture(upEvent.pointerId);
        target.removeEventListener('pointermove', onMove);
        target.removeEventListener('pointerup', onUp);
        target.removeEventListener('pointercancel', onUp);
      };
      target.addEventListener('pointermove', onMove);
      target.addEventListener('pointerup', onUp);
      target.addEventListener('pointercancel', onUp);
    },
    [colKey, onResize, width]
  );

  return (
    <TableHead
      className={cn('relative bg-background align-bottom font-semibold text-foreground', className)}
      style={{ width, minWidth: width, maxWidth: width }}
    >
      {children}
      <span
        role="separator"
        aria-orientation="vertical"
        aria-label={`Resize ${colKey} column`}
        onPointerDown={onPointerDown}
        className="absolute inset-y-0 right-0 z-10 w-1.5 cursor-col-resize touch-none hover:bg-primary/30"
      />
    </TableHead>
  );
}

export interface RiskRegisterListRisk {
  id: string;
  risk: string;
  likelihood: 'low' | 'medium' | 'high';
  severity: 'low' | 'medium' | 'high';
  schedule_impact_days: number | null;
  budget_impact_dollars: number | null;
  budget_impact_low?: number | null;
  budget_impact_high?: number | null;
  mitigation: string | null;
  mitigation_actions?: {
    action: string;
    benefit?: string | null;
    completed?: boolean;
    sourceRiskId?: string;
    sourceActionIndex?: number;
  }[] | null;
  benefit?: string | null;
  status?: 'open' | 'mitigated' | 'closed' | 'monitoring';
  is_template_risk?: boolean;
  template_risk_id?: string | null;
  from_standard_foundation?: boolean;
  /** Applied Stage 3 origin (`pfmea` / `register`). Absent on true user-created rows. */
  source?: 'pfmea' | 'register' | null;
  hidden_from_register?: boolean;
}

function scheduleBudgetParts(risk: RiskRegisterListRisk): { schedule: string | null; budget: string | null } {
  const s = risk.schedule_impact_days;
  const schedule =
    s != null && Number(s) > 0
      ? `${s} day${Number(s) === 1 ? '' : 's'} delay`
      : null;
  return { schedule, budget: formatRiskPossibleExpense(risk) };
}

function rankingBudgetImpact(risk: RiskRegisterListRisk): number | null {
  return riskBudgetImpactForRanking(risk);
}

function ImpactIfItDoesContent({ risk }: { risk: RiskRegisterListRisk }) {
  const { schedule, budget } = scheduleBudgetParts(risk);
  const narrative = typeof risk.benefit === 'string' ? risk.benefit.trim() : '';
  if (!narrative && !schedule && !budget) {
    return <span className="text-muted-foreground">-</span>;
  }
  return (
    <div className="space-y-1 text-sm">
      {narrative ? <p className="whitespace-pre-wrap break-words leading-relaxed">{narrative}</p> : null}
      {schedule ? <div>{schedule}</div> : null}
      {budget ? <div>{budget}</div> : null}
    </div>
  );
}

function riskFocusLevelValue(risk: RiskRegisterListRisk): 'low' | 'medium' | 'high' {
  return registerRiskLevelOrHigh(risk.severity);
}

/** Current severity for display: stored severity, else inherent likelihood. */
function currentSeverityLevel(risk: RiskRegisterListRisk): 'low' | 'medium' | 'high' {
  const s = risk.severity?.toLowerCase();
  if (s === 'high' || s === 'medium' || s === 'low') return s;
  return registerRiskLevelOrHigh(risk.likelihood);
}

function EasyModeLikelihoodSeverity({
  risk,
  getRiskLevelColor,
  className,
  labelClassName,
}: {
  risk: RiskRegisterListRisk;
  getRiskLevelColor: (
    likelihood: string,
    scheduleImpact: number | null,
    budgetImpact: number | null
  ) => string;
  className?: string;
  labelClassName?: string;
}) {
  const severity = currentSeverityLevel(risk);
  const badgeWidthClass = 'min-w-[4.75rem] justify-center';
  return (
    <div
      className={cn(
        'grid w-fit grid-cols-[auto_minmax(4.75rem,auto)] items-center gap-x-2 gap-y-1',
        className
      )}
    >
      <span className={cn('text-muted-foreground', labelClassName)}>Likelihood:</span>
      <Badge
        className={cn(
          getRiskLevelColor(
            risk.likelihood,
            risk.schedule_impact_days,
            rankingBudgetImpact(risk)
          ),
          badgeWidthClass
        )}
      >
        {risk.likelihood}
      </Badge>
      <span className={cn('text-muted-foreground', labelClassName)}>Impact:</span>
      <Badge className={cn(currentRiskLevelBadgeClass(severity), badgeWidthClass)}>{severity}</Badge>
    </div>
  );
}

/** True only for run risks the user created (no template link and no applied Stage 3 source). */
function isUserAddedRisk(risk: RiskRegisterListRisk): boolean {
  return (
    !risk.from_standard_foundation &&
    !risk.template_risk_id &&
    !risk.is_template_risk &&
    risk.source == null
  );
}

export type RiskRegisterListProps<T extends RiskRegisterListRisk = RiskRegisterListRisk> = {
  risksToShow: T[];
  risksTotalCount: number;
  hideStandardRisks: boolean;
  usePlanningToolShell: boolean;
  planningStepEmptyMessage: string;
  riskFocusRun: boolean;
  riskFocusEasyMode: boolean;
  readOnly: boolean;
  mode: 'template' | 'run';
  variant: string;
  friendlyRiskRadarRegisterUi: boolean;
  advancedMode: boolean;
  wfTableAdvanced: boolean;
  wfTableFriendly: boolean;
  getRiskLevelColor: (
    likelihood: string,
    scheduleImpact: number | null,
    budgetImpact: number | null
  ) => string;
  getStatusColor: (status: string) => string;
  onOpenDetails: (risk: T) => void;
  onEditRisk: (risk: T) => void;
  onDeleteRisk: (risk: T) => void;
  onUpdateStatus: (risk: T, value: 'open' | 'mitigated' | 'closed' | 'monitoring') => void;
  onMitigationActionCompletedToggle: (risk: T, idx: number) => void;
  onMitigationActionTextBlur: (risk: T, idx: number, value: string) => void;
  onAppendMitigationAction: (risk: T) => void;
  onUpdateCurrentRiskLevel: (risk: T, value: 'low' | 'medium' | 'high') => void;
  phaseGroups?: RiskRadarPhaseGroup<T>[];
};

export function RiskRegisterList<T extends RiskRegisterListRisk>({
  risksToShow,
  risksTotalCount,
  hideStandardRisks,
  usePlanningToolShell,
  planningStepEmptyMessage,
  riskFocusRun,
  riskFocusEasyMode,
  readOnly,
  mode,
  variant,
  friendlyRiskRadarRegisterUi,
  advancedMode,
  wfTableAdvanced,
  wfTableFriendly,
  getRiskLevelColor,
  getStatusColor,
  onOpenDetails,
  onEditRisk,
  onDeleteRisk,
  onUpdateStatus,
  onMitigationActionCompletedToggle,
  onMitigationActionTextBlur,
  onAppendMitigationAction,
  onUpdateCurrentRiskLevel,
  phaseGroups,
}: RiskRegisterListProps<T>) {
  const [colWidths, setColWidths] = useState<Record<RiskRadarColKey, number>>(() => ({
    ...RISK_RADAR_DEFAULT_COL_WIDTHS,
    ...readStoredColWidths(),
  }));

  useEffect(() => {
    try {
      localStorage.setItem(RISK_RADAR_COL_WIDTHS_KEY, JSON.stringify(colWidths));
    } catch {
      // Ignore quota / private mode failures.
    }
  }, [colWidths]);

  const resizeCol = useCallback((key: RiskRadarColKey, nextWidth: number) => {
    const min = RISK_RADAR_COL_MIN[key];
    setColWidths((prev) => ({
      ...prev,
      [key]: Math.max(min, Math.round(nextWidth)),
    }));
  }, []);

  if (phaseGroups) {
    return (
      <div className="flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto overscroll-contain">
        {phaseGroups.length === 0 ? (
          <div className="flex flex-1 flex-col items-center justify-center gap-3 py-12 text-center">
            <p className="text-muted-foreground text-sm">
              {risksTotalCount === 0
                ? 'No risks loaded for this run.'
                : hideStandardRisks
                  ? 'No risks match the current filters. Turn off Hide standard risks or Show hidden risks to see more.'
                  : 'All predefined risks are hidden. Turn on Show hidden risks in Edit Visibility to see them.'}
            </p>
          </div>
        ) : (
          phaseGroups.map((group) => (
            <section key={group.key} className="rounded-lg border bg-card">
              <h3 className="border-b px-4 py-3 text-sm font-semibold">{group.title}</h3>
              <Accordion type="multiple" defaultValue={['high']} className="px-2 pb-2">
                {(
                  [
                    ['high', 'High', group.high],
                    ['medium', 'Medium', group.medium],
                    ['low', 'Low', group.low],
                  ] as const
                ).map(([level, label, rows]) =>
                  rows.length === 0 ? null : (
                    <AccordionItem key={level} value={level} className="border-b-0">
                      <AccordionTrigger className="px-2 py-2 text-sm hover:no-underline">
                        {label} ({rows.length})
                      </AccordionTrigger>
                      <AccordionContent className="!pb-2 !pt-0">
                        <RiskRegisterList
                          risksToShow={rows}
                          risksTotalCount={risksTotalCount}
                          hideStandardRisks={hideStandardRisks}
                          usePlanningToolShell={usePlanningToolShell}
                          planningStepEmptyMessage={planningStepEmptyMessage}
                          riskFocusRun={riskFocusRun}
                          riskFocusEasyMode={riskFocusEasyMode}
                          readOnly={readOnly}
                          mode={mode}
                          variant={variant}
                          friendlyRiskRadarRegisterUi={friendlyRiskRadarRegisterUi}
                          advancedMode={advancedMode}
                          wfTableAdvanced={wfTableAdvanced}
                          wfTableFriendly={wfTableFriendly}
                          getRiskLevelColor={getRiskLevelColor}
                          getStatusColor={getStatusColor}
                          onOpenDetails={onOpenDetails}
                          onEditRisk={onEditRisk}
                          onDeleteRisk={onDeleteRisk}
                          onUpdateStatus={onUpdateStatus}
                          onMitigationActionCompletedToggle={onMitigationActionCompletedToggle}
                          onMitigationActionTextBlur={onMitigationActionTextBlur}
                          onAppendMitigationAction={onAppendMitigationAction}
                          onUpdateCurrentRiskLevel={onUpdateCurrentRiskLevel}
                        />
                      </AccordionContent>
                    </AccordionItem>
                  )
                )}
              </Accordion>
            </section>
          ))
        )}
      </div>
    );
  }

  return (
    <div className="flex min-h-0 flex-1 flex-col overflow-hidden">
                  {risksToShow.length === 0 ? (
                    <div className="flex flex-1 flex-col items-center justify-center gap-3 py-12 text-center">
                      <p className="text-muted-foreground text-sm">
                        {usePlanningToolShell
                          ? planningStepEmptyMessage
                          : risksTotalCount === 0
                            ? 'No risks loaded for this run.'
                            : hideStandardRisks
                              ? 'No risks match the current filters. Turn off Hide standard risks or Show hidden risks to see more.'
                              : 'All predefined risks are hidden. Turn on Show hidden risks in Edit Visibility to see them.'}
                      </p>
                    </div>
                  ) : null}
                  {/* Mobile: Card Layout */}
                  <div
                    className={cn(
                      'min-h-0 flex-1 space-y-3 overflow-y-auto overscroll-contain md:hidden',
                      risksToShow.length === 0 ? 'hidden' : ''
                    )}
                  >
                    {risksToShow.map((risk) => {
                      return (
                        <Card
                          key={risk.id}
                          className={cn(
                            'p-4',
                            riskFocusRun && 'pb-2',
                            riskFocusRun &&
                              'cursor-pointer transition-colors hover:bg-muted/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring'
                          )}
                          tabIndex={riskFocusRun ? 0 : undefined}
                          onClick={riskFocusRun ? () => onOpenDetails(risk) : undefined}
                          onKeyDown={
                            riskFocusRun
                              ? (e) => {
                                  if (e.key === 'Enter' || e.key === ' ') {
                                    e.preventDefault();
                                    onOpenDetails(risk);
                                  }
                                }
                              : undefined
                          }
                        >
                          <div className={cn('space-y-3', riskFocusRun && 'space-y-2')}>
                            <div className="flex items-start gap-2">
                              <div className="min-w-0 flex-1">
                                <div className="text-xs text-muted-foreground mb-1">Potential Issue</div>
                                <div className="flex flex-wrap items-center gap-2">
                                  <h3 className="font-semibold text-sm leading-snug">{risk.risk}</h3>
                                  {riskFocusRun && isUserAddedRisk(risk) ? (
                                    <Badge variant="secondary" className="text-[10px]">
                                      User-Added
                                    </Badge>
                                  ) : null}
                                  {riskFocusRun && risk.hidden_from_register ? (
                                    <Badge variant="secondary" className="text-[10px]">
                                      Hidden
                                    </Badge>
                                  ) : null}
                                </div>
                                {riskFocusEasyMode ? (
                                  <EasyModeLikelihoodSeverity
                                    risk={risk}
                                    getRiskLevelColor={getRiskLevelColor}
                                    className="mt-1.5"
                                    labelClassName="text-xs"
                                  />
                                ) : null}
                              </div>
                              {!readOnly && !riskFocusRun ? (
                                <div
                                  className="flex shrink-0 gap-1"
                                  onClick={(e) => e.stopPropagation()}
                                  onKeyDown={(e) => e.stopPropagation()}
                                >
                                  <Button
                                    variant="ghost"
                                    size="sm"
                                    onClick={() => onEditRisk(risk)}
                                    className="h-11 w-11 p-0"
                                  >
                                    <Edit className="w-4 h-4" />
                                  </Button>
                                  {!(mode === 'run' && risk.is_template_risk) ? (
                                    <Button
                                      variant="ghost"
                                      size="sm"
                                      onClick={() => onDeleteRisk(risk)}
                                      className="h-11 w-11 p-0 text-destructive hover:text-destructive"
                                    >
                                      <Trash2 className="w-4 h-4" />
                                    </Button>
                                  ) : null}
                                </div>
                              ) : null}
                            </div>
                            <div className={cn('space-y-3', riskFocusRun && 'space-y-2')}>
                              {riskFocusRun ? (
                                <>
                                  {!riskFocusEasyMode ? (
                                    <div>
                                      <div className="text-xs text-muted-foreground mb-1">
                                        {friendlyRiskRadarRegisterUi ? 'How likely is it?' : 'Likelihood'}
                                      </div>
                                      <Badge
                                        className={getRiskLevelColor(
                                          risk.likelihood,
                                          risk.schedule_impact_days,
                                          rankingBudgetImpact(risk)
                                        )}
                                      >
                                        {risk.likelihood}
                                      </Badge>
                                    </div>
                                  ) : null}
                                  {advancedMode ? (
                                    <div className="grid grid-cols-3 gap-3">
                                      <div>
                                        <div className="text-xs text-muted-foreground mb-1">Overall Severity</div>
                                        <Badge variant="outline">{risk.severity}</Badge>
                                      </div>
                                      <div>
                                        <div className="text-xs text-muted-foreground mb-1">Possible expense</div>
                                        <div className="text-sm tabular-nums">
                                          {formatRiskPossibleExpense(risk) ?? '-'}
                                        </div>
                                      </div>
                                      <div>
                                        <div className="text-xs text-muted-foreground mb-1">Timeline Risk</div>
                                        <div className="text-sm tabular-nums">
                                          {risk.schedule_impact_days != null ? `${Number(risk.schedule_impact_days)} days` : '-'}
                                        </div>
                                      </div>
                                    </div>
                                  ) : null}
                                  <div>
                                    <div className="text-xs text-muted-foreground mb-1">
                                      {friendlyRiskRadarRegisterUi
                                        ? 'If it happens, then what?'
                                        : 'Impact'}
                                    </div>
                                    <ImpactIfItDoesContent risk={risk} />
                                  </div>
                                </>
                              ) : wfTableAdvanced ? (
                                <>
                                  <div className="grid grid-cols-2 gap-3">
                                    <div>
                                      <div className="text-xs text-muted-foreground mb-1">Severity</div>
                                      <Badge variant="outline">{risk.severity}</Badge>
                                    </div>
                                    <div>
                                      <div className="text-xs text-muted-foreground mb-1">Risk level</div>
                                      <Badge
                                        className={getRiskLevelColor(
                                          risk.likelihood,
                                          risk.schedule_impact_days,
                                          rankingBudgetImpact(risk)
                                        )}
                                      >
                                        {risk.likelihood}
                                      </Badge>
                                    </div>
                                    <div>
                                      <div className="text-xs text-muted-foreground mb-1">Timeline impact</div>
                                      <div className="text-sm tabular-nums">
                                        {risk.schedule_impact_days != null ? `${Number(risk.schedule_impact_days)} days` : '-'}
                                      </div>
                                    </div>
                                    <div>
                                      <div className="text-xs text-muted-foreground mb-1">Possible expense</div>
                                      <div className="text-sm tabular-nums">
                                        {formatRiskPossibleExpense(risk) ?? '-'}
                                      </div>
                                    </div>
                                  </div>
                                  <div>
                                    <div className="text-xs text-muted-foreground mb-1">Impact</div>
                                    <ImpactIfItDoesContent risk={risk} />
                                  </div>
                                </>
                              ) : (
                                <>
                                  <div>
                                    <div className="text-xs text-muted-foreground mb-1">
                                      {wfTableFriendly ? 'How likely is it?' : 'Likelihood'}
                                    </div>
                                    <Badge
                                      className={getRiskLevelColor(
                                        risk.likelihood,
                                        risk.schedule_impact_days,
                                        rankingBudgetImpact(risk)
                                      )}
                                    >
                                      {risk.likelihood}
                                    </Badge>
                                  </div>
                                  <div>
                                    <div className="text-xs text-muted-foreground mb-1">
                                      {wfTableFriendly ? 'If it happens, then what?' : 'Impact'}
                                    </div>
                                    <ImpactIfItDoesContent risk={risk} />
                                  </div>
                                </>
                              )}
                            </div>
                            {mode === 'run' && variant !== 'risk-focus' && (
                              <div>
                                <div className="text-xs text-muted-foreground mb-1">Status</div>
                                {readOnly ? (
                                  <Badge className={getStatusColor(risk.status || 'open')}>
                                    {risk.status || 'open'}
                                  </Badge>
                                ) : (
                                  <Select
                                    value={risk.status || 'open'}
                                    onValueChange={(value) => onUpdateStatus(risk, value as any)}
                                  >
                                    <SelectTrigger className="h-11 text-sm">
                                      <SelectValue />
                                    </SelectTrigger>
                                    <SelectContent>
                                      <SelectItem value="open">Open</SelectItem>
                                      <SelectItem value="mitigated">Mitigated</SelectItem>
                                      <SelectItem value="monitoring">Monitoring</SelectItem>
                                      <SelectItem value="closed">Closed</SelectItem>
                                    </SelectContent>
                                  </Select>
                                )}
                              </div>
                            )}
                            {riskFocusRun ? (
                              <>
                                <div
                                  onClick={(e) => e.stopPropagation()}
                                  onKeyDown={(e) => e.stopPropagation()}
                                >
                                  <div className="text-xs text-muted-foreground mb-1">
                                    {friendlyRiskRadarRegisterUi
                                      ? 'What can we do to prevent it?'
                                      : 'Mitigation'}
                                  </div>
                                  {(risk.mitigation_actions?.length ?? 0) > 0 ? (
                                    <ul className="space-y-2 text-sm">
                                      {risk.mitigation_actions!.map((ma, idx) => (
                                        <li key={idx} className="flex items-start gap-2">
                                          {!readOnly && String(ma.action).trim() ? (
                                            <Checkbox
                                              className="mt-0.5 h-3 w-3 shrink-0 rounded-sm border-[1.5px] [&_svg]:h-2.5 [&_svg]:w-2.5"
                                              checked={Boolean(ma.completed)}
                                              onCheckedChange={() => void onMitigationActionCompletedToggle(risk, idx)}
                                              aria-label={`Planned: ${ma.action}`}
                                            />
                                          ) : null}
                                          <div className="min-w-0 flex-1">
                                            {!readOnly && !String(ma.action).trim() ? (
                                              <Input
                                                className="h-9 text-sm"
                                                placeholder="Describe this mitigation"
                                                defaultValue=""
                                                onBlur={(e) => void onMitigationActionTextBlur(risk, idx, e.target.value)}
                                                onClick={(e) => e.stopPropagation()}
                                                onKeyDown={(e) => e.stopPropagation()}
                                              />
                                            ) : (
                                              <span>
                                                <span className="font-medium">{ma.action}</span>
                                                {ma.benefit ? (
                                                  <span className="text-muted-foreground"> - {ma.benefit}</span>
                                                ) : null}
                                              </span>
                                            )}
                                          </div>
                                        </li>
                                      ))}
                                    </ul>
                                  ) : risk.mitigation ? (
                                    <p className="text-sm">{risk.mitigation}</p>
                                  ) : (
                                    <p className="text-sm text-muted-foreground">No handling steps yet.</p>
                                  )}
                                  {!readOnly ? (
                                    <div className="mt-2 flex justify-center">
                                      <Button
                                        type="button"
                                        variant="ghost"
                                        size="icon"
                                        className="h-8 w-8 shrink-0 text-muted-foreground hover:text-foreground"
                                        aria-label="Add mitigation"
                                        onClick={() => void onAppendMitigationAction(risk)}
                                      >
                                        <Plus className="h-4 w-4" />
                                      </Button>
                                    </div>
                                  ) : null}
                                </div>
                                <div
                                  onClick={(e) => e.stopPropagation()}
                                  onKeyDown={(e) => e.stopPropagation()}
                                >
                                  <div className="text-xs text-muted-foreground mb-1">Current risk level</div>
                                  {readOnly ? (
                                    <Badge className={currentRiskLevelBadgeClass(riskFocusLevelValue(risk))}>
                                      {riskFocusLevelValue(risk) === 'high'
                                        ? 'High'
                                        : riskFocusLevelValue(risk) === 'low'
                                          ? 'Low'
                                          : 'Med'}
                                    </Badge>
                                  ) : (
                                    <Select
                                      value={riskFocusLevelValue(risk)}
                                      onValueChange={(value) =>
                                        onUpdateCurrentRiskLevel(risk, value as 'low' | 'medium' | 'high')
                                      }
                                    >
                                      <SelectTrigger
                                        className={cn(
                                          'h-11 text-sm',
                                          riskFocusSeveritySelectTriggerClass(riskFocusLevelValue(risk))
                                        )}
                                      >
                                        <SelectValue />
                                      </SelectTrigger>
                                      <SelectContent>
                                        <SelectItem value="high" className={riskFocusSeveritySelectItemClass('high')}>
                                          High
                                        </SelectItem>
                                        <SelectItem value="medium" className={riskFocusSeveritySelectItemClass('medium')}>
                                          Med
                                        </SelectItem>
                                        <SelectItem value="low" className={riskFocusSeveritySelectItemClass('low')}>
                                          Low
                                        </SelectItem>
                                      </SelectContent>
                                    </Select>
                                  )}
                                </div>
                              </>
                            ) : (
                              <>
                                {(risk.mitigation_actions && risk.mitigation_actions.length > 0) && (
                                  <div
                                    onClick={(e) => e.stopPropagation()}
                                    onKeyDown={(e) => e.stopPropagation()}
                                  >
                                    <div className="text-xs text-muted-foreground mb-1">
                                      What can we do to prevent it?
                                    </div>
                                    <ul className="space-y-2 text-sm">
                                      {risk.mitigation_actions.map((ma, idx) => (
                                        <li key={idx} className="flex items-start gap-2">
                                          <span>
                                            <span className="font-medium">{ma.action}</span>
                                            {ma.benefit ? (
                                              <span className="text-muted-foreground"> - {ma.benefit}</span>
                                            ) : null}
                                          </span>
                                        </li>
                                      ))}
                                    </ul>
                                  </div>
                                )}
                                {!risk.mitigation_actions?.length && risk.mitigation && (
                                  <div>
                                    <div className="text-xs text-muted-foreground mb-1">
                                      What can we do to prevent it?
                                    </div>
                                    <p className="text-sm">{risk.mitigation}</p>
                                  </div>
                                )}
                              </>
                            )}
                            {!(mode === 'run' && variant === 'risk-focus') ? (
                              <Button
                                type="button"
                                variant="outline"
                                size="sm"
                                className="w-full"
                                onClick={() => onOpenDetails(risk)}
                              >
                                <Info className="w-4 h-4 mr-2" />
                                More details
                              </Button>
                            ) : null}
                          </div>
                        </Card>
                    );
                    })}
                  </div>

                  {/* Desktop: Table Layout - fills remaining height */}
                  <div
                    className={cn(
                      'hidden min-h-0 flex-1 flex-col overflow-hidden md:flex',
                      risksToShow.length === 0 ? 'md:hidden' : ''
                    )}
                  >
                    <div className="min-h-0 flex-1 overflow-auto rounded-md border border-border/60">
                      <Table
                        wrapperClassName="overflow-visible"
                        className={cn(
                          riskFocusRun && 'table-fixed',
                          riskFocusRun &&
                            '[&_td]:!px-3 [&_td]:!py-1.5 [&_td]:!pb-1 [&_td]:!align-top [&_th]:!px-3 [&_th]:align-bottom [&_th]:pb-2 [&_th]:pt-2.5'
                        )}
                      >
                      <TableHeader className="sticky top-0 z-20 border-b bg-background shadow-sm [&_tr]:border-b-0">
                        <TableRow className="border-b-0 bg-background hover:bg-background">
                          {riskFocusRun ? (
                            <ResizableRiskTableHead
                              colKey="risk"
                              width={colWidths.risk}
                              onResize={resizeCol}
                              className="pr-2"
                            >
                              Potential Issue
                            </ResizableRiskTableHead>
                          ) : (
                            <TableHead className="min-w-[180px] max-w-[240px] bg-background align-bottom font-semibold text-foreground">
                              Risk
                            </TableHead>
                          )}
                          {riskFocusRun ? (
                            <>
                              {!riskFocusEasyMode ? (
                                <ResizableRiskTableHead
                                  colKey="likelihood"
                                  width={colWidths.likelihood}
                                  onResize={resizeCol}
                                >
                                  {friendlyRiskRadarRegisterUi ? 'How likely is it?' : 'Likelihood'}
                                </ResizableRiskTableHead>
                              ) : null}
                              {advancedMode ? (
                                <TableHead className="w-[120px] bg-background align-bottom font-semibold text-foreground">
                                  Overall Severity
                                </TableHead>
                              ) : null}
                              {advancedMode ? (
                                <TableHead className="w-[120px] bg-background align-bottom font-semibold text-foreground">
                                  Possible expense
                                </TableHead>
                              ) : null}
                              {advancedMode ? (
                                <TableHead className="w-[120px] bg-background align-bottom font-semibold text-foreground">
                                  Timeline Risk
                                </TableHead>
                              ) : null}
                            </>
                          ) : wfTableAdvanced ? (
                            <>
                              <TableHead className="w-[100px] bg-background align-bottom font-semibold text-foreground">
                                Severity
                              </TableHead>
                              <TableHead className="w-[120px] bg-background align-bottom font-semibold text-foreground">
                                Timeline impact
                              </TableHead>
                              <TableHead className="w-[120px] bg-background align-bottom font-semibold text-foreground">
                                Possible expense
                              </TableHead>
                              <TableHead className="w-[120px] bg-background align-bottom font-semibold text-foreground">
                                Risk level
                              </TableHead>
                            </>
                          ) : (
                            <TableHead className="w-[100px] bg-background align-bottom font-semibold text-foreground">
                              {wfTableFriendly ? 'How likely is it?' : 'Likelihood'}
                            </TableHead>
                          )}
                          {riskFocusRun ? (
                            <ResizableRiskTableHead
                              colKey="impact"
                              width={colWidths.impact}
                              onResize={resizeCol}
                            >
                              {wfTableFriendly || friendlyRiskRadarRegisterUi
                                ? 'If it happens, then what?'
                                : 'Impact'}
                            </ResizableRiskTableHead>
                          ) : (
                            <TableHead className="min-w-[140px] max-w-[200px] bg-background align-bottom font-semibold text-foreground">
                              {wfTableFriendly || friendlyRiskRadarRegisterUi
                                ? 'If it happens, then what?'
                                : 'Impact'}
                            </TableHead>
                          )}
                          {riskFocusRun ? (
                            <ResizableRiskTableHead
                              colKey="mitigation"
                              width={colWidths.mitigation}
                              onResize={resizeCol}
                            >
                              {wfTableFriendly || friendlyRiskRadarRegisterUi
                                ? 'What can we do to prevent it?'
                                : 'Mitigation'}
                            </ResizableRiskTableHead>
                          ) : (
                            <TableHead className="min-w-[200px] bg-background align-bottom font-semibold text-foreground">
                              {wfTableFriendly || friendlyRiskRadarRegisterUi
                                ? 'What can we do to prevent it?'
                                : 'Mitigation'}
                            </TableHead>
                          )}
                          {mode === 'run' && variant === 'risk-focus' ? (
                            <ResizableRiskTableHead
                              colKey="status"
                              width={colWidths.status}
                              onResize={resizeCol}
                              className="!px-1 text-[11px] leading-tight"
                            >
                              Current risk level
                            </ResizableRiskTableHead>
                          ) : null}
                          {mode === 'run' && variant !== 'risk-focus' ? (
                            <TableHead className="w-[120px] bg-background align-bottom font-semibold text-foreground">
                              Status
                            </TableHead>
                          ) : null}
                          {!riskFocusRun ? (
                            <TableHead className="w-[120px] bg-background align-bottom font-semibold text-foreground">
                              Actions
                            </TableHead>
                          ) : null}
                        </TableRow>
                      </TableHeader>
                      <TableBody>
                        {risksToShow.map((risk) => (
                          <TableRow
                            key={risk.id}
                            className={cn(
                              riskFocusRun &&
                                'cursor-pointer hover:bg-muted/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2'
                            )}
                            tabIndex={riskFocusRun ? 0 : undefined}
                            onClick={riskFocusRun ? () => onOpenDetails(risk) : undefined}
                            onKeyDown={
                              riskFocusRun
                                ? (e) => {
                                    if (e.key === 'Enter' || e.key === ' ') {
                                      e.preventDefault();
                                      onOpenDetails(risk);
                                    }
                                  }
                                : undefined
                            }
                          >
                            <TableCell
                              className={cn('font-medium', riskFocusRun && 'align-top')}
                              style={
                                riskFocusRun
                                  ? {
                                      width: colWidths.risk,
                                      minWidth: colWidths.risk,
                                      maxWidth: colWidths.risk,
                                    }
                                  : undefined
                              }
                            >
                              <div className="space-y-1.5">
                                <div className="flex flex-wrap items-center gap-2">
                                  <span>{risk.risk}</span>
                                  {riskFocusRun && isUserAddedRisk(risk) ? (
                                    <Badge variant="secondary" className="text-[10px]">
                                      User-Added
                                    </Badge>
                                  ) : null}
                                  {riskFocusRun && risk.hidden_from_register ? (
                                    <Badge variant="secondary" className="text-[10px]">
                                      Hidden
                                    </Badge>
                                  ) : null}
                                </div>
                                {riskFocusEasyMode ? (
                                  <EasyModeLikelihoodSeverity
                                    risk={risk}
                                    getRiskLevelColor={getRiskLevelColor}
                                    className="text-sm"
                                  />
                                ) : null}
                              </div>
                            </TableCell>
                            {riskFocusRun ? (
                              <>
                                {!riskFocusEasyMode ? (
                                  <TableCell
                                    style={{
                                      width: colWidths.likelihood,
                                      minWidth: colWidths.likelihood,
                                      maxWidth: colWidths.likelihood,
                                    }}
                                  >
                                    <Badge
                                      className={getRiskLevelColor(
                                        risk.likelihood,
                                        risk.schedule_impact_days,
                                        rankingBudgetImpact(risk)
                                      )}
                                    >
                                      {risk.likelihood}
                                    </Badge>
                                  </TableCell>
                                ) : null}
                                {advancedMode ? (
                                  <TableCell>
                                    <Badge variant="outline">{risk.severity}</Badge>
                                  </TableCell>
                                ) : null}
                                {advancedMode ? (
                                  <TableCell className="tabular-nums">
                                    {formatRiskPossibleExpense(risk) ?? (
                                      <span className="text-muted-foreground">-</span>
                                    )}
                                  </TableCell>
                                ) : null}
                                {advancedMode ? (
                                  <TableCell className="tabular-nums">
                                    {risk.schedule_impact_days != null ? (
                                      `${Number(risk.schedule_impact_days)}`
                                    ) : (
                                      <span className="text-muted-foreground">-</span>
                                    )}
                                  </TableCell>
                                ) : null}
                              </>
                            ) : wfTableAdvanced ? (
                              <>
                                <TableCell>
                                  <Badge variant="outline">{risk.severity}</Badge>
                                </TableCell>
                                <TableCell className="tabular-nums">
                                  {risk.schedule_impact_days != null ? (
                                    `${Number(risk.schedule_impact_days)}`
                                  ) : (
                                    <span className="text-muted-foreground">-</span>
                                  )}
                                </TableCell>
                                <TableCell className="tabular-nums">
                                  {formatRiskPossibleExpense(risk) ?? (
                                    <span className="text-muted-foreground">-</span>
                                  )}
                                </TableCell>
                                <TableCell>
                                  <Badge className={getRiskLevelColor(risk.likelihood, risk.schedule_impact_days, rankingBudgetImpact(risk))}>
                                    {risk.likelihood}
                                  </Badge>
                                </TableCell>
                              </>
                            ) : (
                              <TableCell>
                                <Badge className={getRiskLevelColor(risk.likelihood, risk.schedule_impact_days, rankingBudgetImpact(risk))}>
                                  {risk.likelihood}
                                </Badge>
                              </TableCell>
                            )}
                            <TableCell
                              className="text-sm align-top"
                              style={
                                riskFocusRun
                                  ? {
                                      width: colWidths.impact,
                                      minWidth: colWidths.impact,
                                      maxWidth: colWidths.impact,
                                    }
                                  : undefined
                              }
                            >
                              <ImpactIfItDoesContent risk={risk} />
                            </TableCell>
                            <TableCell
                              className="text-sm text-muted-foreground align-top"
                              style={
                                riskFocusRun
                                  ? {
                                      width: colWidths.mitigation,
                                      minWidth: colWidths.mitigation,
                                      maxWidth: colWidths.mitigation,
                                    }
                                  : undefined
                              }
                              onClick={riskFocusRun ? (e) => e.stopPropagation() : undefined}
                            >
                              {riskFocusRun ? (
                                <div className="space-y-2">
                                  {(risk.mitigation_actions?.length ?? 0) > 0 ? (
                                    risk.mitigation_actions!.map((ma, idx) => (
                                      <div key={idx} className="flex items-start gap-2">
                                        {!readOnly && String(ma.action).trim() ? (
                                          <Checkbox
                                            className="mt-0.5"
                                            checked={Boolean(ma.completed)}
                                            onCheckedChange={() => void onMitigationActionCompletedToggle(risk, idx)}
                                            aria-label={`Planned: ${ma.action}`}
                                          />
                                        ) : null}
                                        <div className="flex min-w-0 flex-1 flex-col">
                                          {readOnly ? (
                                            <span className="font-medium">{ma.action}</span>
                                          ) : (
                                            <Textarea
                                              key={ma.action}
                                              rows={1}
                                              aria-label={`Mitigation ${idx + 1} for ${risk.risk}`}
                                              placeholder="Describe this mitigation"
                                              defaultValue={ma.action}
                                              className="min-h-0 resize-none border-transparent bg-transparent px-1 py-0 text-sm font-medium text-foreground shadow-none [field-sizing:content] hover:border-input focus:bg-background"
                                              onBlur={(e) => void onMitigationActionTextBlur(risk, idx, e.target.value)}
                                              onClick={(e) => e.stopPropagation()}
                                              onKeyDown={(e) => {
                                                e.stopPropagation();
                                                if (e.key !== 'Enter' || e.shiftKey || e.nativeEvent.isComposing) return;
                                                e.preventDefault();
                                                e.currentTarget.blur();
                                              }}
                                            />
                                          )}
                                          {ma.benefit ? (
                                            <span className="px-1 text-xs text-muted-foreground">{ma.benefit}</span>
                                          ) : null}
                                        </div>
                                      </div>
                                    ))
                                  ) : risk.mitigation ? (
                                    <p className="text-sm">{risk.mitigation}</p>
                                  ) : (
                                    <span className="text-muted-foreground">-</span>
                                  )}
                                  {!readOnly ? (
                                    <div className="flex justify-center pt-0.5">
                                      <Button
                                        type="button"
                                        variant="ghost"
                                        size="icon"
                                        className="h-7 w-7 shrink-0 text-muted-foreground hover:text-foreground"
                                        aria-label="Add mitigation"
                                        onClick={() => void onAppendMitigationAction(risk)}
                                      >
                                        <Plus className="h-3.5 w-3.5" />
                                      </Button>
                                    </div>
                                  ) : null}
                                </div>
                              ) : risk.mitigation_actions && risk.mitigation_actions.length > 0 ? (
                                <div className="space-y-2">
                                  {risk.mitigation_actions.map((ma, idx) => (
                                    <div key={idx} className="flex items-start gap-2">
                                      <div className="flex min-w-0 flex-col">
                                        <span className="font-medium">{ma.action}</span>
                                        {ma.benefit ? (
                                          <span className="text-xs text-muted-foreground">{ma.benefit}</span>
                                        ) : null}
                                      </div>
                                    </div>
                                  ))}
                                </div>
                              ) : (
                                risk.mitigation || '-'
                              )}
                            </TableCell>
                            {mode === 'run' && variant === 'risk-focus' && (
                              <TableCell
                                className="align-top !px-1"
                                style={{
                                  width: colWidths.status,
                                  minWidth: colWidths.status,
                                  maxWidth: colWidths.status,
                                }}
                                onClick={(e) => e.stopPropagation()}
                              >
                                {readOnly ? (
                                  <Badge className={currentRiskLevelBadgeClass(riskFocusLevelValue(risk))}>
                                    {formatRiskLevelShort(riskFocusLevelValue(risk))}
                                  </Badge>
                                ) : (
                                  <Select
                                    value={riskFocusLevelValue(risk)}
                                    onValueChange={(value) =>
                                      onUpdateCurrentRiskLevel(risk, value as 'low' | 'medium' | 'high')
                                    }
                                  >
                                    <SelectTrigger
                                      className={cn(
                                        'h-8 w-full min-w-0 px-1.5 text-xs',
                                        riskFocusSeveritySelectTriggerClass(riskFocusLevelValue(risk))
                                      )}
                                    >
                                      <SelectValue>
                                        {formatRiskLevelShort(riskFocusLevelValue(risk))}
                                      </SelectValue>
                                    </SelectTrigger>
                                    <SelectContent>
                                      <SelectItem value="high" className={riskFocusSeveritySelectItemClass('high')}>
                                        High
                                      </SelectItem>
                                      <SelectItem value="medium" className={riskFocusSeveritySelectItemClass('medium')}>
                                        Med
                                      </SelectItem>
                                      <SelectItem value="low" className={riskFocusSeveritySelectItemClass('low')}>
                                        Low
                                      </SelectItem>
                                    </SelectContent>
                                  </Select>
                                )}
                              </TableCell>
                            )}
                            {mode === 'run' && variant !== 'risk-focus' && (
                              <TableCell>
                                {readOnly ? (
                                  <Badge className={getStatusColor(risk.status || 'open')}>
                                    {risk.status || 'open'}
                                  </Badge>
                                ) : (
                                  <Select
                                    value={risk.status || 'open'}
                                    onValueChange={(value) => onUpdateStatus(risk, value as any)}
                                  >
                                    <SelectTrigger className="h-8 text-xs">
                                      <SelectValue />
                                    </SelectTrigger>
                                    <SelectContent>
                                      <SelectItem value="open">Open</SelectItem>
                                      <SelectItem value="mitigated">Mitigated</SelectItem>
                                      <SelectItem value="monitoring">Monitoring</SelectItem>
                                      <SelectItem value="closed">Closed</SelectItem>
                                    </SelectContent>
                                  </Select>
                                )}
                              </TableCell>
                            )}
                            {!riskFocusRun ? (
                              <TableCell
                                className="align-top"
                                onClick={(e) => e.stopPropagation()}
                              >
                                <div className="flex flex-wrap gap-1">
                                  <Button
                                    type="button"
                                    variant="outline"
                                    size="sm"
                                    onClick={() => onOpenDetails(risk)}
                                    className="h-7 px-2 text-[10px]"
                                  >
                                    Details
                                  </Button>
                                  {!readOnly && (
                                    <>
                                      <Button
                                        variant="ghost"
                                        size="sm"
                                        onClick={() => onEditRisk(risk)}
                                        className="h-7 w-7 p-0"
                                      >
                                        <Edit className="w-3.5 h-3.5" />
                                      </Button>
                                      {!(mode === 'run' && risk.is_template_risk) ? (
                                        <Button
                                          variant="ghost"
                                          size="sm"
                                          onClick={() => onDeleteRisk(risk)}
                                          className="h-7 w-7 p-0 text-destructive hover:text-destructive"
                                        >
                                          <Trash2 className="w-3.5 h-3.5" />
                                        </Button>
                                      ) : null}
                                    </>
                                  )}
                                </div>
                              </TableCell>
                            ) : null}
                          </TableRow>
                        ))}
                      </TableBody>
                    </Table>
                    </div>
                  </div>
    </div>
  );
}
