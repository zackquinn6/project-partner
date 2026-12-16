import { ScrollableDialog } from '@/components/ScrollableDialog';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Trash2, Truck, Container } from 'lucide-react';
import { PlanningToolContextBanner } from '@/components/PlanningWizardSteps/PlanningToolContextBanner';
import { PlanningToolKeyTakeawayBanner } from '@/components/PlanningWizardSteps/PlanningToolKeyTakeawayBanner';
import { getPlanningToolById } from '@/components/KickoffSteps/ProjectToolsStep';
import { useProject } from '@/contexts/ProjectContext';

interface WasteRemovalWindowProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

const wasteMeta = getPlanningToolById('waste_removal');

/**
 * Admin-only future-state shell for Waste Removal.
 * Placeholder sections only - no customer-facing completion product yet.
 */
export function WasteRemovalWindow({ open, onOpenChange }: WasteRemovalWindowProps) {
  const { currentProjectRun } = useProject();

  const handleClose = () => onOpenChange(false);

  return (
    <ScrollableDialog
      open={open}
      onOpenChange={onOpenChange}
      title="Waste Removal"
      description={wasteMeta.purpose}
      titleIcon={<Trash2 className="h-5 w-5" aria-hidden />}
      planningToolHeader
      planningToolOnCancel={handleClose}
      planningToolOnSave={handleClose}
    >
      <div className="space-y-4">
        <PlanningToolKeyTakeawayBanner takeaway={wasteMeta.keyTakeaway} />
        <PlanningToolContextBanner projectRun={currentProjectRun} flush />

        <div className="rounded-md border border-border bg-muted/30 px-3 py-2">
          <Badge variant="secondary" className="text-xs font-semibold">
            Future-state preview
          </Badge>
          <p className="mt-1 text-xs text-muted-foreground">
            Full Waste Removal tools are still shipping. This shell reserves disposal planning for the run.
          </p>
        </div>

        <div className="grid gap-3 md:grid-cols-3">
          <Card className="border bg-muted/20">
            <CardHeader className="pb-2">
              <CardTitle className="flex items-center gap-2 text-base">
                <Trash2 className="h-4 w-4 text-primary" aria-hidden />
                Disposal plan
              </CardTitle>
            </CardHeader>
            <CardContent className="text-sm text-muted-foreground">
              Map what leaves the job and where it goes.
            </CardContent>
          </Card>
          <Card className="border bg-muted/20">
            <CardHeader className="pb-2">
              <CardTitle className="flex items-center gap-2 text-base">
                <Truck className="h-4 w-4 text-primary" aria-hidden />
                Haul-away
              </CardTitle>
            </CardHeader>
            <CardContent className="text-sm text-muted-foreground">
              Schedule pickup for debris after demo and cut days.
            </CardContent>
          </Card>
          <Card className="border bg-muted/20">
            <CardHeader className="pb-2">
              <CardTitle className="flex items-center gap-2 text-base">
                <Container className="h-4 w-4 text-primary" aria-hidden />
                Dumpster
              </CardTitle>
            </CardHeader>
            <CardContent className="text-sm text-muted-foreground">
              Size and place a container when volume needs it.
            </CardContent>
          </Card>
        </div>
      </div>
    </ScrollableDialog>
  );
}
