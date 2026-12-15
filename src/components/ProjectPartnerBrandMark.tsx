import { cn } from '@/lib/utils';
import { ProjectPartnerLogo } from '@/components/ProjectPartnerLogo';

/** Header slogan beside the logo (Toolio-matched two-line layout). */
export const PROJECT_PARTNER_SLOGAN_LINES = ['Plans that', 'finish projects'] as const;

type ProjectPartnerBrandMarkProps = {
  className?: string;
  logoClassName?: string;
  /** Force logo variant when the surface is always dark or light. */
  variant?: 'auto' | 'dark' | 'light';
};

/**
 * Logo + two-line slogan cluster for app and landing headers.
 * Slogan is hidden below `sm`, matching Toolio's header tagline pattern.
 */
export function ProjectPartnerBrandMark({
  className,
  logoClassName,
  variant = 'auto',
}: ProjectPartnerBrandMarkProps) {
  return (
    <div className={cn('flex shrink-0 items-center gap-2.5 leading-none', className)}>
      <ProjectPartnerLogo className={logoClassName} variant={variant} />
      <span className="font-display hidden flex-col whitespace-nowrap text-[17px] font-semibold leading-[1.15] tracking-[-0.01em] text-foreground sm:flex md:text-[20px]">
        <span>{PROJECT_PARTNER_SLOGAN_LINES[0]}</span>
        <span>{PROJECT_PARTNER_SLOGAN_LINES[1]}</span>
      </span>
    </div>
  );
}

export default ProjectPartnerBrandMark;
