import React from 'react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Hammer } from 'lucide-react';
import { PlanningToolOpenCardButton } from '@/components/PlanningWizardSteps/PlanningToolOpenCardButton';
import {
  PLANNING_WIZARD_STEP_ACTION_SLOT_CLASSNAME,
  PLANNING_WIZARD_STEP_BODY_CLASSNAME,
  PLANNING_WIZARD_STEP_BUTTON_WRAP_CLASSNAME,
  PLANNING_WIZARD_STEP_CARD_CLASSNAME,
  PLANNING_WIZARD_STEP_CONTENT_CLASSNAME,
  PLANNING_WIZARD_STEP_DESCRIPTION_CLASSNAME,
  PLANNING_WIZARD_STEP_HEADER_CLASSNAME,
  PLANNING_WIZARD_STEP_TITLE_CLASSNAME,
} from '@/components/PlanningWizardSteps/planningWizardOpenAppButton';

interface ToolRentalsStepProps {
  onComplete: () => void;
  isCompleted: boolean;
  /** Opens Tool Access / rentals at host level (e.g. UserView) to avoid relying on window events */
  onOpenToolRentals?: (options?: { fromPlanningWizard?: boolean; onComplete?: () => void }) => void;
}

export const ToolRentalsStep: React.FC<ToolRentalsStepProps> = ({
  onComplete,
  isCompleted: _isCompleted,
  onOpenToolRentals,
}) => {
  const handleOpen = () => {
    if (onOpenToolRentals) {
      onOpenToolRentals({ fromPlanningWizard: true, onComplete });
    } else {
      window.dispatchEvent(new CustomEvent('show-tool-rentals'));
    }
  };

  return (
    <div className="space-y-3">
      <Card className={PLANNING_WIZARD_STEP_CARD_CLASSNAME}>
        <CardHeader className={PLANNING_WIZARD_STEP_HEADER_CLASSNAME}>
          <CardTitle className={PLANNING_WIZARD_STEP_TITLE_CLASSNAME}>
            <Hammer className="h-5 w-5" aria-hidden />
            Tool Rental
          </CardTitle>
        </CardHeader>
        <CardContent className={PLANNING_WIZARD_STEP_CONTENT_CLASSNAME}>
          <div className={PLANNING_WIZARD_STEP_BODY_CLASSNAME}>
            <div className={PLANNING_WIZARD_STEP_ACTION_SLOT_CLASSNAME}>
              <div className={PLANNING_WIZARD_STEP_BUTTON_WRAP_CLASSNAME}>
                <p className={PLANNING_WIZARD_STEP_DESCRIPTION_CLASSNAME}>
                  Opens Toolio for this run so a Boston rental order can be tied back to the execution
                </p>
                <PlanningToolOpenCardButton toolId="tool_rentals" onClick={handleOpen} />
              </div>
            </div>
          </div>
        </CardContent>
      </Card>
    </div>
  );
};
