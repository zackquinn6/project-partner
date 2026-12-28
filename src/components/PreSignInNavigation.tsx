import { useNavigate } from 'react-router-dom';
import { Button } from '@/components/ui/button';
import { LogIn, UserPlus } from 'lucide-react';
import { ProjectPartnerBrandMark } from '@/components/ProjectPartnerBrandMark';
import { useAuth } from '@/contexts/AuthContext';
import { useGlobalPublicSettings } from '@/hooks/useGlobalPublicSettings';

export const PreSignInNavigation = () => {
  const navigate = useNavigate();
  const { continueAsGuest } = useAuth();
  const { guestModeEnabled, projectCatalogEnabled } = useGlobalPublicSettings();

  const handleSignIn = () => {
    navigate('/auth');
  };

  const handleSignUp = () => {
    navigate('/auth?mode=signup');
  };

  return (
    <nav className="fixed top-0 left-0 right-0 bg-background/95 backdrop-blur-sm z-50 border-b border-border">
      <div className="container mx-auto px-4 flex items-center justify-between h-16">
        <div className="flex items-center">
          <ProjectPartnerBrandMark logoClassName="h-10" />
        </div>

        <div className="flex items-center space-x-2">
          {guestModeEnabled && projectCatalogEnabled ? (
            <Button
              variant="ghost"
              size="sm"
              onClick={() => {
                continueAsGuest();
                navigate('/projects');
              }}
            >
              Continue as guest
            </Button>
          ) : null}
          <Button
            variant="ghost"
            size="sm"
            className="text-foreground hover:bg-muted hover:text-foreground"
            onClick={handleSignIn}
          >
            <LogIn className="mr-2 h-4 w-4" />
            Sign In
          </Button>
          <Button variant="default" size="sm" onClick={handleSignUp}>
            <UserPlus className="mr-2 h-4 w-4" />
            Sign Up
          </Button>
        </div>
      </div>
    </nav>
  );
};
