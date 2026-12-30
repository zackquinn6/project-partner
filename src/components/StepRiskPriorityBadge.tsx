import React from 'react';
import { AlertTriangle, ShieldCheck, Info } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { cn } from '@/lib/utils';
import { useActionPriorityTable } from '@/hooks/useActionPriorityTable';
import { actionPriorityLabel } from '@/utils/actionPriorityTable';
import type { StepRiskSummary } from '@/hooks/useRunStepRisk';
import { RISK_COMPONENT_CONSUMER_LABELS } from '@/utils/riskProfileRollup';
import type { ActionPriority } from '@/utils/riskDimensions';

const BADGE_CLASS: Record<ActionPriority, string> = {
  H: 'border-destructive-soft/40 bg-destructive-soft/10 text-destructive-soft',
  M: 'border-warning-soft/40 bg-warning-soft/10 text-warning-soft',
  L: 'border-success/40 bg-success/10 text-success',
};

/**
 * What this step demands before it is worked, from the run's applied risk list.
 *
 * Renders nothing when the step has no scored risk. An empty badge would read as "this step is
 * fine", which is a different claim from "nobody analyzed this step".
 */
export const StepRiskPriorityBadge: React.FC<{
  summary: StepRiskSummary | undefined;
  className?: string;
}> = ({ summary, className }) => {
  const { table } = useActionPriorityTable();

  if (!summary || summary.worstActionPriority === null || !table) return null;

  const ap = summary.worstActionPriority;
  const label = actionPriorityLabel(table, ap);

  return (
    <Popover>
      <PopoverTrigger asChild>
        <button type="button" className={cn('shrink-0', className)}>
          <Badge variant="outline" className={cn('gap-1 text-xs font-medium', BADGE_CLASS[ap])}>
            {ap === 'L' ? (
              <ShieldCheck className="h-3.5 w-3.5" />
            ) : (
              <AlertTriangle className="h-3.5 w-3.5" />
            )}
            {label.label}
          </Badge>
        </button>
      </PopoverTrigger>
      <PopoverContent
        align="start"
        collisionPadding={12}
        className="w-80 max-h-[min(32rem,calc(100dvh-2rem))] overflow-y-auto p-3"
      >
        <p className="text-sm font-semibold">{label.label}</p>
        <p className="mt-1 text-xs text-muted-foreground">{label.description}</p>
        <ul className="mt-3 space-y-2">
          {summary.items.map((item) => (
            <li key={item.id} className="text-xs">
              <div className="flex items-start gap-1.5">
                <Badge
                  variant="outline"
                  className={cn(
                    'mt-0.5 shrink-0 px-1 py-0 text-[10px]',
                    item.actionPriority ? BADGE_CLASS[item.actionPriority] : ''
                  )}
                >
                  {RISK_COMPONENT_CONSUMER_LABELS[item.dimension]}
                </Badge>
                <div className="min-w-0">
                  <div className="font-medium">{item.title}</div>
                  {item.description ? (
                    <div className="text-muted-foreground">{item.description}</div>
                  ) : null}
                  {/*
                    Separates the two cases a single priority badge hides: a risk your attention
                    changes, and a risk that is severe but already engineered out.
                  */}
                  {item.keyCharacteristics.length > 0 ? (
                    <div className="mt-1 text-warning-soft">
                      Watch: {item.keyCharacteristics.map((kc) => kc.itemLabel).join(', ')}
                    </div>
                  ) : null}
                </div>
              </div>
            </li>
          ))}
        </ul>
      </PopoverContent>
    </Popover>
  );
};

/**
 * The short list a user should read before starting a High step. Every warning title is always
 * visible; only its longer explanation opens on request.
 *
 * Key Characteristics are called out separately from the rest. Both are High, but only the KCs
 * are things the user can change by working differently, so lumping them together would spend
 * the user's attention on failures they cannot affect.
 */
export const StepMustGetRightCallout: React.FC<{ summary: StepRiskSummary | undefined }> = ({
  summary,
}) => {
  if (!summary || summary.highCount === 0) return null;

  const highItems = summary.items.filter((item) => item.actionPriority === 'H');
  const keyCharacteristics = highItems.flatMap((item) => item.keyCharacteristics);

  return (
    <div className="mt-3 rounded-md border border-destructive-soft/40 bg-destructive-soft/10 p-3">
      <div className="flex items-center gap-1.5 text-sm font-semibold text-destructive-soft">
        <Info className="h-4 w-4 shrink-0" />
        Get this right the first time
      </div>
      <ul className="mt-2 space-y-1.5">
        {highItems.map((item) => (
          <li key={item.id} className="text-xs text-destructive-soft">
            {item.description ? (
              <details>
                <summary className="cursor-pointer">
                  <span className="font-medium">
                    {RISK_COMPONENT_CONSUMER_LABELS[item.dimension]}:
                  </span>{' '}
                  {item.title}
                </summary>
                <p className="mt-1 pl-4">{item.description}</p>
              </details>
            ) : (
              <>
                <span className="font-medium">
                  {RISK_COMPONENT_CONSUMER_LABELS[item.dimension]}:
                </span>{' '}
                {item.title}
              </>
            )}
          </li>
        ))}
      </ul>
      {keyCharacteristics.length > 0 ? (
        <div className="mt-2.5 border-t border-destructive-soft/40 pt-2">
          <div className="text-xs font-semibold text-destructive-soft">
            Where your attention changes the outcome
          </div>
          <ul className="mt-1 space-y-1">
            {keyCharacteristics.map((kc) => (
              <li key={kc.id} className="text-xs text-destructive-soft">
                <span className="font-medium">{kc.itemLabel}:</span> {kc.attentionReason}
              </li>
            ))}
          </ul>
        </div>
      ) : null}
    </div>
  );
};
