import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Dialog, DialogPortal, DialogHeader, DialogTitle, DialogDescription } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Textarea } from '@/components/ui/textarea';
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
  ASSUMPTION_CATEGORY_LABELS,
  ASSUMPTION_HANDLING_LABELS,
  areRunAssumptionsReadyForWorkflow,
  fetchRunAssumptions,
  registerRunAssumptionDecisions,
  type AssumptionLevel,
  type AssumptionUserDecision,
  type RunAssumption,
} from '@/utils/projectAssumptions';

const LEVEL_LABELS: Record<AssumptionLevel, string> = {
  foundation: 'Every project',
  template: 'This project',
};

type DraftRow = {
  statement: string;
  decision: AssumptionUserDecision | null;
};

function draftFromAssumption(assumption: RunAssumption): DraftRow {
  let decision: AssumptionUserDecision | null = null;
  if (assumption.excludedAt !== null) decision = 'does_not_apply';
  else if (assumption.acknowledgedAt !== null) decision = 'agreed';
  return { statement: assumption.statement, decision };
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

  const load = useCallback(async () => {
    if (!currentProjectRun?.id) return;
    setLoading(true);
    try {
      const rows = await fetchRunAssumptions(currentProjectRun.id);
      setAssumptions(rows);
      const next: Record<string, DraftRow> = {};
      for (const row of rows) next[row.id] = draftFromAssumption(row);
      setDrafts(next);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Could not load context.');
    } finally {
      setLoading(false);
    }
  }, [currentProjectRun?.id]);

  useEffect(() => {
    if (!open) return;
    void load();
  }, [open, load]);

  const groups = useMemo(() => {
    const byLevel: Record<AssumptionLevel, RunAssumption[]> = { foundation: [], template: [] };
    for (const assumption of assumptions) byLevel[assumption.sourceLevel].push(assumption);
    return (['template', 'foundation'] as const)
      .filter((level) => byLevel[level].length > 0)
      .map((level) => ({ level, items: byLevel[level] }));
  }, [assumptions]);

  const allDecided = useMemo(() => {
    if (assumptions.length === 0) return true;
    return assumptions.every((a) => {
      const draft = drafts[a.id];
      return draft != null && draft.decision !== null && draft.statement.trim() !== '';
    });
  }, [assumptions, drafts]);

  const updateDraft = (id: string, patch: Partial<DraftRow>) => {
    setDrafts((prev) => {
      const current = prev[id];
      if (!current) return prev;
      return { ...prev, [id]: { ...current, ...patch } };
    });
  };

  const handleSaveAndClose = async () => {
    if (!currentProjectRun?.id) return;
    if (assumptions.length > 0 && !allDecided) {
      toast.message('Agree or mark does not apply for every condition before saving.');
      return;
    }
    setSaving(true);
    try {
      if (assumptions.length > 0) {
        const decisions = assumptions.map((a) => {
          const draft = drafts[a.id];
          if (!draft || draft.decision === null) {
            throw new Error('Every condition needs a decision');
          }
          return {
            id: a.id,
            statement: draft.statement.trim(),
            decision: draft.decision,
          };
        });
        await registerRunAssumptionDecisions(currentProjectRun.id, decisions);
        const refreshed = await fetchRunAssumptions(currentProjectRun.id);
        setAssumptions(refreshed);
        if (!areRunAssumptionsReadyForWorkflow(refreshed)) {
          toast.message('Agree or mark does not apply for every condition before saving.');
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
                {groups.map((group) => (
                  <div key={group.level} className="space-y-2">
                    <p className="text-xs font-medium text-muted-foreground">
                      {LEVEL_LABELS[group.level]}
                    </p>
                    {group.items.map((assumption) => {
                      const draft = drafts[assumption.id] ?? draftFromAssumption(assumption);
                      return (
                        <div
                          key={assumption.id}
                          className="rounded-md border bg-background/50 p-3 space-y-2"
                        >
                          <Textarea
                            value={draft.statement}
                            onChange={(e) => {
                              const nextStatement = e.target.value;
                              updateDraft(assumption.id, {
                                statement: nextStatement,
                                // Edited text must be re-confirmed before register.
                                decision:
                                  nextStatement.trim() !== assumption.statement.trim()
                                    ? null
                                    : draft.decision,
                              });
                            }}
                            rows={3}
                            className="text-sm"
                            disabled={saving}
                          />
                          <div className="flex flex-wrap gap-1">
                            <Badge variant="outline" className="text-[10px]">
                              {ASSUMPTION_CATEGORY_LABELS[assumption.category]}
                            </Badge>
                            <Badge
                              variant={assumption.handling === 'accepted' ? 'secondary' : 'outline'}
                              className="text-[10px]"
                            >
                              {ASSUMPTION_HANDLING_LABELS[assumption.handling]}
                            </Badge>
                          </div>
                          <div className="flex flex-wrap gap-2">
                            <Button
                              type="button"
                              size="sm"
                              variant={draft.decision === 'agreed' ? 'default' : 'outline'}
                              disabled={saving || draft.statement.trim() === ''}
                              onClick={() => updateDraft(assumption.id, { decision: 'agreed' })}
                            >
                              Agree
                            </Button>
                            <Button
                              type="button"
                              size="sm"
                              variant={draft.decision === 'does_not_apply' ? 'secondary' : 'outline'}
                              disabled={saving || draft.statement.trim() === ''}
                              onClick={() =>
                                updateDraft(assumption.id, { decision: 'does_not_apply' })
                              }
                            >
                              Does not apply
                            </Button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </DialogPortal>
    </Dialog>
  );
}
