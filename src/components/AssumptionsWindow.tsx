import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogPortal,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from '@/components/ui/accordion';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { Loader2, ListChecks } from 'lucide-react';
import { toast } from 'sonner';
import { cn } from '@/lib/utils';
import {
  belowAppHeaderCenteredWindowClasses,
  belowAppHeaderOverlayClasses,
} from '@/utils/responsive';
import { useProject } from '@/contexts/ProjectContext';
import { PlanningToolWindowHeaderActions } from '@/components/PlanningWizardSteps/PlanningToolWindowHeaderActions';
import { PlanningToolContextBanner } from '@/components/PlanningWizardSteps/PlanningToolContextBanner';
import { PlanningToolKeyTakeawayBanner } from '@/components/PlanningWizardSteps/PlanningToolKeyTakeawayBanner';
import { getPlanningToolById } from '@/components/KickoffSteps/ProjectToolsStep';
import {
  PLANNING_TOOL_WINDOW_CONTENT_PADDING_CLASSNAME,
  PLANNING_TOOL_WINDOW_HEADER_SURFACE_CLASSNAME,
  PLANNING_TOOL_WINDOW_SUBTITLE_CLASSNAME,
  PLANNING_TOOL_WINDOW_TITLE_CLASSNAME,
} from '@/components/PlanningWizardSteps/planningToolWindowChrome';
import {
  areRunAssumptionsReadyForWorkflow,
  assumptionStatementForRun,
  fetchRunAssumptions,
  operationIdsInPhases,
  registerRunAssumptionDecisions,
  type AssumptionHandling,
  type AssumptionUserDecision,
  type RunAssumption,
} from '@/utils/projectAssumptions';

type DraftRow = {
  statement: string;
  decision: AssumptionUserDecision | null;
};

const CANNOT_CONFIRM_NEXT_STEP: Record<AssumptionHandling, string> = {
  checked: 'A step in the plan checks this.',
  branched: 'The plan includes the work for when this is not true.',
  accepted: 'The plan does not cover this. Get it checked before you start.',
};

function isReviewableAssumption(assumption: RunAssumption): boolean {
  return assumption.sourceLevel === 'template';
}

function draftFromAssumption(assumption: RunAssumption, statement: string): DraftRow {
  let decision: AssumptionUserDecision | null = null;
  if (assumption.excludedAt !== null) decision = 'does_not_apply';
  else if (assumption.acknowledgedAt !== null) decision = 'agreed';
  // Foundation / general assumptions do not require customer review.
  else if (assumption.sourceLevel === 'foundation') decision = 'agreed';
  return { statement, decision };
}

interface AssumptionsWindowProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  fromPlanningWizard?: boolean;
  /** Fired only after a successful Save and Close that registers every decision. */
  onPlanningWizardComplete?: () => void;
}

