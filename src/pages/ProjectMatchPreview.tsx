import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { Loader2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { ProjectOverviewStep } from '@/components/KickoffSteps/ProjectOverviewStep';
import { useAuth } from '@/contexts/AuthContext';
import { useGuest } from '@/contexts/GuestContext';
import { useProject } from '@/contexts/ProjectContext';
import { useGlobalPublicSettings } from '@/hooks/useGlobalPublicSettings';
import { supabase } from '@/integrations/supabase/client';
import type { Project } from '@/interfaces/Project';
import { parseProjectCategoryField } from '@/utils/catalogProjectFilters';

const ProjectMatchPreview = () => {
  const { templateId } = useParams<{ templateId: string }>();
  const navigate = useNavigate();
  const { user } = useAuth();
  const { isGuest } = useGuest();
  const { setCurrentProject } = useProject();
  const { guestModeEnabled, projectCatalogEnabled, loading: settingsLoading } = useGlobalPublicSettings();
  const [loading, setLoading] = useState(true);
  const [missing, setMissing] = useState(false);

  useEffect(() => {
    document.title = 'Project Partner - Project Match';
  }, []);

  useEffect(() => {
    if (settingsLoading) return;
    if (!projectCatalogEnabled) {
      navigate('/projects', { replace: true });
      return;
    }
    if (user) {
      navigate('/projects', { replace: true });
      return;
    }
    if (!guestModeEnabled || !isGuest) {
      navigate('/auth?return=projects', { replace: true });
    }
  }, [settingsLoading, projectCatalogEnabled, user, guestModeEnabled, isGuest, navigate]);

  useEffect(() => {
    if (!templateId || settingsLoading || !guestModeEnabled || !isGuest || user) return;
    let cancelled = false;
    const load = async () => {
      setLoading(true);
      const { data, error } = await supabase.from('projects').select('*').eq('id', templateId).maybeSingle();
      if (cancelled) return;
      if (error || !data) {
        setMissing(true);
        setLoading(false);
        return;
      }
      const project = {
        id: data.id,
        name: data.name,
        description: data.description || '',
        projectChallenges: data.project_challenges,
        projectType: data.project_type?.toLowerCase() === 'secondary' ? 'Secondary' : 'Primary',
        category: parseProjectCategoryField(data.category),
        skillLevel: data.skill_level,
        effortLevel: data.effort_level,
        estimatedTime: data.estimated_time,
        estimatedTotalTime: data.estimated_total_time,
        typicalProjectSize: data.typical_project_size,
        scalingUnit: data.scaling_unit,
        budget_per_unit: data.budget_per_unit,
        budget_per_typical_size: data.budget_per_typical_size,
        phases: Array.isArray(data.phases) ? data.phases : [],
        publishStatus: data.publish_status,
        visibilityStatus: data.visibility_status,
      } as unknown as Project;
      setCurrentProject(project);
      setMissing(false);
      setLoading(false);
    };
    void load();
    return () => {
      cancelled = true;
    };
  }, [templateId, settingsLoading, guestModeEnabled, isGuest, user, setCurrentProject]);

  if (settingsLoading || loading) {
    return (
      <div className="flex min-h-screen items-center justify-center">
        <Loader2 className="h-8 w-8 animate-spin text-muted-foreground" aria-hidden />
      </div>
    );
  }

  if (missing) {
    return (
      <div className="container mx-auto max-w-lg space-y-4 px-4 py-16 text-center">
        <h1 className="text-2xl font-semibold">Project not found</h1>
        <Button asChild variant="outline">
          <Link to="/projects">Back to catalog</Link>
        </Button>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-background">
      <div className="container mx-auto max-w-4xl px-4 py-8">
        <Button asChild variant="ghost" className="mb-4">
          <Link to="/projects">Back to catalog</Link>
        </Button>
        <ProjectOverviewStep
          onComplete={() => {
            if (!templateId) return;
            navigate(`/auth?return=start-project&template=${encodeURIComponent(templateId)}`);
          }}
          isCompleted={false}
          mode="kickoff"
        />
        <div className="mt-6 flex justify-end">
          <Button
            type="button"
            onClick={() => {
              if (!templateId) return;
              navigate(`/auth?return=start-project&template=${encodeURIComponent(templateId)}`);
            }}
          >
            Sign in to start this project
          </Button>
        </div>
      </div>
    </div>
  );
};

export default ProjectMatchPreview;
