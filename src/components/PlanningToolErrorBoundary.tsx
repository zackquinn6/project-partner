import React, { Component, type ErrorInfo, type ReactNode } from 'react';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { reportUserFacingError } from '@/utils/errorReporting';

interface PlanningToolErrorBoundaryProps {
  toolLabel: string;
  projectRunId: string;
  /** Closes the tool that failed. The view behind it stays mounted. */
  onClose: () => void;
  children: ReactNode;
}

interface PlanningToolErrorBoundaryState {
  hasError: boolean;
}

/** Keeps Planning Studio and the workflow on screen when one tool window cannot render. */
export class PlanningToolErrorBoundary extends Component<
  PlanningToolErrorBoundaryProps,
  PlanningToolErrorBoundaryState
> {
  state: PlanningToolErrorBoundaryState = { hasError: false };

  static getDerivedStateFromError(): PlanningToolErrorBoundaryState {
    return { hasError: true };
  }

  componentDidCatch(error: Error, errorInfo: ErrorInfo) {
    console.error(`${this.props.toolLabel} could not render`, errorInfo.componentStack);
    void reportUserFacingError({
      source: 'planning_workflow',
      operation: 'render_planning_tool',
      projectRunId: this.props.projectRunId,
      error,
      userMessage: `${this.props.toolLabel} could not open.`,
      notificationTitle: `${this.props.toolLabel} could not open`,
      toastPresenter: 'none',
    });
  }

  handleClose = () => {
    this.props.onClose();
    this.setState({ hasError: false });
  };

  render() {
    if (!this.state.hasError) return this.props.children;

    return (
      <Dialog
        open
        onOpenChange={(open) => {
          if (!open) this.handleClose();
        }}
      >
        <DialogContent className="z-[100] max-w-md" overlayClassName="z-[100]">
          <DialogHeader>
            <DialogTitle>{this.props.toolLabel} could not open</DialogTitle>
            <DialogDescription>
              Everything you saved in your plan before this is unchanged.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button type="button" onClick={this.handleClose}>
              Close
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    );
  }
}
