import React from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { BrowserRouter, Routes, Route } from "react-router-dom";
import { ProjectProvider } from '@/contexts/ProjectContext';
import { ProjectDataProvider } from '@/contexts/ProjectDataContext';
import { ProjectActionsProvider } from '@/contexts/ProjectActionsContext';
import { WorkshopDashboardStatsProvider } from '@/contexts/WorkshopDashboardStatsContext';
import { AuthProvider } from '@/contexts/AuthContext';
import { GuestProvider } from '@/contexts/GuestContext';
import { MembershipProvider } from '@/contexts/MembershipContext';
import { ThemeProvider } from '@/contexts/ThemeContext';
import { SecurityMaintenanceProvider } from '@/components/SecurityMaintenanceProvider';
import { SecurityHeadersProvider } from '@/components/SecurityHeadersProvider';
// Temporarily disabled due to initialization order issues
// import { EnhancedSecurityProvider } from '@/components/EnhancedSecurityProvider';
import { TempQuizProvider } from '@/contexts/TempQuizContext';

import Index from "./pages/Index";
import ProjectCatalogPage from "./pages/ProjectCatalog";
import ProjectMatchPreview from "./pages/ProjectMatchPreview";
import Auth from "./pages/Auth";
import NotFound from "./pages/NotFound";
import ApplyProjectOwner from "./pages/ApplyProjectOwner";
import AcceptProjectOwnerInvite from "./pages/AcceptProjectOwnerInvite";
import { Toaster } from "@/components/ui/toaster";
import { Toaster as SonnerToaster } from "sonner";
import { OutageBanner } from "@/components/OutageBanner";
import { ToolioLinkPrompt } from "@/components/ToolioLinkPrompt";
import { ToolioPopupCallback } from "@/components/ToolioPopupCallback";
import { isToolioOAuthPopupWindow } from "@/utils/toolioOAuthPopup";

const queryClient = new QueryClient();

/**
 * Toolio OAuth returns into this named popup. Whatever path Supabase lands on, never mount the
 * main app shell here - complete the session, notify the opener, and close.
 */
const ToolioOAuthPopupShell: React.FC = () => <ToolioPopupCallback />;

// Main application component with authentication and membership providers
const App: React.FC = () => {
  if (isToolioOAuthPopupWindow()) {
    return (
      <QueryClientProvider client={queryClient}>
        <GuestProvider>
          <AuthProvider>
            <ToolioOAuthPopupShell />
            <SonnerToaster
              richColors
              position="top-center"
              className="z-[400]"
              toastOptions={{
                classNames: {
                  toast: "select-text",
                  title: "select-text",
                  description: "select-text",
                },
              }}
            />
          </AuthProvider>
        </GuestProvider>
      </QueryClientProvider>
    );
  }

  return (
    <QueryClientProvider client={queryClient}>
      <SecurityHeadersProvider>
        <GuestProvider>
          <AuthProvider>
            <ThemeProvider>
            <MembershipProvider>
              <SecurityMaintenanceProvider>
                <TempQuizProvider>
                  <ProjectDataProvider>
                    <ProjectActionsProvider>
                      <ProjectProvider>
                        <WorkshopDashboardStatsProvider>
                    <BrowserRouter>
                      <OutageBanner />
                      <ToolioLinkPrompt />
                      <Routes>
                        <Route path="/" element={<Index />} />
                        <Route path="/auth" element={<Auth />} />
                        <Route path="/projects" element={<ProjectCatalogPage />} />
                        <Route path="/projects/:templateId/match" element={<ProjectMatchPreview />} />
                        <Route path="/apply-project-owner" element={<ApplyProjectOwner />} />
                        <Route path="/accept-project-owner" element={<AcceptProjectOwnerInvite />} />
                        {/* ADD ALL CUSTOM ROUTES ABOVE THE CATCH-ALL "*" ROUTE */}
                        <Route path="*" element={<NotFound />} />
                      </Routes>
                    </BrowserRouter>
                        </WorkshopDashboardStatsProvider>
                      </ProjectProvider>
                    </ProjectActionsProvider>
                  </ProjectDataProvider>
                </TempQuizProvider>
              </SecurityMaintenanceProvider>
            </MembershipProvider>
            </ThemeProvider>
          </AuthProvider>
        </GuestProvider>
      </SecurityHeadersProvider>
      <Toaster />
      <SonnerToaster
        richColors
        position="top-center"
        className="z-[400]"
        toastOptions={{
          classNames: {
            toast: "select-text",
            title: "select-text",
            description: "select-text",
          },
        }}
      />
    </QueryClientProvider>
  );
};

export default App;
