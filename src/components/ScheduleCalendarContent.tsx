import { useMemo, useState } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import {
  addMonths,
  eachDayOfInterval,
  endOfMonth,
  format,
  getDay,
  isSameDay,
  startOfMonth,
  subMonths,
} from 'date-fns';
import { Button } from '@/components/ui/button';
import type { ScheduledTask, Task } from '@/interfaces/Scheduling';
import { cn } from '@/lib/utils';
import { parseCalendarDate } from '@/utils/calendarDate';
import { scheduleEntriesByDay, type ScheduleEntry } from '@/utils/scheduleEntries';

interface ScheduleCalendarContentProps {
  scheduledTasks: ScheduledTask[];
  tasks: Task[];
  workers: Array<{ id: string; name: string }>;
  /** YYYY-MM-DD */
  targetDate: string;
  /** YYYY-MM-DD */
  latestDate: string;
}

export function ScheduleCalendarContent({
  scheduledTasks,
  tasks,
  workers,
  targetDate,
  latestDate,
}: ScheduleCalendarContentProps) {
  const entriesByDay = useMemo(() => scheduleEntriesByDay(scheduledTasks), [scheduledTasks]);
  const firstDay = Object.keys(entriesByDay).sort()[0];
  const [currentMonth, setCurrentMonth] = useState(() =>
    firstDay ? parseCalendarDate(firstDay) : new Date()
  );
  const [selectedDay, setSelectedDay] = useState<string | undefined>(firstDay);

  const monthStart = startOfMonth(currentMonth);
  const days = eachDayOfInterval({ start: monthStart, end: endOfMonth(currentMonth) });

  const renderEntry = (entry: ScheduleEntry) => {
    const title = tasks.find((task) => task.id === entry.task.taskId)?.title;
    const worker = workers.find((w) => w.id === entry.task.workerId)?.name;
    return (
      <div
        key={`${entry.task.taskId}-${entry.start.getTime()}`}
        className={cn(
          'rounded-md border p-2 text-xs leading-tight md:p-1 md:text-[10px]',
          entry.isWait ? 'border-dashed bg-muted/40' : 'border-primary/30 bg-primary/15'
        )}
      >
        <div className="font-medium md:line-clamp-2" title={title}>
          {title}
        </div>
        <div className="text-muted-foreground tabular-nums">
          {entry.isWait
            ? `Waiting until ${format(entry.end, 'MMM d, h:mm a')}`
            : `${format(entry.start, 'h:mm a')} - ${format(entry.end, 'h:mm a')} (${entry.hours.toFixed(1)}h)`}
        </div>
        {!entry.isWait && worker ? <div className="truncate text-muted-foreground">{worker}</div> : null}
      </div>
    );
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
        <div className="flex items-center gap-1">
          <Button
            variant="outline"
            size="icon"
            className="h-11 w-11 md:h-8 md:w-8"
            onClick={() => setCurrentMonth(subMonths(currentMonth, 1))}
            aria-label="Previous month"
          >
            <ChevronLeft className="h-4 w-4" />
          </Button>
          <span className="min-w-[9rem] flex-1 text-center text-sm font-semibold tabular-nums md:flex-none">
            {format(currentMonth, 'MMMM yyyy')}
          </span>
          <Button
            variant="outline"
            size="icon"
            className="h-11 w-11 md:h-8 md:w-8"
            onClick={() => setCurrentMonth(addMonths(currentMonth, 1))}
            aria-label="Next month"
          >
            <ChevronRight className="h-4 w-4" />
          </Button>
        </div>
        <div className="flex flex-wrap gap-x-6 gap-y-1 text-sm">
          {targetDate ? (
            <span>
              <span className="text-muted-foreground">Goal:</span>{' '}
              <span className="font-semibold">{format(parseCalendarDate(targetDate), 'MMM d, yyyy')}</span>
            </span>
          ) : null}
          {latestDate ? (
            <span>
              <span className="text-muted-foreground">Latest acceptable:</span>{' '}
              <span className="font-semibold">{format(parseCalendarDate(latestDate), 'MMM d, yyyy')}</span>
            </span>
          ) : null}
        </div>
      </div>

      <div className="grid grid-cols-7 gap-1">
        {['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].map((day) => (
          <div key={day} className="p-1 text-center text-xs font-medium text-muted-foreground">
            {day}
          </div>
        ))}
        {Array.from({ length: getDay(monthStart) }, (_, index) => (
          <div key={`blank-${index}`} aria-hidden />
        ))}
        {days.map((day) => {
          const key = format(day, 'yyyy-MM-dd');
          const entries = entriesByDay[key];
          const isToday = isSameDay(day, new Date());
          return (
            <div
              key={key}
              className={cn(
                'rounded-md border',
                isToday && 'border-primary ring-1 ring-primary/20',
                entries && 'bg-accent/25'
              )}
            >
              {/* Phone: the day opens its list below. Wider screens show the work in the cell. */}
              <button
                type="button"
                disabled={!entries}
                onClick={() => setSelectedDay(key)}
                aria-pressed={selectedDay === key}
                aria-label={
                  entries
                    ? `${format(day, 'MMMM d')}, ${entries.length} scheduled`
                    : format(day, 'MMMM d')
                }
                className={cn(
                  'flex h-12 w-full flex-col items-center justify-center rounded-md text-xs font-semibold tabular-nums md:hidden',
                  !entries && 'font-normal text-muted-foreground',
                  selectedDay === key && 'bg-primary text-primary-foreground'
                )}
              >
                {format(day, 'd')}
                {entries ? <span className="text-[10px] font-normal">{entries.length}</span> : null}
              </button>
              <div className="hidden min-h-[100px] p-2 md:block">
                <div className="mb-1 text-xs font-semibold tabular-nums">{format(day, 'd')}</div>
                <div className="space-y-1">{entries?.map(renderEntry)}</div>
              </div>
            </div>
          );
        })}
      </div>

      {selectedDay ? (
        <div className="space-y-2 md:hidden">
          <h3 className="text-sm font-semibold">
            {format(parseCalendarDate(selectedDay), 'EEEE, MMMM d')}
          </h3>
          {entriesByDay[selectedDay].map(renderEntry)}
        </div>
      ) : null}
    </div>
  );
}
