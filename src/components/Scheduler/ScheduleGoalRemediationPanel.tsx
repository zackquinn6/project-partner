import React from 'react';
import { AlertCircle, Target } from 'lucide-react';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import type { RemediationSuggestion } from '@/interfaces/Scheduling';
import { format } from 'date-fns';

interface ScheduleGoalRemediationPanelProps {
  goalDate: Date;
  latestDate: Date | null;
  plannedFinish: Date | null;
  riskContingencyDays: number;
  remediations: RemediationSuggestion[];
  warnings: string[];
  isApplying: boolean;
  onApply: (remediation: RemediationSuggestion) => void;
}

export function ScheduleGoalRemediationPanel({
  goalDate,
  latestDate,
  plannedFinish,
  riskContingencyDays,
  remediations,
  warnings,
  isApplying,
  onApply,
}: ScheduleGoalRemediationPanelProps) {
  const riskAdjustedFinish =
    plannedFinish && riskContingencyDays > 0
      ? new Date(plannedFinish.getTime() + riskContingencyDays * 24 * 60 * 60 * 1000)
      : null;

  return (
    <Alert className="border-warning-soft/40 bg-warning-soft/10">
      <AlertCircle className="h-4 w-4 text-warning-soft" />
      <AlertDescription className="space-y-3 text-foreground">
        <div className="space-y-1">
          <p className="text-sm font-medium text-warning-soft">Goal date not met under current constraints</p>
          <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
            {plannedFinish ? (
              <Badge variant="secondary" className="text-xs font-normal">
                Planned finish: {format(plannedFinish, 'MMM dd, yyyy')}
              </Badge>
            ) : (
              <Badge variant="secondary" className="text-xs font-normal">
                No complete placement
              </Badge>
            )}
            <Badge variant="outline" className="text-xs font-normal">
              <Target className="mr-1 h-3 w-3" />
              Goal: {format(goalDate, 'MMM dd, yyyy')}
            </Badge>
            {latestDate ? (
              <Badge variant="outline" className="text-xs font-normal">
                Latest: {format(latestDate, 'MMM dd, yyyy')}
              </Badge>
            ) : null}
            {riskAdjustedFinish ? (
              <Badge variant="outline" className="text-xs font-normal">
                With {riskContingencyDays}d risk: {format(riskAdjustedFinish, 'MMM dd, yyyy')}
              </Badge>
            ) : null}
          </div>
        </div>

        {warnings.length > 0 ? (
          <ul className="list-inside list-disc space-y-0.5 text-xs text-muted-foreground">
            {warnings.map((w) => (
              <li key={w}>{w}</li>
            ))}
          </ul>
        ) : null}

        {remediations.length > 0 ? (
          <div className="space-y-2">
            <p className="text-xs font-medium text-foreground">
              Constraint changes that meet the goal (durations stay the same)
            </p>
            <ul className="space-y-2">
              {remediations.map((remediation) => (
                <li
                  key={`${remediation.type}-${remediation.description}`}
                  className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-border/60 bg-background/60 px-3 py-2"
                >
                  <div className="min-w-0 space-y-0.5">
                    <p className="text-xs font-medium text-foreground">{remediation.description}</p>
                    {remediation.impact.projectedFinishDate ? (
                      <p className="text-[11px] text-muted-foreground">
                        Saves ~{remediation.impact.timeSaved}h vs current plan
                      </p>
                    ) : null}
                  </div>
                  <Button
                    type="button"
                    size="sm"
                    className="h-8 shrink-0 text-xs"
                    disabled={isApplying}
                    onClick={() => onApply(remediation)}
                  >
                    Apply
                  </Button>
                </li>
              ))}
            </ul>
          </div>
        ) : (
          <p className="text-xs text-muted-foreground">
            No single constraint tweak met the goal in simulation. Widen availability or move the latest
            acceptable date, then generate again.
          </p>
        )}
      </AlertDescription>
    </Alert>
  );
}
