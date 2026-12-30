import { useEffect, useState } from 'react';
import { useIsMobile } from '@/hooks/use-mobile';

export type DataView = 'cards' | 'table';

/** Backup table view for a window. Starts on cards each time it opens, and stays there on phones. */
export function useTableView(open: boolean): [DataView, (view: DataView) => void] {
  const isMobile = useIsMobile();
  const [view, setView] = useState<DataView>('cards');

  useEffect(() => {
    if (!open) setView('cards');
  }, [open]);

  return [isMobile ? 'cards' : view, setView];
}
