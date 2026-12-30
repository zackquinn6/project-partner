import React, { useMemo } from 'react';
import { Card, CardContent } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from '@/components/ui/collapsible';
import {
  Calendar as CalendarIcon,
  CheckCircle,
  ChevronDown,
  ChevronRight,
  ClipboardCopy,
  Mail,
  Printer,
  Target,
} from 'lucide-react';
import { format, isSameDay } from 'date-fns';
import type { RemediationSuggestion, SchedulingResult, Task } from '@/interfaces/Scheduling';
import { parseCalendarDate } from '@/utils/calendarDate';
import { getScheduledFinishDate, scheduleMeetsGoal } from '@/utils/schedulingEngine';
import { ScheduleGoalRemediationPanel } from '@/components/Scheduler/ScheduleGoalRemediationPanel';
import { useToast } from '@/hooks/use-toast';
import { scheduledWorkHours } from '@/utils/scheduleEntries';

interface TeamMember {
  id: string;
  name: string;
}

export interface ScheduleTableRow {
  date: string;
  task: string;
  worker: string;
  start: string;
  end: string;
  hours: string;
}

interface ScheduleResultsAccordionProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  schedulingResult: SchedulingResult;
  schedulingTasks: Task[];
  teamMembers: TeamMember[];
  targetDate: string;
  dropDeadDate: string;
  riskContingencyDays: number;
  isApplyingRemediation: boolean;
  onApplyRemediation: (remediation: RemediationSuggestion) => void;
  onViewSchedule: () => void;
  onPrintPdf: () => void;
  onEmailSchedule: () => void;
}

export function buildScheduleTableRows(
  schedulingResult: SchedulingResult,
  schedulingTasks: Task[],
  teamMembers: TeamMember[]
): ScheduleTableRow[] {
  return schedulingResult.scheduledTasks
    .filter((st) => st.status === 'confirmed')
    .sort((a, b) => a.startTime.getTime() - b.startTime.getTime())
    .map((scheduledTask) => {
      const task = schedulingTasks.find((t) => t.id === scheduledTask.taskId);
      const worker = teamMembers.find((w) => w.id === scheduledTask.workerId);
      return {
        date: format(scheduledTask.startTime, 'yyyy-MM-dd'),
        task: task?.title || 'Unknown Task',
        worker: worker?.name || 'Unassigned',
        start: format(scheduledTask.startTime, 'h:mm a'),
        end: isSameDay(scheduledTask.startTime, scheduledTask.endTime)
          ? format(scheduledTask.endTime, 'h:mm a')
          : format(scheduledTask.endTime, 'MMM d, h:mm a'),
        hours: scheduledTask.isWait ? 'Wait' : scheduledWorkHours([scheduledTask]).toFixed(1),
      };
    });
}

export function scheduleRowsToTsv(rows: ScheduleTableRow[]): string {
  const header = ['Date', 'Task', 'Worker', 'Start', 'End', 'Hours'];
  const lines = [
    header.join('\t'),
    ...rows.map((row) =>
      [row.date, row.task, row.worker, row.start, row.end, row.hours].join('\t')
    ),
  ];
  return lines.join('\n');
}

