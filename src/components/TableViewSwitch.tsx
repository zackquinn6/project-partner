import { LayoutList, Table2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';
import type { DataView } from '@/hooks/useTableView';

interface TableViewSwitchProps {
  view: DataView;
  onViewChange: (view: DataView) => void;
  className?: string;
}

export function TableViewSwitch({ view, onViewChange, className }: TableViewSwitchProps) {
  const next: DataView = view === 'cards' ? 'table' : 'cards';
  const Icon = next === 'table' ? Table2 : LayoutList;
  return (
    <Button
      type="button"
      variant="ghost"
      size="sm"
      className={cn('hidden h-8 px-2 text-xs text-muted-foreground md:inline-flex', className)}
      onClick={() => onViewChange(next)}
    >
      <Icon className="mr-1.5 h-3.5 w-3.5" aria-hidden />
      {next === 'table' ? 'Table' : 'Cards'}
    </Button>
  );
}
