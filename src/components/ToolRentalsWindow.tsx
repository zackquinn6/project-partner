import { useState } from 'react';
import { ScrollableDialog } from '@/components/ScrollableDialog';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { ExternalLink, MapPin, Calendar, Wrench, Loader2 } from 'lucide-react';
import { ToolRentalFinder } from './ToolRentalFinder';
import { PlanningToolContextBanner } from '@/components/PlanningWizardSteps/PlanningToolContextBanner';
import { PlanningToolKeyTakeawayBanner } from '@/components/PlanningWizardSteps/PlanningToolKeyTakeawayBanner';
import { getPlanningToolById } from '@/components/KickoffSteps/ProjectToolsStep';
import { PLANNING_TOOL_PRIMARY_CTA_CLASSNAME } from '@/components/PlanningWizardSteps/planningToolWindowChrome';
import { useProject } from '@/contexts/ProjectContext';
import { openToolioForProjectRun } from '@/utils/toolioHandoff';
import { toast } from 'sonner';
import { cn } from '@/lib/utils';

interface ToolRentalsWindowProps {
  isOpen: boolean;
  onClose: () => void;
}

export const ToolRentalsWindow = ({ isOpen, onClose }: ToolRentalsWindowProps) => {
  const { currentProjectRun } = useProject();
  const [openingToolio, setOpeningToolio] = useState(false);

  const handleVisitToolio = async () => {
    setOpeningToolio(true);
    try {
      await openToolioForProjectRun({
        projectRunId: currentProjectRun?.id,
        projectId: currentProjectRun?.projectId,
      });
    } catch (err) {
      console.error('Toolio handoff failed:', err);
      toast.error(err instanceof Error ? err.message : 'Could not open Toolio');
    } finally {
      setOpeningToolio(false);
    }
  };

  return (
    <ScrollableDialog
      open={isOpen}
      onOpenChange={onClose}
      title="Tool Rental"
      description={getPlanningToolById('tool_rentals').purpose}
      titleIcon={<Wrench className="h-5 w-5" aria-hidden />}
      planningToolHeader
    >
      <PlanningToolKeyTakeawayBanner
        takeaway={getPlanningToolById('tool_rentals').keyTakeaway}
        className="mb-3"
      />
      <PlanningToolContextBanner projectRun={currentProjectRun} flush className="mb-4" />
      <div className="flex items-center justify-between mb-6">
        <Button
          variant="outline"
          size="sm"
          onClick={() => window.dispatchEvent(new CustomEvent('show-tools-library-grid'))}
          className="text-xs px-3 py-1 h-7"
        >
          <Wrench className="h-3 w-3 mr-1" />
          My Tool Library
        </Button>
      </div>

      <div className="flex-1 min-h-0">
        <Tabs defaultValue="finder" className="w-full h-full flex flex-col">
          <TabsList className="grid w-full grid-cols-2 flex-shrink-0">
            <TabsTrigger value="finder">Tool Access Finder</TabsTrigger>
            <TabsTrigger value="toolio">Toolio (Boston, MA)</TabsTrigger>
          </TabsList>

          <TabsContent value="finder" className="mt-6 flex-1 min-h-0 overflow-y-auto">
            <ToolRentalFinder />
          </TabsContent>

          <TabsContent value="toolio" className="mt-6 flex-1 min-h-0 overflow-y-auto">
            <div className="space-y-6">
              <Card className="border bg-muted/30">
                <CardContent className="pt-6">
                  <div className="text-center space-y-4">
                    <div className="inline-flex items-center gap-2 rounded-full border border-border bg-background px-3 py-1.5 text-sm font-medium text-foreground">
                      <Wrench className="h-4 w-4" />
                      Project kits in Boston
                    </div>

                    <h2 className="text-2xl font-bold text-foreground md:text-3xl">
                      Finish this run with the right kit
                    </h2>

                    <p className="text-base text-muted-foreground max-w-2xl mx-auto md:text-lg">
                      Opens the matching Toolio project for this run. Checkout stays on Toolio.
                      When the order is placed, this run is marked as served.
                    </p>

                    <div className="bg-background/80 backdrop-blur rounded-lg border p-4 inline-block">
                      <p className="text-sm text-muted-foreground font-medium">
                        <MapPin className="inline h-4 w-4 mr-1" />
                        Delivery and pickup in Boston, MA
                      </p>
                    </div>
                  </div>
                </CardContent>
              </Card>

              <div className="grid md:grid-cols-3 gap-4">
                <Card>
                  <CardContent className="pt-6 text-center">
                    <div className="w-12 h-12 bg-muted rounded-full flex items-center justify-center mx-auto mb-3">
                      <Calendar className="h-6 w-6 text-foreground" />
                    </div>
                    <h3 className="font-semibold mb-2">Complete kits</h3>
                    <p className="text-sm text-muted-foreground">
                      Tools are grouped around the whole project, including the small ones that finish the job cleanly.
                    </p>
                  </CardContent>
                </Card>

                <Card>
                  <CardContent className="pt-6 text-center">
                    <div className="w-12 h-12 bg-muted rounded-full flex items-center justify-center mx-auto mb-3">
                      <ExternalLink className="h-6 w-6 text-foreground" />
                    </div>
                    <h3 className="font-semibold mb-2">Book on Toolio</h3>
                    <p className="text-sm text-muted-foreground">
                      Schedule delivery and pickup in the Boston service area from Toolio checkout.
                    </p>
                  </CardContent>
                </Card>

                <Card>
                  <CardContent className="pt-6 text-center">
                    <div className="w-12 h-12 bg-muted rounded-full flex items-center justify-center mx-auto mb-3">
                      <Wrench className="h-6 w-6 text-foreground" />
                    </div>
                    <h3 className="font-semibold mb-2">Tied to this run</h3>
                    <p className="text-sm text-muted-foreground">
                      The handoff keeps the rental order linked to the plan you are executing here.
                    </p>
                  </CardContent>
                </Card>
              </div>

              <Card>
                <CardHeader>
                  <CardTitle className="text-xl">How it works</CardTitle>
                </CardHeader>
                <CardContent>
                  <div className="space-y-3">
                    <div className="flex items-start gap-3">
                      <div className="w-8 h-8 bg-warning-soft text-warning-soft-foreground rounded-full flex items-center justify-center text-sm font-bold flex-shrink-0">
                        1
                      </div>
                      <p className="text-sm">
                        Project Partner holds the plan. Toolio rents the kit in Boston.
                      </p>
                    </div>
                    <div className="flex items-start gap-3">
                      <div className="w-8 h-8 bg-warning-soft text-warning-soft-foreground rounded-full flex items-center justify-center text-sm font-bold flex-shrink-0">
                        2
                      </div>
                      <p className="text-sm">
                        Linked projects open the matching Toolio page. Other runs open Toolio home with the same handoff.
                      </p>
                    </div>
                    <div className="flex items-start gap-3">
                      <div className="w-8 h-8 bg-warning-soft text-warning-soft-foreground rounded-full flex items-center justify-center text-sm font-bold flex-shrink-0">
                        3
                      </div>
                      <p className="text-sm">
                        After Toolio places the order, this run is marked as served for reporting.
                      </p>
                    </div>
                  </div>
                </CardContent>
              </Card>

              <div className="text-center space-y-3">
                <Button
                  onClick={() => void handleVisitToolio()}
                  className={cn('w-full', PLANNING_TOOL_PRIMARY_CTA_CLASSNAME)}
                  size="lg"
                  disabled={openingToolio}
                >
                  {openingToolio ? (
                    <Loader2 className="h-4 w-4 mr-2 animate-spin" aria-hidden />
                  ) : (
                    <ExternalLink className="h-4 w-4 mr-2" />
                  )}
                  Open Toolio for this run
                </Button>
              </div>
            </div>
          </TabsContent>
        </Tabs>
      </div>
    </ScrollableDialog>
  );
};