export function AssumptionsWindow({
  open,
  onOpenChange,
  fromPlanningWizard = false,
  onPlanningWizardComplete,
}: AssumptionsWindowProps) {
  const { currentProjectRun } = useProject();
  const [assumptions, setAssumptions] = useState<RunAssumption[]>([]);
  const [drafts, setDrafts] = useState<Record<string, DraftRow>>({});
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [confirmAllWarningOpen, setConfirmAllWarningOpen] = useState(false);

  const load = useCallback(async () => {
    if (!currentProjectRun?.id) return;
    setLoading(true);
    try {
      const rows = await fetchRunAssumptions(currentProjectRun.id);
      const operationIds = operationIdsInPhases(currentProjectRun.phases);
      setAssumptions(rows);
      const next: Record<string, DraftRow> = {};
      for (const row of rows) {
        next[row.id] = draftFromAssumption(row, assumptionStatementForRun(row, operationIds));
      }
      setDrafts(next);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Could not load context.');
    } finally {
      setLoading(false);
    }
  }, [currentProjectRun?.id, currentProjectRun?.phases]);

  useEffect(() => {
    if (!open) return;
    void load();
  }, [open, load]);

  const reviewableAssumptions = useMemo(
    () => assumptions.filter(isReviewableAssumption),
    [assumptions]
  );

  const generalAssumptions = useMemo(
    () => assumptions.filter((a) => a.sourceLevel === 'foundation'),
    [assumptions]
  );

  const allDecided = useMemo(() => {
    if (reviewableAssumptions.length === 0) return true;
    return reviewableAssumptions.every((a) => {
      const draft = drafts[a.id];
      return draft != null && draft.decision !== null && draft.statement.trim() !== '';
    });
  }, [reviewableAssumptions, drafts]);

  const updateDraft = (id: string, patch: Partial<DraftRow>) => {
    setDrafts((prev) => {
      const current = prev[id];
      if (!current) return prev;
      return { ...prev, [id]: { ...current, ...patch } };
    });
  };

  const handleConfirmAll = () => {
    if (saving || reviewableAssumptions.length === 0) return;
    setConfirmAllWarningOpen(true);
  };

  const applyConfirmAll = () => {
    setDrafts((prev) => {
      const next = { ...prev };
      for (const assumption of reviewableAssumptions) {
        const current = next[assumption.id];
        if (!current) continue;
        next[assumption.id] = { ...current, decision: 'agreed' };
      }
      return next;
    });
    setConfirmAllWarningOpen(false);
  };

  const handleSaveAndClose = async () => {
    if (!currentProjectRun?.id) return;
    if (reviewableAssumptions.length > 0 && !allDecided) {
      toast.message('Agree or choose Can\'t confirm for every condition before saving.');
      return;
    }
    setSaving(true);
    try {
      if (assumptions.length > 0) {
        const decisions = assumptions.map((a) => {
          const draft = drafts[a.id];
          if (isReviewableAssumption(a)) {
            if (!draft || draft.decision === null) {
              throw new Error('Every condition needs a decision');
            }
            return {
              id: a.id,
              statement: a.statement,
              decision: draft.decision,
            };
          }
          // Foundation: auto-agree; preserve prior does_not_apply if already set.
          const decision: AssumptionUserDecision =
            draft?.decision === 'does_not_apply' ? 'does_not_apply' : 'agreed';
          return {
            id: a.id,
            statement: a.statement,
            decision,
          };
        });
        await registerRunAssumptionDecisions(currentProjectRun.id, decisions);
        const refreshed = await fetchRunAssumptions(currentProjectRun.id);
        setAssumptions(refreshed);
        if (!areRunAssumptionsReadyForWorkflow(refreshed)) {
          toast.message('Agree or choose Can\'t confirm for every condition before saving.');
          return;
        }
      }
      if (fromPlanningWizard) {
        onPlanningWizardComplete?.();
      }
      onOpenChange(false);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Could not save context decisions.');
    } finally {
      setSaving(false);
    }
  };

  const handleCancel = () => {
    if (saving) return;
    onOpenChange(false);
  };

  if (!currentProjectRun) return null;

  return (
    <>
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (!next && !saving) onOpenChange(false);
      }}
      modal={false}
    >
      <DialogPortal>
        {open ? (
          <div
            className={cn(
              'bg-black/60 backdrop-blur-md fixed inset-0 z-[90] transition-opacity duration-200',
              belowAppHeaderOverlayClasses
            )}
            aria-hidden="true"
          />
        ) : null}
        <div
          data-dialog-content
          onClick={(e) => e.stopPropagation()}
          className={cn(
            'fixed inset-0 z-[91] md:fixed',
            belowAppHeaderCenteredWindowClasses,
            'bg-background md:border md:rounded-lg shadow-lg',
            'flex flex-col overflow-hidden'
          )}
        >
          <DialogHeader
            className={cn(
              PLANNING_TOOL_WINDOW_HEADER_SURFACE_CLASSNAME,
              'flex shrink-0 flex-row items-start justify-between gap-3'
            )}
          >
            <div className="min-w-0 flex-1">
              <div className="flex min-w-0 items-center gap-2">
                <ListChecks className="h-5 w-5 shrink-0 text-primary" aria-hidden />
                <DialogTitle className={cn(PLANNING_TOOL_WINDOW_TITLE_CLASSNAME, 'truncate')}>
                  Context
                </DialogTitle>
              </div>
              <DialogDescription className={PLANNING_TOOL_WINDOW_SUBTITLE_CLASSNAME}>
                {getPlanningToolById('assumptions').purpose}
              </DialogDescription>
            </div>
            <PlanningToolWindowHeaderActions
              className="flex-shrink-0"
              onCancel={handleCancel}
              onSaveAndClose={() => {
                void handleSaveAndClose();
              }}
              saveDisabled={saving || loading}
            />
          </DialogHeader>

          <div
            className={cn(
              'flex-1 overflow-y-auto',
              PLANNING_TOOL_WINDOW_CONTENT_PADDING_CLASSNAME
            )}
          >
            <PlanningToolKeyTakeawayBanner
              takeaway={getPlanningToolById('assumptions').keyTakeaway}
              className="mb-3"
            />
            <PlanningToolContextBanner projectRun={currentProjectRun} flush className="mb-4" />

            {loading ? (
              <div className="flex items-center gap-2 text-sm text-muted-foreground">
                <Loader2 className="h-4 w-4 animate-spin" />
                Loading context…
              </div>
            ) : assumptions.length === 0 ? (
              <p className="text-sm text-muted-foreground">No conditions on this run.</p>
            ) : (
              <div className="space-y-4">
                {reviewableAssumptions.length > 0 ? (
                  <div className="rounded-md border">
                      <Table wrapperClassName="overflow-visible" className="block md:table">
                        <TableHeader className="block md:table-header-group">
                          <TableRow className="flex items-center justify-between py-2 md:table-row">
                            <TableHead className="flex h-9 items-center px-3 md:table-cell">Condition</TableHead>
                            <TableHead className="h-9 whitespace-nowrap px-3 text-center md:w-[1%] md:px-1.5">
                              <Button
                                type="button"
                                size="sm"
                                variant="default"
                                disabled={saving}
                                onClick={handleConfirmAll}
                              >
                                Confirm All
                              </Button>
                            </TableHead>
                            <TableHead className="hidden h-9 w-[1%] px-3 md:table-cell" aria-hidden />
                          </TableRow>
                        </TableHeader>
                        <TableBody className="block md:table-row-group">
                          {reviewableAssumptions.map((assumption) => {
                            const draft =
                              drafts[assumption.id] ??
                              draftFromAssumption(
                                assumption,
                                assumptionStatementForRun(
                                  assumption,
                                  operationIdsInPhases(currentProjectRun.phases)
                                )
                              );
                            return (
                              <TableRow key={assumption.id} className="flex flex-wrap pb-2 md:table-row">
                                <TableCell className="w-full px-3 py-2 align-middle text-sm leading-snug md:w-auto">
                                  {draft.statement}
                                  {draft.decision === 'does_not_apply' ? (
                                    <p className="mt-1 text-xs text-warning-soft">
                                      {CANNOT_CONFIRM_NEXT_STEP[assumption.handling]}
                                    </p>
                                  ) : null}
                                </TableCell>
                                <TableCell className="py-1 pl-3 pr-1.5 align-middle text-center md:px-1.5 md:py-2">
                                  <Button
                                    type="button"
                                    size="sm"
                                    variant={
                                      draft.decision === 'agreed' ? 'default' : 'outline'
                                    }
                                    disabled={saving || draft.statement.trim() === ''}
                                    aria-pressed={draft.decision === 'agreed'}
                                    onClick={() =>
                                      updateDraft(assumption.id, { decision: 'agreed' })
                                    }
                                  >
                                    Agree
                                  </Button>
                                </TableCell>
                                <TableCell className="px-1.5 py-1 align-middle text-right md:px-3 md:py-2">
                                  <Button
                                    type="button"
                                    size="sm"
                                    variant={
                                      draft.decision === 'does_not_apply'
                                        ? 'secondary'
                                        : 'outline'
                                    }
                                    disabled={saving || draft.statement.trim() === ''}
                                    aria-pressed={draft.decision === 'does_not_apply'}
                                    onClick={() =>
                                      updateDraft(assumption.id, {
                                        decision: 'does_not_apply',
                                      })
                                    }
                                  >
                                    Can't confirm
                                  </Button>
                                </TableCell>
                              </TableRow>
                            );
                          })}
                        </TableBody>
                      </Table>
                  </div>
                ) : null}

                {generalAssumptions.length > 0 ? (
                  <Accordion type="single" collapsible className="w-full">
                    <AccordionItem
                      value="general-assumptions"
                      className="rounded-md border border-border/50 px-3"
                    >
                      <AccordionTrigger className="py-2 text-xs font-normal text-muted-foreground hover:no-underline hover:text-muted-foreground">
                        General assumptions
                      </AccordionTrigger>
                      <AccordionContent className="pb-2 pt-0">
                        <p className="mb-2 text-xs text-muted-foreground/80">
                          App and guarantee baselines that do not change for this project. No
                          decision is needed here.
                        </p>
                        <ul className="space-y-1">
                          {generalAssumptions.map((assumption) => (
                            <li
                              key={assumption.id}
                              className="border-t border-border/40 py-1 text-xs leading-snug text-muted-foreground first:border-t-0 first:pt-0"
                            >
                              {assumptionStatementForRun(
                                assumption,
                                operationIdsInPhases(currentProjectRun.phases)
                              )}
                            </li>
                          ))}
                        </ul>
                      </AccordionContent>
                    </AccordionItem>
                  </Accordion>
                ) : null}
              </div>
            )}
          </div>
        </div>
      </DialogPortal>
    </Dialog>

    <Dialog open={confirmAllWarningOpen} onOpenChange={setConfirmAllWarningOpen}>
      <DialogContent
        className="z-[100] max-w-md"
        overlayClassName="z-[100]"
      >
        <DialogHeader>
          <DialogTitle>Confirm all?</DialogTitle>
          <DialogDescription>
            Confirm All marks every condition as agreed. Review each line individually when you
            can.
          </DialogDescription>
        </DialogHeader>
        <DialogFooter>
          <Button
            type="button"
            variant="outline"
            onClick={() => setConfirmAllWarningOpen(false)}
          >
            Cancel
          </Button>
          <Button type="button" onClick={applyConfirmAll}>
            Continue anyways
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
    </>
  );
}
