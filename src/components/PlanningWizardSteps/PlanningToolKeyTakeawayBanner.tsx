import { cn } from '@/lib/utils';

export interface PlanningToolKeyTakeawayBannerProps {
  takeaway: string;
  className?: string;
}

/**
 * Shared key-takeaway strip for Planning Studio tool windows.
 * Visual language matches Risk Radar: slate/blue gradient, bold centered line.
 */
export function PlanningToolKeyTakeawayBanner({
  takeaway,
  className,
}: PlanningToolKeyTakeawayBannerProps) {
  const text = takeaway.trim();
  if (!text) return null;

  return (
    <div
      className={cn(
        'rounded-md border border-slate-700/80 bg-gradient-to-r from-slate-950 via-blue-950 to-slate-900 px-3 py-1.5 text-center shadow-sm',
        className
      )}
    >
      <p className="text-sm font-bold leading-snug text-blue-50 md:text-[0.9375rem]">
        {text}
      </p>
    </div>
  );
}
