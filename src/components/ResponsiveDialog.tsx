import * as React from "react"
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogPortal, DialogOverlay } from "@/components/ui/dialog"
import { ScrollableDialog } from "@/components/ScrollableDialog"
import { cn } from "@/lib/utils"
import {
  belowAppHeaderCenteredWindowClasses,
  belowAppHeaderOverlayClasses,
  responsiveDialogClasses,
} from "@/utils/responsive"
import * as VisuallyHidden from "@radix-ui/react-visually-hidden"
import * as DialogPrimitive from "@radix-ui/react-dialog"
import { PlanningToolWindowHeaderActions } from "@/components/PlanningWizardSteps/PlanningToolWindowHeaderActions"
import {
  PLANNING_TOOL_WINDOW_HEADER_CLASSNAME,
  PLANNING_TOOL_WINDOW_SUBTITLE_CLASSNAME,
  PLANNING_TOOL_WINDOW_TITLE_CLASSNAME,
} from "@/components/PlanningWizardSteps/planningToolWindowChrome"

interface ResponsiveDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title?: string;
  description?: string;
  /** Optional icon rendered before the title in planning-tool headers. */
  titleIcon?: React.ReactNode;
  size?: 'default' | 'large' | 'xlarge' | 'modal-sm' | 'modal-md' | 'content-large' | 'content-full' | 'standard-window';
  children: React.ReactNode;
  className?: string;
  /** Cancel + Save and Close in header (planning tool windows). */
  planningToolHeader?: boolean;
  /** Override default header Cancel (e.g. only close). */
  planningToolOnCancel?: () => void;
  /** Override default header primary action (default: close dialog). */
  planningToolOnSave?: () => void | Promise<void>;
  planningToolSaveLabel?: string;
  planningToolSaveDisabled?: boolean;
}

