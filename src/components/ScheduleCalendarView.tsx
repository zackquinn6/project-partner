import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { ScheduleCalendarContent } from '@/components/ScheduleCalendarContent';
import type { ScheduledTask, Task } from '@/interfaces/Scheduling';

interface ScheduleCalendarViewProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  scheduledTasks: ScheduledTask[];
  tasks: Task[];
  workers: Array<{ id: string; name: string }>;
  targetDate: string;
  latestDate: string;
}

export function ScheduleCalendarView({ open, onOpenChange, ...calendar }: ScheduleCalendarViewProps) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="flex h-[100dvh] max-h-[100dvh] w-full max-w-full flex-col gap-0 overflow-hidden rounded-none p-0 md:h-[90vh] md:max-h-[90vh] md:w-[min(calc(100vw-2rem),1920px)] md:max-w-none md:rounded-lg [&>button]:hidden">
        <DialogHeader className="flex shrink-0 flex-row items-center justify-between gap-3 space-y-0 border-b px-4 py-3 md:px-6">
          <DialogTitle className="text-left text-base md:text-lg">Project Schedule Calendar</DialogTitle>
          <Button
            variant="outline"
            size="sm"
            className="min-h-11 shrink-0 md:min-h-8"
            onClick={() => onOpenChange(false)}
          >
            Close
          </Button>
        </DialogHeader>
        <div className="min-h-0 flex-1 overflow-y-auto p-4 md:px-6">
          <ScheduleCalendarContent {...calendar} />
        </div>
      </DialogContent>
    </Dialog>
  );
}
