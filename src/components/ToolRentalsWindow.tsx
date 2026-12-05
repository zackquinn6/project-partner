import { useState } from 'react';
import { ScrollableDialog } from '@/components/ScrollableDialog';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { ExternalLink, MapPin, Calendar, Wrench, Loader2 } from 'lucide-react';
import { ToolRentalFinder } from './ToolRentalFinder';
import { PlanningToolContextBanner } from '@/components/PlanningWizardSteps/PlanningToolContextBanner';
import { useProject } from '@/contexts/ProjectContext';
import { openToolioForProjectRun } from '@/utils/toolioHandoff';
import { toast } from 'sonner';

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
      description="Find rentals and plan tool access for your project"
      planningToolHeader
    >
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
                      Partner rental in Boston
                    </div>

                    <h2 className="text-2xl font-bold text-foreground md:text-3xl">
                      Rent tools for this run
                    </h2>

                    <p className="text-base text-muted-foreground max-w-2xl mx-auto md:text-lg">
                      Opens the matching Toolio project and ties the rental order back to this run.
                      Checkout stays on Toolio.
                    </p>

                    <div className="bg-background/80 backdrop-blur rounded-lg border p-4 inline-block">
                      <p className="text-sm text-muted-foreground font-medium">
                        <MapPin className="inline h-4 w-4 mr-1" />
                        Currently available in Boston, MA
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
                    <h3 className="font-semibold mb-2">Project packages</h3>
                    <p className="text-sm text-muted-foreground">
                      Toolio packages tools around projects, not single SKUs.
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
                      Online booking with local delivery in the Boston service area.
                    </p>
                  </CardContent>
                </Card>

                <Card>
                  <CardContent className="pt-6 text-center">
                    <div className="w-12 h-12 bg-muted rounded-full flex items-center justify-center mx-auto mb-3">
                      <Wrench className="h-6 w-6 text-foreground" />
                    </div>
                    <h3 className="font-semibold mb-2">Connected catalogs</h3>
                    <p className="text-sm text-muted-foreground">
                      Synced project and tool keys keep the matching page in sync with your plan.
                    </p>
                  </CardContent>
                </Card>
              </div>

              <Card>
                <CardHeader>
                  <CardTitle className="text-xl">How partnering works</CardTitle>
                </CardHeader>
                <CardContent>
                  <div className="space-y-3">
                    <div className="flex items-start gap-3">
                      <div className="w-8 h-8 bg-warning-soft text-warning-soft-foreground rounded-full flex items-center justify-center text-sm font-bold flex-shrink-0">
                        1
                      </div>
                      <p className="text-sm">
                        Project Partner plans and executes; Toolio rents the package in Boston.
                      </p>
                    </div>
                    <div className="flex items-start gap-3">
                      <div className="w-8 h-8 bg-warning-soft text-warning-soft-foreground rounded-full flex items-center justify-center text-sm font-bold flex-shrink-0">
                        2
                      </div>
                      <p className="text-sm">
                        Synced families open the matching Toolio project; unkeyed runs open Toolio home with
                        the same run handoff.
                      </p>
                    </div>
                    <div className="flex items-start gap-3">
                      <div className="w-8 h-8 bg-warning-soft text-warning-soft-foreground rounded-full flex items-center justify-center text-sm font-bold flex-shrink-0">
                        3
                      </div>
                      <p className="text-sm">
                        When Toolio places the order, this run is marked as served for reporting.
                      </p>
                    </div>
                  </div>
                </CardContent>
              </Card>

              <div className="text-center space-y-3">
                <Button
                  onClick={() => void handleVisitToolio()}
                  className="w-full bg-warning-soft hover:bg-warning-soft text-warning-soft-foreground"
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