export function ScheduleResultsAccordion({
  open,
  onOpenChange,
  schedulingResult,
  schedulingTasks,
  teamMembers,
  targetDate,
  dropDeadDate,
  riskContingencyDays,
  isApplyingRemediation,
  onApplyRemediation,
  onViewSchedule,
  onPrintPdf,
  onEmailSchedule,
}: ScheduleResultsAccordionProps) {
  const { toast } = useToast();

  const rows = useMemo(
    () => buildScheduleTableRows(schedulingResult, schedulingTasks, teamMembers),
    [schedulingResult, schedulingTasks, teamMembers]
  );

  const goalDate = targetDate ? new Date(`${targetDate}T12:00:00`) : null;
  const latestDate = dropDeadDate ? new Date(`${dropDeadDate}T12:00:00`) : null;
  const plannedFinish = getScheduledFinishDate(schedulingResult);
  const meetsGoal =
    goalDate != null && scheduleMeetsGoal(schedulingResult, goalDate, riskContingencyDays);

  const handleCopyForExcel = async () => {
    try {
      await navigator.clipboard.writeText(scheduleRowsToTsv(rows));
      toast({
        title: 'Copied for Excel',
        description: `${rows.length} rows copied as a spreadsheet.`,
      });
    } catch {
      toast({
        title: 'Copy failed',
        description: 'Could not write to the clipboard.',
        variant: 'destructive',
      });
    }
  };

  return (
    <Card
      id="project-scheduler-schedule-output-anchor"
      className="scroll-mt-4 border-primary/20"
    >
      <Collapsible open={open} onOpenChange={onOpenChange}>
        <CardContent className="space-y-3 p-4">
          <CollapsibleTrigger asChild>
            <button
              type="button"
              className="-mx-1 flex w-full items-center justify-between gap-2 rounded-md px-1 py-0.5 text-left hover:bg-muted/50"
            >
              <h3 className="flex min-w-0 items-center gap-2 text-sm font-medium">
                <CheckCircle className="h-4 w-4 shrink-0 text-primary" />
                <span>Schedule</span>
                <Badge variant="secondary" className="text-[10px] font-normal">
                  {schedulingResult.scheduledTasks.length} tasks
                  {meetsGoal ? ' - on track' : ''}
                </Badge>
              </h3>
              {open ? (
                <ChevronDown className="h-4 w-4 shrink-0 text-muted-foreground" />
              ) : (
                <ChevronRight className="h-4 w-4 shrink-0 text-muted-foreground" />
              )}
            </button>
          </CollapsibleTrigger>

          <CollapsibleContent>
            <div className="space-y-3 pt-1">
              <div className="flex flex-wrap items-center gap-2">
                {plannedFinish ? (
                  <Badge variant="secondary" className="text-xs">
                    <Target className="mr-1 h-3 w-3" />
                    Planned finish: {format(plannedFinish, 'MMM dd, yyyy')}
                  </Badge>
                ) : null}
                {goalDate ? (
                  <Badge variant="outline" className="text-xs">
                    Goal: {format(goalDate, 'MMM dd, yyyy')}
                  </Badge>
                ) : null}
                {latestDate ? (
                  <Badge variant="outline" className="text-xs">
                    Latest: {format(latestDate, 'MMM dd, yyyy')}
                  </Badge>
                ) : null}
              </div>

              {!meetsGoal && goalDate ? (
                <ScheduleGoalRemediationPanel
                  goalDate={goalDate}
                  latestDate={latestDate}
                  plannedFinish={plannedFinish}
                  riskContingencyDays={riskContingencyDays}
                  remediations={schedulingResult.remediations}
                  warnings={schedulingResult.warnings}
                  isApplying={isApplyingRemediation}
                  onApply={onApplyRemediation}
                />
              ) : null}

              <div className="flex flex-wrap items-center gap-2">
                <Button
                  type="button"
                  size="sm"
                  className="min-h-11 text-xs md:min-h-8"
                  onClick={handleCopyForExcel}
                >
                  <ClipboardCopy className="mr-1.5 h-3.5 w-3.5" />
                  Copy for Excel
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  className="min-h-11 text-xs md:min-h-8"
                  onClick={onViewSchedule}
                >
                  <CalendarIcon className="mr-1.5 h-3.5 w-3.5" />
                  View Schedule
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  className="min-h-11 md:min-h-8 border-info/40 bg-info/10 text-xs text-info hover:bg-info/15 hover:text-info"
                  onClick={onPrintPdf}
                >
                  <Printer className="mr-1.5 h-3.5 w-3.5" />
                  Print PDF
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  className="min-h-11 md:min-h-8 border-success/40 bg-success/10 text-xs text-success hover:bg-success/15 hover:text-success"
                  onClick={onEmailSchedule}
                >
                  <Mail className="mr-1.5 h-3.5 w-3.5" />
                  Email
                </Button>
              </div>

              <ul className="space-y-2 md:hidden">
                {rows.map((row, index) => (
                  <li key={`${row.date}-${row.start}-${index}`} className="rounded-md border p-3 text-sm">
                    <div className="flex items-start justify-between gap-3">
                      <span className="min-w-0 font-medium leading-snug">{row.task}</span>
                      <span className="shrink-0 tabular-nums">
                        {row.hours === 'Wait' ? row.hours : `${row.hours}h`}
                      </span>
                    </div>
                    <p className="mt-1 text-xs tabular-nums text-muted-foreground">
                      {format(parseCalendarDate(row.date), 'EEE, MMM d')}, {row.start} - {row.end}
                    </p>
                    <p className="text-xs text-muted-foreground">{row.worker}</p>
                  </li>
                ))}
                {rows.length === 0 ? (
                  <li className="py-6 text-center text-sm text-muted-foreground">
                    No confirmed tasks in this schedule
                  </li>
                ) : null}
              </ul>

              <div className="hidden overflow-x-auto rounded-md border md:block">
                <table className="w-full min-w-[40rem] border-collapse text-xs sm:text-sm">
                  <thead>
                    <tr className="border-b bg-muted/40 text-left text-[10px] uppercase tracking-wide text-muted-foreground sm:text-xs">
                      <th className="px-2 py-2 font-medium sm:px-3">Date</th>
                      <th className="px-2 py-2 font-medium sm:px-3">Task</th>
                      <th className="px-2 py-2 font-medium sm:px-3">Worker</th>
                      <th className="px-2 py-2 font-medium sm:px-3">Start</th>
                      <th className="px-2 py-2 font-medium sm:px-3">End</th>
                      <th className="px-2 py-2 text-right font-medium tabular-nums sm:px-3">
                        Hours
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border/80">
                    {rows.map((row, index) => (
                      <tr
                        key={`${row.date}-${row.task}-${row.start}-${index}`}
                        className="hover:bg-muted/20"
                      >
                        <td className="whitespace-nowrap px-2 py-1.5 tabular-nums text-muted-foreground sm:px-3">
                          {row.date}
                        </td>
                        <td className="px-2 py-1.5 font-medium leading-snug sm:px-3">
                          {row.task}
                        </td>
                        <td className="whitespace-nowrap px-2 py-1.5 text-muted-foreground sm:px-3">
                          {row.worker}
                        </td>
                        <td className="whitespace-nowrap px-2 py-1.5 tabular-nums text-muted-foreground sm:px-3">
                          {row.start}
                        </td>
                        <td className="whitespace-nowrap px-2 py-1.5 tabular-nums text-muted-foreground sm:px-3">
                          {row.end}
                        </td>
                        <td className="px-2 py-1.5 text-right tabular-nums font-medium sm:px-3">
                          {row.hours}
                        </td>
                      </tr>
                    ))}
                    {rows.length === 0 ? (
                      <tr>
                        <td
                          colSpan={6}
                          className="px-3 py-8 text-center text-muted-foreground"
                        >
                          No confirmed tasks in this schedule
                        </td>
                      </tr>
                    ) : null}
                  </tbody>
                </table>
              </div>
            </div>
          </CollapsibleContent>
        </CardContent>
      </Collapsible>
    </Card>
  );
}