export function ResponsiveDialog({ 
  open, 
  onOpenChange, 
  title, 
  description,
  titleIcon,
  size = 'default',
  children, 
  className,
  planningToolHeader = false,
  planningToolOnCancel,
  planningToolOnSave,
  planningToolSaveLabel,
  planningToolSaveDisabled,
}: ResponsiveDialogProps) {
  const titleNode = title ? (
    titleIcon && planningToolHeader ? (
      <span className="flex min-w-0 items-center gap-2">
        <span className="shrink-0 text-primary">{titleIcon}</span>
        <span className="truncate">{title}</span>
      </span>
    ) : (
      title
    )
  ) : null;

  // Use ScrollableDialog for content-large for proper scrolling and blur
  if (size === 'content-large') {
    return (
      <ScrollableDialog
        open={open}
        onOpenChange={(newOpen) => {
          // Prevent this dialog from affecting parent dialogs
          if (!newOpen) {
            onOpenChange(false);
          }
        }}
        title={title}
        description={description}
        titleIcon={titleIcon}
        className={className}
        planningToolHeader={planningToolHeader}
        planningToolOnCancel={planningToolOnCancel}
        planningToolOnSave={planningToolOnSave}
        planningToolSaveLabel={planningToolSaveLabel}
        planningToolSaveDisabled={planningToolSaveDisabled}
      >
        {children}
      </ScrollableDialog>
    );
  }

  // Use standard Dialog for all other sizes, with manual z-index control for standard-window
  const sizeClasses = {
    default: responsiveDialogClasses.content,
    large: responsiveDialogClasses.contentLarge,
    xlarge: responsiveDialogClasses.contentXLarge,
    'modal-sm': responsiveDialogClasses.modalSm,
    'modal-md': responsiveDialogClasses.modalMd,
    'content-large': responsiveDialogClasses.contentLarge,
    'content-full': responsiveDialogClasses.contentFull,
    'standard-window': responsiveDialogClasses.standardWindow,
  };

  const paddingClasses = {
    default: responsiveDialogClasses.padding,
    large: responsiveDialogClasses.padding,
    xlarge: responsiveDialogClasses.padding,
    'modal-sm': responsiveDialogClasses.paddingSmall,
    'modal-md': responsiveDialogClasses.padding,
    'content-large': responsiveDialogClasses.padding,
    'content-full': responsiveDialogClasses.padding,
    'standard-window': 'p-0',
  };

  // For standard-window, manually control z-index to keep parent windows at z-50
  if (size === 'standard-window') {
    return (
      <Dialog open={open} onOpenChange={onOpenChange}>
        <DialogPortal>
          <DialogOverlay className={cn("z-50", belowAppHeaderOverlayClasses)} />
          <DialogPrimitive.Content
            className={cn(
              // Mobile: Full screen fixed positioning
              "fixed inset-0 z-50",
              // Desktop: center below the app header
              "md:inset-auto",
              belowAppHeaderCenteredWindowClasses,
              "bg-background md:border shadow-lg md:rounded-lg",
              "duration-200 data-[state=open]:animate-in data-[state=closed]:animate-out",
              "data-[state=closed]:fade-out-0 data-[state=open]:fade-in-0",
              "data-[state=closed]:zoom-out-95 data-[state=open]:zoom-in-95",
              "data-[state=closed]:slide-out-to-left-1/2 data-[state=closed]:slide-out-to-top-[48%]",
              "data-[state=open]:slide-in-from-left-1/2 data-[state=open]:slide-in-from-top-[48%]",
              paddingClasses[size],
              "overflow-hidden flex flex-col",
              className
            )}
          >
            <DialogHeader
              className={cn(
                !(title || description) && "sr-only",
                planningToolHeader && (title || description) && PLANNING_TOOL_WINDOW_HEADER_CLASSNAME,
                !planningToolHeader &&
                  (title || description) &&
                  "flex flex-col space-y-1 px-4 pb-2 pt-4 text-center sm:text-left"
              )}
            >
              <div className={planningToolHeader ? "min-w-0 flex-1 space-y-1" : ""}>
                {titleNode ? (
                  <DialogTitle
                    className={
                      planningToolHeader
                        ? PLANNING_TOOL_WINDOW_TITLE_CLASSNAME
                        : "text-lg font-bold md:text-xl"
                    }
                  >
                    {titleNode}
                  </DialogTitle>
                ) : (
                  <VisuallyHidden.Root>
                    <DialogTitle>Dialog</DialogTitle>
                  </VisuallyHidden.Root>
                )}
                {description ? (
                  <DialogDescription
                    className={
                      planningToolHeader
                        ? PLANNING_TOOL_WINDOW_SUBTITLE_CLASSNAME
                        : "text-sm md:text-base"
                    }
                  >
                    {description}
                  </DialogDescription>
                ) : (
                  <VisuallyHidden.Root>
                    <DialogDescription>Dialog content</DialogDescription>
                  </VisuallyHidden.Root>
                )}
              </div>
              {planningToolHeader ? (
                <PlanningToolWindowHeaderActions
                  onCancel={planningToolOnCancel ?? (() => onOpenChange(false))}
                  onSaveAndClose={planningToolOnSave ?? (() => onOpenChange(false))}
                  saveLabel={planningToolSaveLabel}
                  saveDisabled={planningToolSaveDisabled}
                />
              ) : null}
            </DialogHeader>
            
            <div className={`flex flex-col min-h-0 flex-1`}>
              {children}
            </div>
          </DialogPrimitive.Content>
        </DialogPortal>
      </Dialog>
    );
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent 
        data-dialog-size={size}
        className={cn(
          "dialog-content-base",
          sizeClasses[size],
          // Remove default padding for content-full to avoid spacing issues
          size === 'content-full' ? 'p-0' : paddingClasses[size],
          "overflow-hidden flex flex-col", // Use flex instead of grid to control spacing precisely
          className
        )}
      >
        <DialogHeader
          className={cn(
            !(title || description) && "sr-only",
            planningToolHeader && (title || description) && PLANNING_TOOL_WINDOW_HEADER_CLASSNAME,
            !planningToolHeader &&
              (title || description) &&
              size === "content-full" &&
              "flex flex-col space-y-1 px-4 pb-0 pt-4 text-center sm:text-left",
            !planningToolHeader &&
              (title || description) &&
              size !== "content-full" &&
              "flex flex-col space-y-1 pb-2 text-center sm:text-left"
          )}
        >
          <div className={planningToolHeader ? "min-w-0 flex-1 space-y-1" : ""}>
            {titleNode ? (
              <DialogTitle
                className={
                  planningToolHeader
                    ? PLANNING_TOOL_WINDOW_TITLE_CLASSNAME
                    : "text-lg font-bold md:text-xl"
                }
              >
                {titleNode}
              </DialogTitle>
            ) : (
              <VisuallyHidden.Root>
                <DialogTitle>Dialog</DialogTitle>
              </VisuallyHidden.Root>
            )}
            {description ? (
              <DialogDescription
                className={
                  planningToolHeader
                    ? PLANNING_TOOL_WINDOW_SUBTITLE_CLASSNAME
                    : "text-sm md:text-base"
                }
              >
                {description}
              </DialogDescription>
            ) : (
              <VisuallyHidden.Root>
                <DialogDescription>Dialog content</DialogDescription>
              </VisuallyHidden.Root>
            )}
          </div>
          {planningToolHeader ? (
            <PlanningToolWindowHeaderActions
              onCancel={planningToolOnCancel ?? (() => onOpenChange(false))}
              onSaveAndClose={planningToolOnSave ?? (() => onOpenChange(false))}
              saveLabel={planningToolSaveLabel}
              saveDisabled={planningToolSaveDisabled}
            />
          ) : null}
        </DialogHeader>
        
        <div className={`flex flex-col min-h-0 flex-1`}>
          {children}
        </div>
      </DialogContent>
    </Dialog>
  );
}