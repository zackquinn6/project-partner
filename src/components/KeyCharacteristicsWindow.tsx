import { useEffect, useMemo, useState } from "react";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Badge } from "@/components/ui/badge";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { ChevronLeft, ChevronRight, HelpCircle } from "lucide-react";
import { Operation, type WorkflowStep } from "@/interfaces/Project";
import { KeyCharacteristicsExplainer } from "./KeyCharacteristicsExplainer";
import type { StepRiskSummary } from "@/hooks/useRunStepRisk";
import { useActionPriorityTable } from "@/hooks/useActionPriorityTable";
import { useAuth } from "@/contexts/AuthContext";
import { supabase } from "@/integrations/supabase/client";
import type { Database } from "@/integrations/supabase/types";
import { RISK_COMPONENT_CONSUMER_LABELS } from "@/utils/riskProfileRollup";
import { actionPriorityLabel } from "@/utils/actionPriorityTable";
import {
  actionPriorityUrgency,
  isRiskDimension,
  type ActionPriority,
  type RiskDimension,
} from "@/utils/riskDimensions";
import { parseProcessVariablesFromDb } from "@/utils/processVariablesUtils";
import { reportUserFacingError } from "@/utils/errorReporting";
import {
  RISK_ITEM_KIND_LABELS,
  type KeyCharacteristicRow,
  type RiskItemKind,
} from "@/utils/keyCharacteristics";

type PfmeaScoringRow = Database["public"]["Tables"]["pfmea_scoring"]["Row"];

interface KeyCharacteristicsWindowProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  operations: Operation[];
  currentStepId?: string;
  /**
   * Applied risk per step for this run, carrying the run's Key Characteristic register. What is
   * listed here is what the analysis says this user's attention decides, not every output that
   * happens to carry a type.
   */
  stepRiskByStepId?: Map<string, StepRiskSummary>;
}

interface OverviewRow {
  key: string;
  operationIndex: number;
  operationName: string;
  itemLabel: string;
  specValue: string | null;
  severityScore: number | null;
  severityMeaning: string | null;
  actionPriority: ActionPriority;
}

export function KeyCharacteristicsWindow({
  open,
  onOpenChange,
  operations,
  stepRiskByStepId,
}: KeyCharacteristicsWindowProps) {
  const { user } = useAuth();
  const { table: actionPriorityTable, error: actionPriorityError } = useActionPriorityTable();
  const [view, setView] = useState<"overview" | "operation">("overview");
  const [selectedOperationIndex, setSelectedOperationIndex] = useState(0);
  const [showHelpPopup, setShowHelpPopup] = useState(false);
  const [showKCExplainer, setShowKCExplainer] = useState(false);
  const [scoringRows, setScoringRows] = useState<PfmeaScoringRow[] | null>(null);
  const [scoringError, setScoringError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setView("overview");
  }, [open]);

  useEffect(() => {
    if (!open) return;

    let cancelled = false;
    setScoringError(null);

    void (async () => {
      const { data, error } = await supabase
        .from("pfmea_scoring")
        .select("*")
        .eq("criterion_type", "severity");

      if (cancelled) return;

      if (error) {
        const supportCode = await reportUserFacingError({
          source: "priorities",
          operation: "load_severity_rubric",
          userId: user?.id,
          error,
          userMessage: "Severity meanings could not be loaded.",
          notificationTitle: "Severity meanings did not load",
          toastPresenter: "none",
        });
        if (cancelled) return;
        setScoringRows(null);
        setScoringError(`Severity meanings could not be loaded. Error code: ${supportCode}`);
        return;
      }

      setScoringRows(data ?? []);
    })();

    return () => {
      cancelled = true;
    };
  }, [open, user?.id]);

  const scoringByKey = useMemo(() => {
    const map = new Map<string, PfmeaScoringRow>();
    if (!scoringRows) return map;
    for (const row of scoringRows) {
      if (!isRiskDimension(row.dimension)) continue;
      map.set(`${row.dimension}:${row.score}`, row);
    }
    return map;
  }, [scoringRows]);

  const overviewRows = useMemo(() => {
    const rows: OverviewRow[] = [];

    for (let operationIndex = 0; operationIndex < operations.length; operationIndex++) {
      const operation = operations[operationIndex];

      for (const step of operation.steps) {
        const summary = stepRiskByStepId?.get(step.id);
        if (!summary || summary.keyCharacteristics.length === 0) continue;

        const byItem = new Map<string, KeyCharacteristicRow[]>();
        for (const row of summary.keyCharacteristics) {
          const key = `${row.itemKind}:${row.itemId ?? step.id}`;
          const existing = byItem.get(key);
          if (existing) existing.push(row);
          else byItem.set(key, [row]);
        }

        for (const [itemKey, itemRows] of byItem) {
          let worstPriority = itemRows[0].actionPriority;
          for (const row of itemRows) {
            if (actionPriorityUrgency(row.actionPriority) > actionPriorityUrgency(worstPriority)) {
              worstPriority = row.actionPriority;
            }
          }

          const sourceRiskIds = new Set(itemRows.map((row) => row.projectRunRiskId));
          let worstSeverity: number | null = null;
          let severityDimension: RiskDimension | null = null;
          let severitySourcePriority: ActionPriority | null = null;
          let missingSeverity = false;
          let matchedSource = false;

          for (const item of summary.items) {
            if (!sourceRiskIds.has(item.id)) continue;
            matchedSource = true;
            if (item.severityScore === null) {
              missingSeverity = true;
              continue;
            }
            const itemPriority = item.actionPriority;
            const betterSeverity = worstSeverity === null || item.severityScore > worstSeverity;
            const sameSeverityBetterPriority =
              item.severityScore === worstSeverity &&
              itemPriority !== null &&
              (severitySourcePriority === null ||
                actionPriorityUrgency(itemPriority) > actionPriorityUrgency(severitySourcePriority));
            if (betterSeverity || sameSeverityBetterPriority) {
              worstSeverity = item.severityScore;
              severityDimension = item.dimension;
              severitySourcePriority = itemPriority;
            }
          }

          if (!matchedSource) missingSeverity = true;

          let severityMeaning: string | null = null;
          if (!missingSeverity && worstSeverity !== null && severityDimension !== null && scoringRows) {
            const rubric = scoringByKey.get(`${severityDimension}:${worstSeverity}`);
            if (rubric) {
              const authored =
                severityDimension === "quality" ? rubric.quality_effects : rubric.process_effects;
              if (typeof authored === "string" && authored.trim() !== "") {
                severityMeaning = authored.trim();
              }
            }
          }

          let specValue: string | null = null;
          const itemKind = itemRows[0].itemKind;
          const itemId = itemRows[0].itemId;
          if (itemId !== null && itemKind === "output") {
            const output = step.outputs.find((entry) => entry.id === itemId);
            if (output) {
              if (typeof output.requirement === "string" && output.requirement.trim() !== "") {
                specValue = output.requirement.trim();
              } else if (
                typeof output.referenceSpecification === "string" &&
                output.referenceSpecification.trim() !== ""
              ) {
                specValue = output.referenceSpecification.trim();
              }
            }
          } else if (itemId !== null && itemKind === "process_variable") {
            const variables =
              step.inputs !== undefined
                ? step.inputs
                : parseProcessVariablesFromDb(
                    "process_variables" in step
                      ? (step as WorkflowStep & { process_variables?: unknown }).process_variables
                      : undefined
                  );
            const variable = variables.find((entry) => entry.id === itemId);
            if (
              variable &&
              typeof variable.targetValue === "string" &&
              variable.targetValue.trim() !== ""
            ) {
              const value = variable.targetValue.trim();
              specValue =
                typeof variable.unit === "string" && variable.unit.trim() !== ""
                  ? `${value} ${variable.unit.trim()}`
                  : value;
            }
          }

          rows.push({
            key: `${step.id}:${itemKey}`,
            operationIndex,
            operationName: operation.name,
            itemLabel: itemRows[0].itemLabel,
            specValue,
            severityScore: missingSeverity ? null : worstSeverity,
            severityMeaning,
            actionPriority: worstPriority,
          });
        }
      }
    }

    return rows.sort((a, b) => {
      if (a.severityScore === null && b.severityScore !== null) return 1;
      if (a.severityScore !== null && b.severityScore === null) return -1;
      if (a.severityScore !== null && b.severityScore !== null && a.severityScore !== b.severityScore) {
        return b.severityScore - a.severityScore;
      }
      const byPriority =
        actionPriorityUrgency(b.actionPriority) - actionPriorityUrgency(a.actionPriority);
      if (byPriority !== 0) return byPriority;
      return a.itemLabel.localeCompare(b.itemLabel);
    });
  }, [operations, scoringByKey, scoringRows, stepRiskByStepId]);

  /**
   * The operation's Key Characteristics, grouped by the item they are about.
   *
   * Grouping by item rather than by step is the point of this list: it reads as the handful of
   * things where the user's attention is the variable, not as a tour of the risky steps. A
   * severe risk that a jig already makes impossible does not appear, because there is nothing
   * for the user to do about it.
   */
  const getKeyCharacteristicGroups = (operation: Operation) => {
    const groups: {
      key: string;
      itemLabel: string;
      itemKind: RiskItemKind;
      stepTitle: string;
      rows: KeyCharacteristicRow[];
      worstRank: number;
    }[] = [];

    for (const step of operation.steps) {
      const summary = stepRiskByStepId?.get(step.id);
      if (!summary || summary.keyCharacteristics.length === 0) continue;

      const byItem = new Map<string, KeyCharacteristicRow[]>();
      for (const row of summary.keyCharacteristics) {
        const key = `${row.itemKind}:${row.itemId ?? step.id}`;
        const existing = byItem.get(key);
        if (existing) existing.push(row);
        else byItem.set(key, [row]);
      }

      for (const [key, rows] of byItem) {
        groups.push({
          key: `${step.id}:${key}`,
          itemLabel: rows[0].itemLabel,
          itemKind: rows[0].itemKind,
          stepTitle: step.step,
          rows,
          worstRank: Math.max(...rows.map((row) => actionPriorityUrgency(row.actionPriority))),
        });
      }
    }

    return groups.sort((a, b) => b.worstRank - a.worstRank || a.stepTitle.localeCompare(b.stepTitle));
  };

  const goToPrevious = () => {
    setSelectedOperationIndex((prev) => (prev > 0 ? prev - 1 : operations.length - 1));
  };

  const goToNext = () => {
    setSelectedOperationIndex((prev) => (prev < operations.length - 1 ? prev + 1 : 0));
  };

  if (operations.length === 0) return null;

  const currentOperation = operations[selectedOperationIndex];
  const keyCharacteristicGroups = getKeyCharacteristicGroups(currentOperation);
  const overviewReady = scoringRows !== null && actionPriorityTable !== null;
  const overviewLoadError = scoringError ?? actionPriorityError;

  return (
    <>
      {/* Main Priorities window */}
      <Dialog open={open} onOpenChange={onOpenChange}>
        <DialogContent className="max-w-[90vw] lg:max-w-6xl h-[90vh] overflow-hidden flex flex-col">
          <DialogHeader className="flex-shrink-0">
            <div className="flex items-center justify-between gap-4">
              <DialogTitle className="text-lg sm:text-xl font-bold">Priorities</DialogTitle>
              <div className="flex items-center gap-2">
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => setShowHelpPopup(true)}
                  className="flex items-center gap-1 text-xs sm:text-sm"
                >
                  <HelpCircle className="w-4 h-4" />
                  <span className="hidden sm:inline">What are Priorities?</span>
                  <span className="sm:hidden">Help</span>
                </Button>
              </div>
            </div>
          </DialogHeader>

          {view === "overview" ? (
            <div className="flex-1 min-h-0 overflow-y-auto pb-4">
              {overviewLoadError ? (
                <p className="text-sm text-muted-foreground py-8 text-center">{overviewLoadError}</p>
              ) : !overviewReady ? (
                <p className="text-sm text-muted-foreground py-8 text-center">Loading priorities.</p>
              ) : overviewRows.length === 0 ? (
                <div className="text-center py-8 text-muted-foreground">
                  <p>Nothing in this project depends on how carefully you work it.</p>
                  <p className="text-sm mt-2">The normal instructions cover it.</p>
                </div>
              ) : (
                <>
                  <div className="space-y-3 sm:hidden">
                    <div className="grid grid-cols-2 gap-x-3 gap-y-2 border-b pb-3">
                      <div>
                        <div className="text-xs font-semibold">Operation</div>
                        <div className="text-xs text-muted-foreground">where this work happens in the job</div>
                      </div>
                      <div>
                        <div className="text-xs font-semibold">Characteristic</div>
                        <div className="text-xs text-muted-foreground">the thing you want done right</div>
                      </div>
                      <div>
                        <div className="text-xs font-semibold">Severity</div>
                        <div className="text-xs text-muted-foreground">how bad it is if this goes wrong</div>
                      </div>
                      <div>
                        <div className="text-xs font-semibold">Action Priority</div>
                        <div className="text-xs text-muted-foreground">how important you do something here</div>
                      </div>
                    </div>
                    {overviewRows.map((row) => (
                      <button
                        key={row.key}
                        type="button"
                        className="w-full rounded-lg border p-3 text-left"
                        onClick={() => {
                          setSelectedOperationIndex(row.operationIndex);
                          setView("operation");
                        }}
                      >
                        <div className="text-xs text-muted-foreground">{row.operationName}</div>
                        <div className="mt-1 text-sm font-medium">{row.itemLabel}</div>
                        {row.specValue ? (
                          <div className="text-xs text-muted-foreground mt-0.5">{row.specValue}</div>
                        ) : null}
                        {row.severityScore === null ? (
                          <div className="mt-2 text-xs text-muted-foreground">Severity not scored</div>
                        ) : (
                          <div className="mt-2 flex flex-col gap-1 items-start">
                            <span className="font-semibold tabular-nums">{row.severityScore}</span>
                            {row.severityMeaning ? (
                              <Badge variant="outline" className="whitespace-normal text-left font-normal">
                                {row.severityMeaning}
                              </Badge>
                            ) : (
                              <span className="text-xs text-muted-foreground">
                                Severity meaning is missing for this score
                              </span>
                            )}
                          </div>
                        )}
                        <div className="mt-2 text-sm">
                          {actionPriorityLabel(actionPriorityTable, row.actionPriority).label}
                        </div>
                      </button>
                    ))}
                  </div>

                  <div className="hidden sm:block">
                    <Table>
                      <TableHeader>
                        <TableRow>
                          <TableHead className="align-bottom">
                            <div className="font-semibold text-foreground">Operation</div>
                            <div className="text-xs font-normal text-muted-foreground mt-0.5">
                              where this work happens in the job
                            </div>
                          </TableHead>
                          <TableHead className="align-bottom">
                            <div className="font-semibold text-foreground">Characteristic</div>
                            <div className="text-xs font-normal text-muted-foreground mt-0.5">
                              the thing you want done right
                            </div>
                          </TableHead>
                          <TableHead className="align-bottom">
                            <div className="font-semibold text-foreground">Severity</div>
                            <div className="text-xs font-normal text-muted-foreground mt-0.5">
                              how bad it is if this goes wrong
                            </div>
                          </TableHead>
                          <TableHead className="align-bottom">
                            <div className="font-semibold text-foreground">Action Priority</div>
                            <div className="text-xs font-normal text-muted-foreground mt-0.5">
                              how important you do something here
                            </div>
                          </TableHead>
                        </TableRow>
                      </TableHeader>
                      <TableBody>
                        {overviewRows.map((row) => (
                          <TableRow
                            key={row.key}
                            className="cursor-pointer"
                            tabIndex={0}
                            onClick={() => {
                              setSelectedOperationIndex(row.operationIndex);
                              setView("operation");
                            }}
                            onKeyDown={(event) => {
                              if (event.key === "Enter" || event.key === " ") {
                                event.preventDefault();
                                setSelectedOperationIndex(row.operationIndex);
                                setView("operation");
                              }
                            }}
                          >
                            <TableCell className="align-top">{row.operationName}</TableCell>
                            <TableCell className="align-top">
                              <div className="font-medium">{row.itemLabel}</div>
                              {row.specValue ? (
                                <div className="text-xs text-muted-foreground mt-0.5">{row.specValue}</div>
                              ) : null}
                            </TableCell>
                            <TableCell className="align-top">
                              {row.severityScore === null ? (
                                <span className="text-xs text-muted-foreground">Severity not scored</span>
                              ) : (
                                <div className="flex flex-col gap-1 items-start">
                                  <span className="font-semibold tabular-nums">{row.severityScore}</span>
                                  {row.severityMeaning ? (
                                    <Badge variant="outline" className="whitespace-normal text-left font-normal">
                                      {row.severityMeaning}
                                    </Badge>
                                  ) : (
                                    <span className="text-xs text-muted-foreground">
                                      Severity meaning is missing for this score
                                    </span>
                                  )}
                                </div>
                              )}
                            </TableCell>
                            <TableCell className="align-top">
                              {actionPriorityLabel(actionPriorityTable, row.actionPriority).label}
                            </TableCell>
                          </TableRow>
                        ))}
                      </TableBody>
                    </Table>
                  </div>
                </>
              )}
            </div>
          ) : (
            <>
              <div className="flex-shrink-0 space-y-3 sm:space-y-4 border-b pb-3 sm:pb-4">
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  className="px-0 text-xs sm:text-sm"
                  onClick={() => setView("overview")}
                >
                  Back to overview
                </Button>
                <div className="flex items-center gap-2 flex-wrap">
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={goToPrevious}
                    className="px-2 sm:px-3"
                  >
                    <ChevronLeft className="w-4 h-4" />
                  </Button>

                  <div className="flex-1 min-w-[150px] sm:min-w-[200px]">
                    <Select
                      value={selectedOperationIndex.toString()}
                      onValueChange={(value) => setSelectedOperationIndex(parseInt(value))}
                    >
                      <SelectTrigger className="text-xs sm:text-sm">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        {operations.map((operation, index) => (
                          <SelectItem key={operation.id} value={index.toString()}>
                            {operation.name}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>

                  <Button
                    variant="outline"
                    size="sm"
                    onClick={goToNext}
                    className="px-2 sm:px-3"
                  >
                    <ChevronRight className="w-4 h-4" />
                  </Button>
                </div>

                <div className="text-center">
                  <h3 className="font-semibold text-base sm:text-lg">{currentOperation.name}</h3>
                  <p className="text-xs sm:text-sm text-muted-foreground">{currentOperation.description}</p>
                </div>
              </div>

              <div className="flex-1 min-h-0 overflow-y-auto pb-4">
                {keyCharacteristicGroups.length === 0 ? (
                  <div className="text-center py-8 text-muted-foreground">
                    <p>Nothing in this operation depends on how carefully you work it.</p>
                    <p className="text-sm mt-2">The normal instructions cover it.</p>
                  </div>
                ) : (
                  <div className="space-y-4">
                    {keyCharacteristicGroups.map((group) => (
                      <div key={group.key} className="rounded-lg border p-3 sm:p-4">
                        <div className="flex flex-wrap items-baseline gap-2">
                          <h4 className="text-sm font-semibold sm:text-base">{group.itemLabel}</h4>
                          <span className="text-xs text-muted-foreground">
                            {RISK_ITEM_KIND_LABELS[group.itemKind]} on {group.stepTitle}
                          </span>
                          {group.worstRank === 3 ? (
                            <Badge variant="destructive" className="text-xs">
                              Get this right first
                            </Badge>
                          ) : null}
                        </div>

                        <ul className="mt-2 space-y-2">
                          {group.rows.map((row) => (
                            <li key={row.id} className="text-xs leading-relaxed">
                              <span className="font-medium text-foreground">
                                {RISK_COMPONENT_CONSUMER_LABELS[row.dimension]}:
                              </span>{" "}
                              <span className="text-muted-foreground">{row.attentionReason}</span>
                            </li>
                          ))}
                        </ul>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </>
          )}

          <DialogFooter className="flex-shrink-0 border-t pt-4 mt-2 sm:mt-4">
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
              Close
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Help Popup */}
      <Dialog open={showHelpPopup} onOpenChange={setShowHelpPopup}>
        <DialogContent className="max-w-2xl">
          <DialogHeader>
            <DialogTitle className="text-lg font-bold">What are Priorities?</DialogTitle>
          </DialogHeader>
          <div className="space-y-4 text-sm text-muted-foreground leading-relaxed">
            <p className="text-primary font-medium">
              Your critical few for this build: the items where how carefully you work decides
              the outcome.
            </p>
            <p>
              Quality work keeps a close watch on a handful of characteristics, because those
              are the places a miss actually shows. Priorities brings that idea into your hands
              as a short list of the features of this job that still need your care.
            </p>
            <p>
              An item earns a place here only when three things are true. It matters enough to
              act on. How often it goes wrong depends on the person doing the work. And nothing
              in the setup already makes that mistake impossible.
            </p>
            <p>
              That last test is why the list stays short enough to use well. When a jig or
              fixture already prevents the miss, there is nothing left for you to watch. Your
              profile shapes the list too, so a first-timer and someone who has done this many
              times each get the watch list that still belongs to them.
            </p>
            <div className="flex justify-center mt-4">
              <Button
                variant="outline"
                size="sm"
                onClick={() => {
                  setShowHelpPopup(false);
                  setShowKCExplainer(true);
                }}
                className="text-primary border-primary hover:bg-primary/10"
              >
                Learn More About Priorities
              </Button>
            </div>
          </div>
        </DialogContent>
      </Dialog>

      {/* Priorities detailed explainer */}
      <KeyCharacteristicsExplainer
        open={showKCExplainer}
        onOpenChange={setShowKCExplainer}
      />
    </>
  );
}
